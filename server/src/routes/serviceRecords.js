const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Every service record route needs a logged-in user
router.use(requireAuth);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// A record still in 'due' for longer than this many days counts as overdue
const { OVERDUE_GRACE_DAYS } = require('../config');

// The lifecycle: each status lists the only statuses it may move to.
// Any move not listed here is rejected in ONE place.
const ALLOWED_TRANSITIONS = {
  due: ['booked'],
  booked: ['in_service'],
  in_service: ['completed'],
  completed: [],
};

// Reusable SQL piece: is this record overdue?
// Used by the single-record route, where the grace period is passed as $1.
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

// GET /api/service-records  - list records with search, filters, sorting and pagination.
// All query options are optional:
//   q=brake             text search in registration, make, model and description
//   status=due          due, booked, in_service or completed
//   vehicle_id=<id>     only this vehicle
//   technician_id=<id>  only records this technician is on (managers only)
//   overdue=true        only overdue records
//   sort=updated_at     created_at, updated_at, status, scheduled_date or registration_no
//   order=desc          asc or desc
//   page=1&limit=10     pagination (limit is at most 100)
// Managers see every record; technicians only ever see their own.
router.get('/', async (req, res) => {
  const { q, status, vehicle_id: vehicleId, technician_id: technicianId, overdue } = req.query;

  // Only these columns may be sorted on. The values go straight into the SQL,
  // so they come from this fixed list and never from the request.
  const SORT_COLUMNS = {
    created_at: 'sr.created_at',
    updated_at: 'sr.updated_at',
    status: 'sr.status',
    scheduled_date: 'sr.scheduled_date',
    registration_no: 'v.registration_no',
  };
  const sortKey = req.query.sort || 'created_at';
  const order = (req.query.order || 'desc').toLowerCase();
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 10;

  // Reject bad input with a clear message
  if (!SORT_COLUMNS[sortKey]) {
    return res.status(400).json({
      error: 'sort must be created_at, updated_at, status, scheduled_date or registration_no',
    });
  }
  if (order !== 'asc' && order !== 'desc') {
    return res.status(400).json({ error: "order must be 'asc' or 'desc'" });
  }
  if (page < 1 || limit < 1 || limit > 100) {
    return res.status(400).json({ error: 'page must be 1 or more and limit between 1 and 100' });
  }
  if (status && !Object.keys(ALLOWED_TRANSITIONS).includes(status)) {
    return res.status(400).json({ error: 'status must be due, booked, in_service or completed' });
  }
  if (vehicleId && !UUID_RE.test(vehicleId)) {
    return res.status(400).json({ error: 'Invalid vehicle_id' });
  }
  if (technicianId && !UUID_RE.test(technicianId)) {
    return res.status(400).json({ error: 'Invalid technician_id' });
  }
  if (q && q.length > 100) {
    return res.status(400).json({ error: 'Search text must be 100 characters or fewer' });
  }

  // Build the WHERE clause one condition at a time.
  // Values are passed as parameters ($1, $2, ...) and never pasted into the SQL.
  const conditions = [];
  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  // The grace period is a constant from this file, so it is safe to put in the SQL
  const overdueExpr = `(sr.status = 'due'
    AND sr.due_since < now() - interval '${OVERDUE_GRACE_DAYS} days')`;

  // Technicians are always limited to their own records, whatever they ask for.
  // Managers may optionally filter by one technician.
  const onlyTechnician = req.user.role === 'technician' ? req.user.id : technicianId;
  if (onlyTechnician) {
    conditions.push(
      `EXISTS (SELECT 1 FROM record_assignments ra
               WHERE ra.record_id = sr.id AND ra.user_id = ${add(onlyTechnician)})`
    );
  }
  if (q && q.trim()) {
    // Escape % and _ so they are searched for literally, not used as wildcards
    const escaped = q.trim().replace(/[\\%_]/g, '\\$&');
    const p = add(`%${escaped}%`);
    conditions.push(
      `(v.registration_no ILIKE ${p} OR v.make ILIKE ${p}
        OR v.model ILIKE ${p} OR sr.description ILIKE ${p})`
    );
  }
  if (status) conditions.push(`sr.status = ${add(status)}`);
  if (vehicleId) conditions.push(`sr.vehicle_id = ${add(vehicleId)}`);
  if (overdue === 'true') conditions.push(overdueExpr);

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    // 1. How many records match in total? (needed for page numbers)
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM service_records sr
       JOIN vehicles v ON v.id = sr.vehicle_id
       ${where}`,
      params
    );
    const total = countResult.rows[0].total;

    // 2. Fetch just the requested page.
    // sr.id is a tie-breaker so pages never repeat or skip rows.
    const offset = (page - 1) * limit;
    const result = await pool.query(
      `SELECT sr.*, v.registration_no, v.make, v.model,
              ${overdueExpr} AS is_overdue,
              (SELECT COALESCE(json_agg(u.name ORDER BY u.name), '[]'::json)
               FROM record_assignments ra
               JOIN users u ON u.id = ra.user_id
               WHERE ra.record_id = sr.id) AS technicians
       FROM service_records sr
       JOIN vehicles v ON v.id = sr.vehicle_id
       ${where}
       ORDER BY ${SORT_COLUMNS[sortKey]} ${order} NULLS LAST, sr.id
       LIMIT ${add(limit)} OFFSET ${add(offset)}`,
      params
    );

    res.json({
      records: result.rows,
      total,
      page,
      limit,
      total_pages: Math.ceil(total / limit),
    });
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

// PATCH /api/service-records/:id  - update the description of the work.
// Allowed for managers and for technicians assigned to the record.
// (Who is assigned can only be changed through the assignments routes.)
router.patch('/:id', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid record id' });
  }
  const { description } = req.body;
  if (typeof description !== 'string' || description.trim().length === 0 || description.length > 2000) {
    return res.status(400).json({ error: 'description is required and must be 2000 characters or fewer' });
  }

  try {
    if (!(await canAccessRecord(req, req.params.id))) {
      return res.status(403).json({ error: 'You are not assigned to this record' });
    }

    const result = await pool.query(
      `UPDATE service_records
       SET description = $1, updated_at = now()
       WHERE id = $2
       RETURNING *`,
      [description.trim(), req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Service record not found' });
    }
    res.json({ record: result.rows[0] });
  } catch (err) {
    console.error('Update description failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// POST /api/service-records/:id/status  - move a record to its next status
// Body: { "status": "booked", "scheduled_date": "2026-12-20", "technician_id": "<id>" }
//   - booking needs scheduled_date, and at least one assigned technician
//     (technician_id assigns one as part of the booking)
//   - only managers may book; assigned technicians may start and complete work
router.post('/:id/status', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid record id' });
  }

  const { status: next, scheduled_date: scheduledDate, technician_id: technicianId } = req.body;

  if (!Object.keys(ALLOWED_TRANSITIONS).includes(next)) {
    return res.status(400).json({ error: 'status must be due, booked, in_service or completed' });
  }
  if (next === 'booked' && (typeof scheduledDate !== 'string' || !DATE_RE.test(scheduledDate))) {
    return res.status(400).json({ error: 'scheduled_date (like 2026-12-20) is required to book a service' });
  }
  if (technicianId !== undefined && (typeof technicianId !== 'string' || !UUID_RE.test(technicianId))) {
    return res.status(400).json({ error: 'technician_id must be a valid id' });
  }

  let client;
  try {
    // Who may make this move?
    if (req.user.role !== 'manager') {
      if (next !== 'in_service' && next !== 'completed') {
        return res.status(403).json({ error: 'Only a fleet manager can book a service' });
      }
      if (!(await canAccessRecord(req, req.params.id))) {
        return res.status(403).json({ error: 'You are not assigned to this record' });
      }
    }

    client = await pool.connect();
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

    // Booking assigns a technician: add the one in the request (if any),
    // then make sure at least one technician is on the record
    if (next === 'booked') {
      if (technicianId) {
        const tech = await client.query('SELECT id, name, role FROM users WHERE id = $1', [technicianId]);
        if (tech.rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'Technician not found' });
        }
        if (tech.rows[0].role !== 'technician') {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Only technicians can be assigned to a record' });
        }

        const added = await client.query(
          `INSERT INTO record_assignments (record_id, user_id, assigned_by)
           VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING
           RETURNING user_id`,
          [req.params.id, technicianId, req.user.id]
        );
        if (added.rows.length > 0) {
          // clock_timestamp() (unlike now()) differs between statements in one
          // transaction, so this event sorts before the status change below
          await client.query(
            `INSERT INTO timeline_events (record_id, event_type, new_value, actor_id, created_at)
             VALUES ($1, 'assigned', $2, $3, clock_timestamp())`,
            [req.params.id, tech.rows[0].name, req.user.id]
          );
        }
      }

      const assigned = await client.query(
        'SELECT COUNT(*)::int AS n FROM record_assignments WHERE record_id = $1',
        [req.params.id]
      );
      if (assigned.rows[0].n === 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: 'Assign at least one technician before booking. Send technician_id, or assign someone first.',
        });
      }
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
      `INSERT INTO timeline_events (record_id, event_type, old_value, new_value, actor_id, created_at)
       VALUES ($1, 'status_change', $2, $3, $4, clock_timestamp())`,
      [req.params.id, current.status, next, req.user.id]
    );

    await client.query('COMMIT');
    res.json({ record: updated.rows[0] });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    // 22007 / 22008 = the database could not read scheduled_date as a real date
    if (err.code === '22007' || err.code === '22008') {
      return res.status(400).json({ error: 'scheduled_date is not a valid date' });
    }
    console.error('Status change failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  } finally {
    if (client) client.release();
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