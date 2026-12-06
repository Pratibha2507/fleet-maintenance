// Load variables from the .env file into process.env
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const pool = require('./db');
const { createDueRecords } = require('./dueCheck');

const app = express();

// Allow the React frontend (on a different address) to call this API
app.use(cors());

// Let the server read JSON sent in request bodies
app.use(express.json());

// Application routes.
// The assignments router must come before service-records, so that
// /service-records/mine is not mistaken for a record id.
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/vehicles', require('./routes/vehicles'));
app.use('/api/service-records', require('./routes/assignments'));
app.use('/api/service-records', require('./routes/serviceRecords'));
app.use('/api/alerts', require('./routes/alerts'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/odometer', require('./routes/odometer'));
app.use('/api/exports', require('./routes/exports'));

// Checks that the server is running
app.get('/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Checks that the server can reach the database
app.get('/health/db', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW() AS db_time');
    res.json({ status: 'ok', db_time: result.rows[0].db_time });
  } catch (err) {
    console.error('Database check failed:', err.message);
    res.status(500).json({ status: 'error', message: 'Database connection failed' });
  }
});

// Opens due records for vehicles that have reached a service interval.
// Runs at start-up and every 10 minutes (and also whenever the alerts or
// dashboard are read).
async function runDueCheck() {
  try {
    const opened = await createDueRecords();
    if (opened > 0) {
      console.log(`Due check: opened ${opened} new service record(s)`);
    }
  } catch (err) {
    console.error('Due check failed:', err.message);
  }
}

// Use the port from .env, or 4000 if none is set
const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  runDueCheck();
  setInterval(runDueCheck, 10 * 60 * 1000);
});