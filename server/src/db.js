// Opens a connection pool to the PostgreSQL database on Supabase.
// A "pool" keeps a few connections open and reuses them,
// which is faster than opening a new one for every request.
require('dotenv').config();

const { Pool } = require('pg');

// Fail early with a clear message if the .env file is missing or empty
if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Check your server/.env file.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Supabase requires an encrypted (SSL) connection
  ssl: { rejectUnauthorized: false },
});

module.exports = pool;