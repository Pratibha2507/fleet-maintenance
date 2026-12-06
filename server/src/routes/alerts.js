const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { createDueRecords } = require('../dueCheck');
const { OVERDUE_GRACE_DAYS } = require('../config');

const router = express.Router();

// Alerts are for fleet managers only
router.use(requireAuth, requireRole('manager'));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/alerts  - overdue records that have not been dismissed.
// "count" is the number for the badge in the navigation.
router.get('/', async (req, res) => {
  try {
    // Make sure newly due vehicles are included
    await createDueRecords();

    const result = await pool.query(
      `SELECT sr.id, sr.vehicle_id, sr.description, sr.due_since,
              v.registration_no, v.make, v.model,
              (CURRENT_DATE - sr.due_since::date)::int AS days_due
       FROM service_records sr
       JOIN vehicles v ON v.id = sr.vehicle_id
       WHERE sr.status = 'due'
         AND v.is_archived = false
         AND sr.due_since < now() - interval '${OVERDUE_GRACE_DAYS} days'
         AND NOT EXISTS (SELECT 1 FROM alert_dismissals ad WHERE ad.record_id = sr.id)
       ORDER BY sr.due_since, sr.id`
    );
    res.json({ count: result.rows.length, alerts: result.rows });
  } catch (err) {
    console.error('List alerts failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// POST /api/alerts/:recordId/dismiss  - dismiss the alert for one service record.
// The dismissal belongs to THIS record only. When the vehicle becomes due again,
// a NEW record is opened, which has no dismissal, so its alert returns once it
// is overdue again.
router.post('/:recordId/dismiss', async (req, res) => {
  if (!UUID_RE.test(req.params.recordId)) {
    return res.status(400).json({ error: 'Invalid record id' });
  }

  try {
    const record = await pool.query(
      'SELECT id, status FROM service_records WHERE id = $1',
      [req.params.recordId]
    );
    if (record.rows.length === 0) {
      return res.status(404).json({ error: 'Service record not found' });
    }
    if (record.rows[0].status !== 'due') {
      return res.status(409).json({ error: 'Only alerts for records that are still due can be dismissed' });
    }

    const existing = await pool.query(
      'SELECT 1 FROM alert_dismissals WHERE record_id = $1',
      [req.params.recordId]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'This alert was already dismissed' });
    }

    await pool.query(
      'INSERT INTO alert_dismissals (record_id, dismissed_by) VALUES ($1, $2)',
      [req.params.recordId, req.user.id]
    );
    res.json({ dismissed: true, record_id: req.params.recordId });
  } catch (err) {
    console.error('Dismiss alert failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

module.exports = router;