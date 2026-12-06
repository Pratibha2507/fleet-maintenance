// Fills the database with realistic demo data, so the dashboard, alerts,
// charts and lists have something to show.
//
//   npm run seed:demo    adds the demo vehicles (skips any that already exist)
//   npm run seed:reset   first WIPES all vehicles, service records, readings
//                        and history (user accounts are kept), then adds the demo data
//
// Run "npm run seed" first: this script needs the demo user accounts.
require('dotenv').config();

const pool = require('./db');
const { createDueRecords } = require('./dueCheck');

const RESET = process.argv.includes('--reset');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.now();

// A moment "days" and "hours" before now, as text the database accepts
const ago = (days, hours = 0) => new Date(NOW - days * DAY - hours * HOUR).toISOString();
// A moment "ms" milliseconds after another one
const shift = (iso, ms) => new Date(new Date(iso).getTime() + ms).toISOString();

// Monday 00:00 (UTC) of the current week, the same way the dashboard counts weeks
function startOfThisWeek() {
  const d = new Date(NOW);
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime() - sinceMonday * DAY;
}

// When the k-th service of a given week was completed
function completedAt(weeksAgo, k) {
  if (weeksAgo === 0) return ago(0, (k + 1) * 2); // earlier today
  return new Date(startOfThisWeek() - weeksAgo * 7 * DAY + DAY + k * 5 * HOUR).toISOString();
}

const MANAGER = 'manager@fleet.demo';
const T1 = 'tech1@fleet.demo';
const T2 = 'tech2@fleet.demo';
const T3 = 'tech3@fleet.demo';

// "daysSince" and "kmSince" say how long ago, and how many km ago, the last
// service was. That decides whether the vehicle is due, overdue or healthy.
const healthy = (reg, make, model, odometer, weeklyKm) => ({
  reg, make, model, odometer, weeklyKm,
  intervalDays: 90, intervalKm: 10000, daysSince: 30, kmSince: 3000, kind: 'healthy',
});

const VEHICLES = [
  // Overdue: the date interval ran out more than the grace period ago
  { reg: 'DL01AB1001', make: 'Tata', model: 'Ace Gold', odometer: 48200, weeklyKm: 650,
    intervalDays: 90, intervalKm: 10000, daysSince: 118, kmSince: 7900, kind: 'overdue' },
  { reg: 'HR26CD2002', make: 'Mahindra', model: 'Bolero Pickup', odometer: 72650, weeklyKm: 800,
    intervalDays: 90, intervalKm: 10000, daysSince: 100, kmSince: 8600, kind: 'overdue' },

  // Due: a limit was only just reached, so not overdue yet
  { reg: 'UP14EF3003', make: 'Eicher', model: 'Pro 2049', odometer: 35400, weeklyKm: 900,
    intervalDays: 180, intervalKm: 10000, daysSince: 55, kmSince: 10400, kind: 'due' },
  { reg: 'DL02GH4004', make: 'Ashok Leyland', model: 'Dost', odometer: 29800, weeklyKm: 500,
    intervalDays: 90, intervalKm: 10000, daysSince: 92, kmSince: 6100, kind: 'due' },

  // Booked: a date and a technician are set
  { reg: 'HR55JK5005', make: 'Tata', model: 'Intra V30', odometer: 41300, weeklyKm: 700,
    intervalDays: 90, intervalKm: 10000, daysSince: 96, kmSince: 9300, kind: 'booked',
    tech: T1, scheduledInDays: 3, description: 'Brake overhaul and wheel alignment' },
  { reg: 'DL03MN6006', make: 'Mahindra', model: 'Jeeto', odometer: 18900, weeklyKm: 450,
    intervalDays: 90, intervalKm: 10000, daysSince: 88, kmSince: 8100, kind: 'booked',
    tech: T2, scheduledInDays: 5, description: 'Periodic service and coolant top-up' },

  // In service: work has started
  { reg: 'UP16PQ7007', make: 'Force', model: 'Traveller', odometer: 66100, weeklyKm: 1100,
    intervalDays: 90, intervalKm: 10000, daysSince: 85, kmSince: 10600, kind: 'in_service',
    tech: T3, description: 'Clutch plate and pressure plate replacement' },
  { reg: 'DL04RS8008', make: 'Tata', model: '407', odometer: 83400, weeklyKm: 950,
    intervalDays: 90, intervalKm: 10000, daysSince: 91, kmSince: 9800, kind: 'in_service',
    tech: T1, description: 'Engine oil leak repair and full service' },

  // Healthy: recently serviced (their last service date is set from the history below)
  healthy('DL05TU9009', 'Maruti', 'Super Carry', 22400, 400),
  healthy('HR29VW1010', 'Tata', 'Ace Gold', 31800, 600),
  healthy('UP17XA1212', 'Mahindra', 'Jeeto Plus', 15600, 350),
  healthy('DL07BC1313', 'Eicher', 'Pro 1049', 54200, 850),
  healthy('HR30DE1414', 'Ashok Leyland', 'Bada Dost', 47700, 780),
  healthy('DL08FG1515', 'Tata', 'Intra V10', 26300, 520),
  healthy('UP18HJ1616', 'Force', 'Traveller', 61900, 1000),
  healthy('DL09KL1717', 'Mahindra', 'Bolero Camper', 38100, 640),
  healthy('HR31MN1818', 'Tata', '709 LPT', 77500, 1200),

  // Archived: out of the default fleet view, history kept
  { reg: 'DL06XY1111', make: 'Tata', model: 'Winger', odometer: 124000, weeklyKm: 0,
    intervalDays: 90, intervalKm: 10000, daysSince: 200, kmSince: 4000, kind: 'archived' },
];

