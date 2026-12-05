// Load variables from the .env file into process.env
require('dotenv').config();

const express = require('express');
const cors = require('cors');

const app = express();

// Allow the React frontend (on a different address) to call this API
app.use(cors());

// Let the server read JSON sent in request bodies
app.use(express.json());

// A simple route to check that the server is running
app.get('/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Use the port from .env, or 4000 if none is set
const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});