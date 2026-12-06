const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Exports contain the whole fleet, so they are for managers only
router.use(requireAuth, requireRole('manager'));

// Turns one value into a safe CSV cell.
function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Spreadsheet programs run text starting with = + - @ as a formula,
  // so a leading quote makes it plain text instead
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  // Quote cells that contain a comma, a quote or a line break
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

// GET /api/exports/service-history  - every service record with its vehicle,
// dates and status, as a CSV file (archived vehicles included: history is kept)
router.get('/service-history', async (req, res) => {
  try {
    // Dates are cast to text in SQL, so no time zone shifting happens in Node
    const result = await pool.query(
      `SELECT v.registration_no, v.make, v.model, sr.description, sr.status,
              COALESCE((SELECT string_agg(u.name, '; ' ORDER BY u.name)
                        FROM record_assignments ra
                        JOIN users u ON u.id = ra.user_id
                        WHERE ra.record_id = sr.id), '') AS technicians,
              sr.due_since::text AS due_since,
              sr.scheduled_date::text AS scheduled_date,
              sr.completed_at::text AS completed_at,
              sr.created_at::text AS created_at,
              sr.updated_at::text AS updated_at,
              sr.id AS record_id
       FROM service_records sr
       JOIN vehicles v ON v.id = sr.vehicle_id
       ORDER BY v.registration_no, sr.created_at`
    );

    const columns = [
      'registration_no', 'make', 'model', 'description', 'status', 'technicians',
      'due_since', 'scheduled_date', 'completed_at', 'created_at', 'updated_at', 'record_id',
    ];
    const lines = [columns.join(',')];
    for (const row of result.rows) {
      lines.push(columns.map((c) => csvCell(row[c])).join(','));
    }

    const today = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="service-history-${today}.csv"`);
    // The leading \uFEFF lets Excel read the file as UTF-8
    res.send('\uFEFF' + lines.join('\r\n') + '\r\n');
  } catch (err) {
    console.error('Export failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

module.exports = router;