const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Every vehicle route needs a logged-in user
router.use(requireAuth);

// Used to reject malformed ids before they reach the database
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const isPositiveInt = (v) => Number.isInteger(v) && v > 0;
const isNonNegativeInt = (v) => Number.isInteger(v) && v >= 0;
const isText = (v) => typeof v === 'string' && v.trim().length > 0;

// GET /api/vehicles  - list vehicles (add ?archived=true to see archived ones)
router.get('/', async (req, res) => {
  const showArchived = req.query.archived === 'true';
  try {
    const result = await pool.query(
      'SELECT * FROM vehicles WHERE is_archived = $1 ORDER BY registration_no',
      [showArchived]
    );
    res.json({ vehicles: result.rows });
  } catch (err) {
    console.error('List vehicles failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// GET /api/vehicles/:id  - one vehicle
router.get('/:id', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid vehicle id' });
  }
  try {
    const result = await pool.query('SELECT * FROM vehicles WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }
    res.json({ vehicle: result.rows[0] });
  } catch (err) {
    console.error('Get vehicle failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// POST /api/vehicles  - create a vehicle (managers only)
router.post('/', requireRole('manager'), async (req, res) => {
  const { registration_no, make, model, interval_days, interval_km } = req.body;
  const currentOdometer = req.body.current_odometer ?? 0;
  // If not given, assume the last service happened at the current odometer
  const lastServiceOdometer = req.body.last_service_odometer ?? currentOdometer;
  const lastServiceDate = req.body.last_service_date ?? null; // null = today

  // Validate the input before touching the database
  if (!isText(registration_no) || !isText(make) || !isText(model)) {
    return res.status(400).json({ error: 'registration_no, make and model are required' });
  }
  if (!isPositiveInt(interval_days) || !isPositiveInt(interval_km)) {
    return res.status(400).json({ error: 'interval_days and interval_km must be positive whole numbers' });
  }
  if (!isNonNegativeInt(currentOdometer) || !isNonNegativeInt(lastServiceOdometer)) {
    return res.status(400).json({ error: 'Odometer values must be whole numbers, 0 or more' });
  }
  if (lastServiceDate !== null && !DATE_RE.test(lastServiceDate)) {
    return res.status(400).json({ error: 'last_service_date must look like 2026-12-31' });
  }

  // A transaction makes the two inserts succeed or fail together
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const vehicle = await client.query(
      `INSERT INTO vehicles
         (registration_no, make, model, current_odometer,
          interval_days, interval_km, last_service_date, last_service_odometer)
       VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::date, CURRENT_DATE), $8)
       RETURNING *`,
      [
        registration_no.trim().toUpperCase(), make.trim(), model.trim(), currentOdometer,
        interval_days, interval_km, lastServiceDate, lastServiceOdometer,
      ]
    );

    // Record the starting odometer as the first reading
    await client.query(
      `INSERT INTO odometer_readings (vehicle_id, reading_km, source, recorded_by)
       VALUES ($1, $2, 'manual', $3)`,
      [vehicle.rows[0].id, currentOdometer, req.user.id]
    );

    await client.query('COMMIT');
    res.status(201).json({ vehicle: vehicle.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    // 23505 = unique violation: this registration number already exists
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A vehicle with that registration number already exists' });
    }
    console.error('Create vehicle failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  } finally {
    // Always hand the connection back to the pool
    client.release();
  }
});

// PATCH /api/vehicles/:id  - edit a vehicle (managers only)
// Odometer is not editable here; it changes through odometer readings.
router.patch('/:id', requireRole('manager'), async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid vehicle id' });
  }

  // Only these fields may be changed, whatever else the request contains
  const textFields = ['registration_no', 'make', 'model'];
  const numberFields = ['interval_days', 'interval_km'];

  const sets = [];
  const values = [];

  for (const field of textFields) {
    if (req.body[field] !== undefined) {
      if (!isText(req.body[field])) {
        return res.status(400).json({ error: `${field} must not be empty` });
      }
      const value = req.body[field].trim();
      values.push(field === 'registration_no' ? value.toUpperCase() : value);
      sets.push(`${field} = $${values.length}`);
    }
  }
  for (const field of numberFields) {
    if (req.body[field] !== undefined) {
      if (!isPositiveInt(req.body[field])) {
        return res.status(400).json({ error: `${field} must be a positive whole number` });
      }
      values.push(req.body[field]);
      sets.push(`${field} = $${values.length}`);
    }
  }

  if (sets.length === 0) {
    return res.status(400).json({ error: 'Nothing to update' });
  }

  values.push(req.params.id);
  try {
    const result = await pool.query(
      `UPDATE vehicles SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING *`,
      values
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }
    res.json({ vehicle: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A vehicle with that registration number already exists' });
    }
    console.error('Update vehicle failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// Archive and restore share the same logic, so one helper does both
async function setArchived(req, res, archived) {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid vehicle id' });
  }
  try {
    const result = await pool.query(
      'UPDATE vehicles SET is_archived = $1 WHERE id = $2 RETURNING *',
      [archived, req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }
    res.json({ vehicle: result.rows[0] });
  } catch (err) {
    console.error('Archive/restore failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
}

// POST /api/vehicles/:id/archive  - hide a vehicle, keeping all its history
router.post('/:id/archive', requireRole('manager'), (req, res) => setArchived(req, res, true));

// POST /api/vehicles/:id/restore  - bring an archived vehicle back
router.post('/:id/restore', requireRole('manager'), (req, res) => setArchived(req, res, false));

module.exports = router;