// Creates demo accounts so there is always someone to log in as.
// Safe to run more than once: existing emails are skipped.
// Usage: npm run seed
require('dotenv').config();

const bcrypt = require('bcryptjs');
const pool = require('./db');

// Demo accounts only. Never reuse these passwords anywhere real.
const DEMO_PASSWORD = 'Fleet@2026';

const users = [
  { name: 'Fleet Manager', email: 'manager@fleet.demo', role: 'manager' },
  { name: 'Ravi Technician', email: 'tech1@fleet.demo', role: 'technician' },
  { name: 'Anita Technician', email: 'tech2@fleet.demo', role: 'technician' },
  { name: 'Karan Technician', email: 'tech3@fleet.demo', role: 'technician' },
];

async function seed() {
  try {
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

    for (const u of users) {
      await pool.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING`,
        [u.name, u.email, passwordHash, u.role]
      );
    }
    console.log('Seed complete: 1 manager and 3 technicians.');
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seed();