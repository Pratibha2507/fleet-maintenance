// Load variables from the .env file into process.env
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const pool = require('./db');

const app = express();

// Allow the React frontend (on a different address) to call this API
app.use(cors());

// Let the server read JSON sent in request bodies
app.use(express.json());

app.use('/api/service-records', require('./routes/assignments'));
app.use('/api/service-records', require('./routes/serviceRecords'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/vehicles', require('./routes/vehicles'));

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

// Use the port from .env, or 4000 if none is set
const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});