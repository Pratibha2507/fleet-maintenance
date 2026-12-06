const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { createDueRecords } = require('../dueCheck');

const router = express.Router();

// Only fleet managers may record odometer readings
router.use(requireAuth, requireRole('manager'));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Largest reading we accept. A sanity limit that also keeps the value
// inside the database's integer column.
const MAX_KM = 10000000;

// Largest number of data rows in one CSV file
const MAX_ROWS = 2000;

// SQL piece: the most recently recorded reading of vehicle "v"
const LATEST_READING_SQL = `COALESCE(
  (SELECT o.reading_km FROM odometer_readings o
   WHERE o.vehicle_id = v.id
   ORDER BY o.recorded_at DESC, o.reading_km DESC
   LIMIT 1),
  v.current_odometer)`;

// POST /api/odometer/readings  - record one reading for one vehicle
// Body: { "vehicle_id": "<id>", "reading_km": 12500 }
router.post('/readings', async (req, res) => {
  const { vehicle_id: vehicleId, reading_km: reading } = req.body;

  if (typeof vehicleId !== 'string' || !UUID_RE.test(vehicleId)) {
    return res.status(400).json({ error: 'A valid vehicle_id is required' });
  }
  if (!Number.isInteger(reading) || reading < 0 || reading > MAX_KM) {
    return res.status(400).json({ error: 'reading_km must be a whole number between 0 and 10,000,000' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // FOR UPDATE locks the vehicle so two readings cannot cross each other
    const found = await client.query(
      `SELECT v.id, v.is_archived, ${LATEST_READING_SQL} AS latest
       FROM vehicles v
       WHERE v.id = $1
       FOR UPDATE OF v`,
      [vehicleId]
    );
    if (found.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Vehicle not found' });
    }
    const vehicle = found.rows[0];
    if (vehicle.is_archived) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Archived vehicles cannot get new readings. Restore it first.' });
    }
    if (reading < vehicle.latest) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: `Reading ${reading} km is lower than the most recent recorded reading (${vehicle.latest} km)`,
      });
    }

    await client.query(
      `INSERT INTO odometer_readings (vehicle_id, reading_km, source, recorded_by)
       VALUES ($1, $2, 'manual', $3)`,
      [vehicleId, reading, req.user.id]
    );
    const updated = await client.query(
      'UPDATE vehicles SET current_odometer = $1 WHERE id = $2 RETURNING *',
      [reading, vehicleId]
    );

    await client.query('COMMIT');

    // The new reading may have pushed the vehicle past its mileage interval
    await createDueRecords().catch((e) => console.error('Due check failed:', e.message));

    res.status(201).json({ vehicle: updated.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Record reading failed:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  } finally {
    client.release();
  }
});

// ---- CSV import helpers ----

// Splits one CSV line into trimmed cells; surrounding quotes are removed.
function splitLine(line) {
  return line.split(',').map((cell) => cell.trim().replace(/^"(.*)"$/, '$1').trim());
}

// Reads the CSV text. The first line must be the header
// "registration_no,reading_km". Each data row keeps its real line number,
// so the report matches the file the manager uploaded.
function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const rows = [];
  let headerSeen = false;

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === '') continue; // skip blank lines

    const cells = splitLine(lines[i]);

    if (!headerSeen) {
      const ok = cells.length === 2
        && cells[0].toLowerCase() === 'registration_no'
        && cells[1].toLowerCase() === 'reading_km';
      if (!ok) {
        return { error: 'The first line must be the header: registration_no,reading_km' };
      }
      headerSeen = true;
      continue;
    }
    rows.push({ line: i + 1, cellCount: cells.length, registration_no: cells[0], reading: cells[1] });
  }

  if (!headerSeen) return { error: 'The file is empty' };
  if (rows.length === 0) return { error: 'The file has a header but no data rows' };
  if (rows.length > MAX_ROWS) return { error: `Too many rows. The limit is ${MAX_ROWS} per file` };
  return { rows };
}

