// Opens a 'due' service record for every vehicle that has reached its
// date interval OR its mileage interval since its last completed service.
// Safe to call as often as you like: it never creates a duplicate, because
// the database allows only one open record per vehicle.
const pool = require('./db');

async function createDueRecords() {
  const result = await pool.query(
    `WITH new_records AS (
       INSERT INTO service_records (vehicle_id, description, due_since)
       SELECT v.id,
              'Scheduled service due',
              -- If it became due by date, it has been due since that date.
              -- If it became due by mileage, we only know it is due now.
              CASE WHEN CURRENT_DATE >= v.last_service_date + v.interval_days
                   THEN (v.last_service_date + v.interval_days)::timestamptz
                   ELSE now() END
       FROM vehicles v
       WHERE v.is_archived = false
         AND (CURRENT_DATE >= v.last_service_date + v.interval_days
              OR v.current_odometer >= v.last_service_odometer + v.interval_km)
       -- Skip vehicles that already have an open record
       ON CONFLICT (vehicle_id) WHERE status <> 'completed' DO NOTHING
       RETURNING id
     )
     INSERT INTO timeline_events (record_id, event_type, new_value)
     SELECT id, 'created', 'due' FROM new_records`
  );
  // Number of new records that were opened
  return result.rowCount;
}

module.exports = { createDueRecords };