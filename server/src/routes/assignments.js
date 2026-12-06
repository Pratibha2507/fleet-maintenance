const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const { OVERDUE_GRACE_DAYS } = require('../config');

// GET /api/service-records/mine  - the logged-in user's own records, in one list
router.get('/mine', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT sr.*, v.registration_no, v.make, v.model,
              (sr.status = 'due'
               AND sr.due_since < now() - ($2::int * interval '1 day')) AS is_overdue
       FROM record_assignments ra
       JOIN service_records sr ON sr.id = ra.record_id
       JOIN vehicles v ON v.id = sr.vehicle_id
       WHERE ra.user_id = $1
       ORDER BY sr.created_at DESC`,
      [req.user.id, OVERDUE_GRACE_DAYS]
    );
    res.json({ records: result.rows });
  } catch (err) {
    console.error('My records failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// POST /api/service-records/:id/assignments  - assign a technician (managers only)
// Body: { "user_id": "<technician id>" }
router.post('/:id/assignments', requireRole('manager'), async (req, res) => {
  const { user_id: userId } = req.body;

  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid record id' });
  }
  if (typeof userId !== 'string' || !UUID_RE.test(userId)) {
    return res.status(400).json({ error: 'A valid user_id is required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock the record so its status cannot change while we assign
    const record = await client.query(
      'SELECT id, status FROM service_records WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );
    if (record.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Service record not found' });
    }
    if (record.rows[0].status === 'completed') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'A completed record cannot be reassigned' });
    }

    const tech = await client.query('SELECT id, name, role FROM users WHERE id = $1', [userId]);
    if (tech.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found' });
    }
    if (tech.rows[0].role !== 'technician') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only technicians can be assigned to a record' });
    }

    await client.query(
      `INSERT INTO record_assignments (record_id, user_id, assigned_by)
       VALUES ($1, $2, $3)`,
      [req.params.id, userId, req.user.id]
    );

    await client.query(
      `INSERT INTO timeline_events (record_id, event_type, new_value, actor_id)
       VALUES ($1, 'assigned', $2, $3)`,
      [req.params.id, tech.rows[0].name, req.user.id]
    );

    await client.query('COMMIT');
    res.status(201).json({ assigned: { id: tech.rows[0].id, name: tech.rows[0].name } });
  } catch (err) {
    await client.query('ROLLBACK');
    // 23505 = the (record_id, user_id) primary key: already assigned
    if (err.code === '23505') {
      return res.status(409).json({ error: 'That technician is already assigned to this record' });
    }
    console.error('Assign failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  } finally {
    client.release();
  }
});

// DELETE /api/service-records/:id/assignments/:userId  - unassign (managers only)
router.delete('/:id/assignments/:userId', requireRole('manager'), async (req, res) => {
  if (!UUID_RE.test(req.params.id) || !UUID_RE.test(req.params.userId)) {
    return res.status(400).json({ error: 'Invalid id' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const record = await client.query(
      'SELECT id, status FROM service_records WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );
    if (record.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Service record not found' });
    }
    if (record.rows[0].status === 'completed') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'A completed record cannot be reassigned' });
    }

    const removed = await client.query(
      `DELETE FROM record_assignments ra
       USING users u
       WHERE ra.record_id = $1 AND ra.user_id = $2 AND u.id = ra.user_id
       RETURNING u.name`,
      [req.params.id, req.params.userId]
    );
    if (removed.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'That technician is not assigned to this record' });
    }

    await client.query(
      `INSERT INTO timeline_events (record_id, event_type, old_value, actor_id)
       VALUES ($1, 'unassigned', $2, $3)`,
      [req.params.id, removed.rows[0].name, req.user.id]
    );

    await client.query('COMMIT');
    res.json({ unassigned: removed.rows[0].name });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Unassign failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  } finally {
    client.release();
  }
});

module.exports = router;