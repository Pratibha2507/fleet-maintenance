const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { createDueRecords } = require('../dueCheck');
const { OVERDUE_GRACE_DAYS } = require('../config');

const router = express.Router();

// The dashboard shows the whole fleet, so it is for managers only
router.use(requireAuth, requireRole('manager'));

// GET /api/dashboard
// Note: "vehicles due" includes the overdue ones; "vehicles overdue" is the
// subset that has been due for longer than the grace period.
router.get('/', async (req, res) => {
  try {
    // Make sure newly due vehicles are included
    await createDueRecords();

    // The four queries are independent, so they run at the same time
    const [headline, statuses, technicians, weekly] = await Promise.all([
      // Headline numbers (archived vehicles are left out)
      pool.query(
        `SELECT
           COUNT(DISTINCT sr.vehicle_id) FILTER (WHERE sr.status = 'due')::int
             AS vehicles_due,
           COUNT(DISTINCT sr.vehicle_id) FILTER (WHERE sr.status = 'in_service')::int
             AS vehicles_in_service,
           COUNT(DISTINCT sr.vehicle_id) FILTER (
             WHERE sr.status = 'due'
               AND sr.due_since < now() - interval '${OVERDUE_GRACE_DAYS} days')::int
             AS vehicles_overdue,
           COUNT(*) FILTER (
             WHERE sr.status = 'completed'
               AND sr.completed_at >= date_trunc('week', now()))::int
             AS completed_this_week
         FROM service_records sr
         JOIN vehicles v ON v.id = sr.vehicle_id
         WHERE v.is_archived = false`
      ),

      // Records by status
      pool.query(
        `SELECT status, COUNT(*)::int AS count
         FROM service_records
         GROUP BY status`
      ),

      // Records by technician, split by status
      pool.query(
        `SELECT u.id, u.name,
                COUNT(sr.id) FILTER (WHERE sr.status = 'due')::int AS due,
                COUNT(sr.id) FILTER (WHERE sr.status = 'booked')::int AS booked,
                COUNT(sr.id) FILTER (WHERE sr.status = 'in_service')::int AS in_service,
                COUNT(sr.id) FILTER (WHERE sr.status = 'completed')::int AS completed,
                COUNT(sr.id)::int AS total
         FROM users u
         LEFT JOIN record_assignments ra ON ra.user_id = u.id
         LEFT JOIN service_records sr ON sr.id = ra.record_id
         WHERE u.role = 'technician'
         GROUP BY u.id, u.name
         ORDER BY u.name`
      ),

      // Services completed in each of the last 8 weeks (weeks with none show 0)
      pool.query(
        `SELECT to_char(w.week_start, 'YYYY-MM-DD') AS week_start,
                COUNT(sr.id)::int AS completed
         FROM generate_series(
                date_trunc('week', now()) - interval '7 weeks',
                date_trunc('week', now()),
                interval '1 week') AS w(week_start)
         LEFT JOIN service_records sr
           ON sr.status = 'completed'
          AND sr.completed_at >= w.week_start
          AND sr.completed_at < w.week_start + interval '1 week'
         GROUP BY w.week_start
         ORDER BY w.week_start`
      ),
    ]);

    // Make sure every status appears, even with a count of 0
    const byStatus = { due: 0, booked: 0, in_service: 0, completed: 0 };
    for (const row of statuses.rows) {
      byStatus[row.status] = row.count;
    }

    res.json({
      headline: headline.rows[0],
      by_status: byStatus,
      by_technician: technicians.rows,
      completed_per_week: weekly.rows,
    });
  } catch (err) {
    console.error('Dashboard failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

module.exports = router;