// POST /api/odometer/import  - bulk update readings from a CSV file.
// Send the file's text as the request body with Content-Type: text/csv.
// Each row either updates its vehicle or is rejected with a reason.
// Valid rows are applied even when other rows in the same file are rejected.
router.post(
  '/import',
  express.text({ type: ['text/csv', 'text/plain', 'application/csv'], limit: '1mb' }),
  async (req, res) => {
    if (typeof req.body !== 'string' || req.body.trim() === '') {
      return res.status(400).json({ error: 'Send the CSV file as the request body with Content-Type text/csv' });
    }
    const parsed = parseCsv(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }
    const rows = parsed.rows;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Load (and lock) every vehicle named in the file in ONE query,
      // together with its most recently recorded reading
      const regs = [...new Set(rows.map((r) => r.registration_no.toUpperCase()).filter(Boolean))];
      const loaded = await client.query(
        `SELECT v.id, v.registration_no, v.is_archived, ${LATEST_READING_SQL} AS latest
         FROM vehicles v
         WHERE v.registration_no = ANY($1)
         FOR UPDATE OF v`,
        [regs]
      );
      const byReg = new Map(loaded.rows.map((v) => [v.registration_no, v]));

      const report = [];
      const accepted = []; // the rows that will be saved

      for (const row of rows) {
        const reg = row.registration_no.toUpperCase();
        const base = { line: row.line, registration_no: reg, reading_km: row.reading };
        const reject = (reason) => report.push({ ...base, result: 'rejected', reason });

        if (row.cellCount !== 2) { reject('Expected exactly 2 columns: registration_no,reading_km'); continue; }
        if (!reg) { reject('registration_no is empty'); continue; }
        if (!/^\d+$/.test(row.reading)) { reject('reading_km must be a whole number, 0 or more'); continue; }

        const reading = Number(row.reading);
        if (reading > MAX_KM) { reject('reading_km is unrealistically large'); continue; }

        const vehicle = byReg.get(reg);
        if (!vehicle) { reject('No vehicle with this registration number'); continue; }
        if (vehicle.is_archived) { reject('Vehicle is archived'); continue; }
        if (reading < vehicle.latest) {
          reject(`Reading is lower than the most recent recorded reading (${vehicle.latest} km)`);
          continue;
        }

        // Accepted. Later rows for the same vehicle are compared against this one.
        vehicle.latest = reading;
        accepted.push({ vehicle_id: vehicle.id, reading_km: reading });
        report.push({ ...base, reading_km: reading, result: 'updated' });
      }

      if (accepted.length > 0) {
        const ids = accepted.map((a) => a.vehicle_id);
        const kms = accepted.map((a) => a.reading_km);

        // Save all accepted readings at once. The row number is added as
        // milliseconds so readings of one vehicle keep their file order.
        await client.query(
          `INSERT INTO odometer_readings (vehicle_id, reading_km, source, recorded_by, recorded_at)
           SELECT a.vehicle_id, a.reading_km, 'csv', $3::uuid, now() + (a.n * interval '1 millisecond')
           FROM unnest($1::uuid[], $2::int[]) WITH ORDINALITY AS a(vehicle_id, reading_km, n)`,
          [ids, kms, req.user.id]
        );

        // Each vehicle's current reading becomes its highest accepted reading
        await client.query(
          `UPDATE vehicles v
           SET current_odometer = m.reading
           FROM (SELECT a.vehicle_id, MAX(a.reading_km) AS reading
                 FROM unnest($1::uuid[], $2::int[]) AS a(vehicle_id, reading_km)
                 GROUP BY a.vehicle_id) m
           WHERE v.id = m.vehicle_id`,
          [ids, kms]
        );
      }

      await client.query('COMMIT');

      // New readings may have pushed vehicles past their mileage interval
      await createDueRecords().catch((e) => console.error('Due check failed:', e.message));

      const updated = report.filter((r) => r.result === 'updated').length;
      res.json({
        summary: { total: report.length, updated, rejected: report.length - updated },
        rows: report,
      });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('CSV import failed:', err.message);
      res.status(500).json({ error: 'Something went wrong' });
    } finally {
      client.release();
    }
  }
);

module.exports = router;