// Completed services (this is what the weekly chart counts)
const HISTORY = [
  { reg: 'DL05TU9009', weeksAgo: 0, tech: T1, description: 'Oil and filter change' },
  { reg: 'HR29VW1010', weeksAgo: 0, tech: T2, description: 'Brake pad replacement',
    note: 'Front and rear pads replaced, discs within limits.' },
  { reg: 'UP17XA1212', weeksAgo: 0, tech: T3, description: 'Tyre rotation and alignment' },
  { reg: 'DL07BC1313', weeksAgo: 1, tech: T1, description: 'Clutch inspection and adjustment' },
  { reg: 'HR30DE1414', weeksAgo: 1, tech: T2, description: 'Battery replacement' },
  { reg: 'DL08FG1515', weeksAgo: 2, tech: T3, description: 'Suspension check' },
  { reg: 'UP18HJ1616', weeksAgo: 2, tech: T1, description: 'Oil and filter change' },
  { reg: 'DL09KL1717', weeksAgo: 2, tech: T2, description: 'Radiator flush',
    note: 'Coolant replaced, no leaks found.' },
  { reg: 'HR31MN1818', weeksAgo: 2, tech: T3, description: 'Brake fluid change' },
  { reg: 'DL05TU9009', weeksAgo: 3, tech: T2, description: 'Air filter replacement' },
  { reg: 'HR29VW1010', weeksAgo: 4, tech: T1, description: 'Wheel balancing' },
  { reg: 'UP17XA1212', weeksAgo: 4, tech: T3, description: 'Oil and filter change' },
  { reg: 'DL07BC1313', weeksAgo: 4, tech: T2, description: 'Headlight and wiring check' },
  { reg: 'HR30DE1414', weeksAgo: 5, tech: T1, description: 'Gearbox oil change' },
  { reg: 'DL08FG1515', weeksAgo: 5, tech: T2, description: 'Tyre replacement',
    note: 'All four tyres replaced.' },
  { reg: 'UP18HJ1616', weeksAgo: 6, tech: T3, description: 'Brake pad replacement' },
  { reg: 'DL06XY1111', weeksAgo: 6, tech: T1, description: 'Full service before retirement' },
  { reg: 'DL09KL1717', weeksAgo: 7, tech: T1, description: 'Oil and filter change' },
];

