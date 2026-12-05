// Runs schema.sql against the database to create the tables.
// Usage: npm run migrate
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const pool = require('./db');

async function migrate() {
  // schema.sql sits in the server folder, one level above src
  const sqlPath = path.join(__dirname, '..', 'schema.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  try {
    await pool.query(sql);
    console.log('Schema applied successfully.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    // Close the connection so the script can exit
    await pool.end();
  }
}

migrate();