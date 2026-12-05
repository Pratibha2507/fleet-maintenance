const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Every service record route needs a logged-in user
router.use(requireAuth);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// A record still in 'due' for longer than this many days counts as overdue
const OVERDUE_GRACE_DAYS = 7;

// The lifecycle: each status lists the only statuses it may move to.
// Any move not listed here is rejected in ONE place.
const ALLOWED_TRANSITIONS = {
  due: ['booked'],
  booked: ['in_service'],
  in_service: ['completed'],
  completed: [],
};

// Reusable SQL piece: is this record overdue?
const OVERDUE_SQL = `(sr.status = 'due'
  AND sr.due_since < now() - ($1::int * interval '1 day'))`;

// Managers may use any record. Technicians may only use records
// they are assigned to. Returns true if the logged-in user is allowed.
async function canAccessRecord(req, recordId) {
  if (req.user.role === 'manager') {
    return true;
  }
  const assigned = await pool.query(
    'SELECT 1 FROM record_assignments WHERE record_id = $1 AND user_id = $2',
    [recordId, req.user.id]
  );
  return assigned.rows.length > 0;
}

// GET /api/service-records  - list records
// Managers see every record; technicians see only their own.
// (Search, filters and pagination are added in the next step.)
router.get('/', async (req, res) => {
  try {
    const params = [OVERDUE_GRACE_DAYS];
    let where = '';

    if (req.user.role === 'technician') {
      params.push(req.user.id);
      where = `WHERE EXISTS (
        SELECT 1 FROM record_assignments ra
        WHERE ra.record_id = sr.id AND ra.user_id = $2
      )`;
    }

    const result = await pool.query(
      `SELECT sr.*, v.registration_no, ${OVERDUE_SQL} AS is_overdue
       FROM service_records sr
       JOIN vehicles v ON v.id = sr.vehicle_id
       ${where}
       ORDER BY sr.created_at DESC`,
      params
    );
    res.json({ records: result.rows });
  } catch (err) {
    console.error('List records failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// GET /api/service-records/:id  - one record with its timeline and technicians
router.get('/:id', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid record id' });
  }
  try {
    // Technicians may only open records they are assigned to
    if (!(await canAccessRecord(req, req.params.id))) {
      return res.status(403).json({ error: 'You are not assigned to this record' });
    }

    const record = await pool.query(
      `SELECT sr.*, v.registration_no, v.make, v.model, ${OVERDUE_SQL} AS is_overdue
       FROM service_records sr
       JOIN vehicles v ON v.id = sr.vehicle_id
       WHERE sr.id = $2`,
      [OVERDUE_GRACE_DAYS, req.params.id]
    );
    if (record.rows.length === 0) {
      return res.status(404).json({ error: 'Service record not found' });
    }

    const timeline = await pool.query(
      `SELECT t.id, t.event_type, t.old_value, t.new_value, t.note, t.created_at,
              u.name AS actor_name
       FROM timeline_events t
       LEFT JOIN users u ON u.id = t.actor_id
       WHERE t.record_id = $1
       ORDER BY t.created_at, t.id`,
      [req.params.id]
    );

    const technicians = await pool.query(
      `SELECT u.id, u.name
       FROM record_assignments ra
       JOIN users u ON u.id = ra.user_id
       WHERE ra.record_id = $1
       ORDER BY u.name`,
      [req.params.id]
    );

    res.json({
      record: record.rows[0],
      timeline: timeline.rows,
      technicians: technicians.rows,
    });
  } catch (err) {
    console.error('Get record failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// POST /api/service-records  - open a new service record (managers only)
router.post('/', requireRole('manager'), async (req, res) => {
  const { vehicle_id, description } = req.body;

  if (typeof vehicle_id !== 'string' || !UUID_RE.test(vehicle_id)) {
    return res.status(400).json({ error: 'A valid vehicle_id is required' });
  }
  if (typeof description !== 'string' || description.trim().length === 0) {
    return res.status(400).json({ error: 'description is required' });
  }

  // A transaction makes the record and its first timeline entry succeed together
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const vehicle = await client.query(
      'SELECT id, is_archived FROM vehicles WHERE id = $1',
      [vehicle_id]
    );
    if (vehicle.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Vehicle not found' });
    }
    if (vehicle.rows[0].is_archived) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Archived vehicles cannot get new service records. Restore it first.' });
    }

    const record = await client.query(
      `INSERT INTO service_records (vehicle_id, description, created_by)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [vehicle_id, description.trim(), req.user.id]
    );

    await client.query(
      `INSERT INTO timeline_events (record_id, event_type, new_value, actor_id)
       VALUES ($1, 'created', 'due', $2)`,
      [record.rows[0].id, req.user.id]
    );

    await client.query('COMMIT');
    res.status(201).json({ record: record.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    // 23505 = the one-open-record-per-vehicle index was violated
    if (err.code === '23505') {
      return res.status(409).json({ error: 'This vehicle already has an open service record' });
    }
    console.error('Create record failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  } finally {
    client.release();
  }
});

// POST /api/service-records/:id/status  - move a record to its next status
// Body: { "status": "booked", "scheduled_date": "2026-12-20" }
// scheduled_date is required when moving to 'booked'.
router.post('/:id/status', requireRole('manager'), async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid record id' });
  }

  const { status: next, scheduled_date: scheduledDate } = req.body;

  if (!Object.keys(ALLOWED_TRANSITIONS).includes(next)) {
    return res.status(400).json({ error: 'status must be due, booked, in_service or completed' });
  }
  if (next === 'booked' && (typeof scheduledDate !== 'string' || !DATE_RE.test(scheduledDate))) {
    return res.status(400).json({ error: 'scheduled_date (like 2026-12-20) is required to book a service' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // FOR UPDATE locks this row until we finish, so two people cannot
    // move the same record at the same moment
    const found = await client.query(
      'SELECT id, vehicle_id, status FROM service_records WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );
    if (found.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Service record not found' });
    }

    const current = found.rows[0];
    const allowedNext = ALLOWED_TRANSITIONS[current.status];

    // Reject any move the lifecycle does not allow, and explain why
    if (!allowedNext.includes(next)) {
      await client.query('ROLLBACK');
      const hint = allowedNext.length
        ? `From '${current.status}' the only allowed next status is '${allowedNext[0]}'.`
        : `A '${current.status}' record cannot change status any more.`;
      return res.status(409).json({
        error: `Cannot move a record from '${current.status}' to '${next}'. ${hint}`,
      });
    }

    const updated = await client.query(
      `UPDATE service_records
       SET status = $1,
           scheduled_date = COALESCE($2::date, scheduled_date),
           completed_at = CASE WHEN $1::text = 'completed' THEN now() ELSE completed_at END,
           updated_at = now()
       WHERE id = $3
       RETURNING *`,
      [next, next === 'booked' ? scheduledDate : null, req.params.id]
    );

    // Completing a service resets the vehicle's date and mileage counters
    if (next === 'completed') {
      await client.query(
        `UPDATE vehicles
         SET last_service_date = CURRENT_DATE,
             last_service_odometer = current_odometer
         WHERE id = $1`,
        [current.vehicle_id]
      );
    }

    // Permanent history: who changed what, from which value to which
    await client.query(
      `INSERT INTO timeline_events (record_id, event_type, old_value, new_value, actor_id)
       VALUES ($1, 'status_change', $2, $3, $4)`,
      [req.params.id, current.status, next, req.user.id]
    );

    await client.query('COMMIT');
    res.json({ record: updated.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Status change failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  } finally {
    client.release();
  }
});

// POST /api/service-records/:id/notes  - add a note to the timeline
// Managers can add a note to any record; technicians only to their own.
router.post('/:id/notes', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid record id' });
  }
  const { note } = req.body;
  if (typeof note !== 'string' || note.trim().length === 0 || note.length > 1000) {
    return res.status(400).json({ error: 'note is required and must be 1000 characters or fewer' });
  }

  try {
    // Technicians may only add notes to records they are assigned to
    if (!(await canAccessRecord(req, req.params.id))) {
      return res.status(403).json({ error: 'You are not assigned to this record' });
    }

    const exists = await pool.query('SELECT 1 FROM service_records WHERE id = $1', [req.params.id]);
    if (exists.rows.length === 0) {
      return res.status(404).json({ error: 'Service record not found' });
    }

    const result = await pool.query(
      `INSERT INTO timeline_events (record_id, event_type, note, actor_id)
       VALUES ($1, 'note', $2, $3)
       RETURNING id, event_type, note, created_at`,
      [req.params.id, note.trim(), req.user.id]
    );
    res.status(201).json({ event: result.rows[0] });
  } catch (err) {
    console.error('Add note failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

module.exports = router;