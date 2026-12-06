const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Only fleet managers need the list of technicians (to assign and filter)
router.use(requireAuth, requireRole('manager'));

// GET /api/users/technicians  - id and name of every technician
router.get('/technicians', async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, name FROM users WHERE role = 'technician' ORDER BY name"
    );
    res.json({ technicians: result.rows });
  } catch (err) {
    console.error('List technicians failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

module.exports = router;