// Adds one row to a service record's timeline
async function addEvent(client, recordId, type, oldValue, newValue, note, actorId, when) {
  await client.query(
    `INSERT INTO timeline_events
       (record_id, event_type, old_value, new_value, note, actor_id, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [recordId, type, oldValue, newValue, note, actorId, when]
  );
}

// A booked or in-service record, with its assignment and timeline
async function addOpenRecord(client, vehicleId, v, manager, tech) {
  const dueSince = ago(v.kind === 'booked' ? 12 : 20);
  const bookedAt = shift(dueSince, DAY);
  const scheduledOffset = v.kind === 'booked' ? v.scheduledInDays : -1;
  const updatedAt = v.kind === 'booked' ? bookedAt : ago(0, 3);

  const rec = await client.query(
    `INSERT INTO service_records
       (vehicle_id, description, status, scheduled_date, due_since, created_by, created_at, updated_at)
     VALUES ($1, $2, $3, CURRENT_DATE + $4::int, $5, $6, $5, $7)
     RETURNING id`,
    [vehicleId, v.description, v.kind, scheduledOffset, dueSince, manager.id, updatedAt]
  );
  const id = rec.rows[0].id;

  await addEvent(client, id, 'created', null, 'due', null, manager.id, dueSince);
  await client.query(
    `INSERT INTO record_assignments (record_id, user_id, assigned_by, assigned_at)
     VALUES ($1, $2, $3, $4)`,
    [id, tech.id, manager.id, bookedAt]
  );
  await addEvent(client, id, 'assigned', null, tech.name, null, manager.id, bookedAt);
  await addEvent(client, id, 'status_change', 'due', 'booked', null, manager.id, shift(bookedAt, 60 * 1000));

  if (v.kind === 'in_service') {
    await addEvent(client, id, 'status_change', 'booked', 'in_service', null, tech.id, ago(0, 3));
    await addEvent(client, id, 'note', null, null, 'Vehicle received at the workshop. Parts ordered.', tech.id, ago(0, 2));
  }
}

// A completed record, with its full timeline
async function addCompleted(client, vehicleId, h, manager, tech, when) {
  const created = shift(when, -10 * DAY);
  const booked = shift(created, DAY);
  const scheduledDate = shift(when, -3 * DAY).slice(0, 10);

  const rec = await client.query(
    `INSERT INTO service_records
       (vehicle_id, description, status, scheduled_date, due_since, completed_at,
        created_by, created_at, updated_at)
     VALUES ($1, $2, 'completed', $3::date, $4, $5, $6, $4, $5)
     RETURNING id`,
    [vehicleId, h.description, scheduledDate, created, when, manager.id]
  );
  const id = rec.rows[0].id;

  await addEvent(client, id, 'created', null, 'due', null, manager.id, created);
  await client.query(
    `INSERT INTO record_assignments (record_id, user_id, assigned_by, assigned_at)
     VALUES ($1, $2, $3, $4)`,
    [id, tech.id, manager.id, booked]
  );
  await addEvent(client, id, 'assigned', null, tech.name, null, manager.id, booked);
  await addEvent(client, id, 'status_change', 'due', 'booked', null, manager.id, shift(booked, 60 * 1000));
  await addEvent(client, id, 'status_change', 'booked', 'in_service', null, tech.id, shift(when, -2 * HOUR));
  if (h.note) {
    await addEvent(client, id, 'note', null, null, h.note, tech.id, shift(when, -1 * HOUR));
  }
  await addEvent(client, id, 'status_change', 'in_service', 'completed', null, tech.id, when);
}

async function main() {
  const client = await pool.connect();
  let vehiclesAdded = 0;
  let recordsAdded = 0;

  try {
    await client.query('BEGIN');

    // The demo user accounts must exist (created by "npm run seed")
    const found = await client.query(
      'SELECT id, name, email FROM users WHERE email = ANY($1)',
      [[MANAGER, T1, T2, T3]]
    );
    const users = Object.fromEntries(found.rows.map((u) => [u.email, u]));
    if (!users[MANAGER] || !users[T1] || !users[T2] || !users[T3]) {
      throw new Error('Demo users are missing. Run "npm run seed" first.');
    }
    const manager = users[MANAGER];

    if (RESET) {
      // TRUNCATE empties the tables in one go. The row-level trigger that
      // protects the timeline only blocks UPDATE and DELETE, so this is the
      // one deliberate way to start over in a demo database.
      await client.query(
        `TRUNCATE timeline_events, alert_dismissals, record_assignments,
                  service_records, odometer_readings, vehicles CASCADE`
      );
      await client.query("DELETE FROM users WHERE email = 'testtech@fleet.demo'");
      console.log('Reset: removed all vehicles, records, readings and history.');
    }

    // 1. Vehicles and odometer readings
    const vehicleIds = {}; // registration -> id, for vehicles added in this run
    for (const v of VEHICLES) {
      const inserted = await client.query(
        `INSERT INTO vehicles
           (registration_no, make, model, current_odometer, interval_days, interval_km,
            last_service_date, last_service_odometer, is_archived)
         VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE - $7::int, $8, $9)
         ON CONFLICT (registration_no) DO NOTHING
         RETURNING id`,
        [v.reg, v.make, v.model, v.odometer, v.intervalDays, v.intervalKm,
         v.daysSince, Math.max(v.odometer - v.kmSince, 0), v.kind === 'archived']
      );
      if (inserted.rows.length === 0) continue; // already there: leave it alone

      const id = inserted.rows[0].id;
      vehicleIds[v.reg] = id;
      vehiclesAdded++;

      // Six weekly readings, ending at the vehicle's current reading
      const kms = [];
      const times = [];
      for (let i = 0; i < 6; i++) {
        kms.push(Math.max(v.odometer - (5 - i) * v.weeklyKm, 0));
        times.push(ago((5 - i) * 7));
      }
      await client.query(
        `INSERT INTO odometer_readings (vehicle_id, reading_km, source, recorded_by, recorded_at)
         SELECT $1::uuid, x.km, 'manual', $2::uuid, x.at
         FROM unnest($3::int[], $4::timestamptz[]) AS x(km, at)`,
        [id, manager.id, kms, times]
      );
    }

    // 2. Booked and in-service records
    for (const v of VEHICLES) {
      if ((v.kind === 'booked' || v.kind === 'in_service') && vehicleIds[v.reg]) {
        await addOpenRecord(client, vehicleIds[v.reg], v, manager, users[v.tech]);
        recordsAdded++;
      }
    }

    // 3. Completed history
    const perWeek = {};
    const withHistory = new Set();
    for (const h of HISTORY) {
      const vehicleId = vehicleIds[h.reg];
      if (!vehicleId) continue;
      const k = (perWeek[h.weeksAgo] = (perWeek[h.weeksAgo] ?? -1) + 1);
      await addCompleted(client, vehicleId, h, manager, users[h.tech], completedAt(h.weeksAgo, k));
      withHistory.add(vehicleId);
      recordsAdded++;
    }

    // A vehicle's last service is its most recent completed service
    if (withHistory.size > 0) {
      await client.query(
        `UPDATE vehicles v
         SET last_service_date = m.last_done::date,
             last_service_odometer = GREATEST(v.current_odometer - 1500, 0)
         FROM (SELECT vehicle_id, MAX(completed_at) AS last_done
               FROM service_records WHERE status = 'completed' GROUP BY vehicle_id) m
         WHERE v.id = m.vehicle_id AND v.id = ANY($1::uuid[])`,
        [[...withHistory]]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Demo seed failed:', err.message);
    process.exitCode = 1;
    client.release();
    await pool.end();
    return;
  }
  client.release();

  // The overdue and due vehicles get their "due" records from the due check
  const opened = await createDueRecords();
  console.log(`Demo data ready: ${vehiclesAdded} vehicles added, ${recordsAdded + opened} service records added.`);
  await pool.end();
}

main();