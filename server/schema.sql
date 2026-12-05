-- schema.sql: creates all tables for the fleet maintenance app.
-- Safe to run more than once, because every statement uses IF NOT EXISTS.

-- Everyone who can log in
CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('manager', 'technician')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- The fleet. Vehicles are archived, never deleted, so history is kept.
CREATE TABLE IF NOT EXISTS vehicles (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_no       text NOT NULL UNIQUE,
  make                  text NOT NULL,
  model                 text NOT NULL,
  current_odometer      integer NOT NULL DEFAULT 0 CHECK (current_odometer >= 0),
  interval_days         integer NOT NULL CHECK (interval_days > 0),
  interval_km           integer NOT NULL CHECK (interval_km > 0),
  last_service_date     date NOT NULL DEFAULT CURRENT_DATE,
  last_service_odometer integer NOT NULL DEFAULT 0 CHECK (last_service_odometer >= 0),
  is_archived           boolean NOT NULL DEFAULT false,
  created_at            timestamptz NOT NULL DEFAULT now()
);

-- Every odometer reading ever recorded for a vehicle
CREATE TABLE IF NOT EXISTS odometer_readings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id  uuid NOT NULL REFERENCES vehicles(id),
  reading_km  integer NOT NULL CHECK (reading_km >= 0),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  source      text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'csv')),
  recorded_by uuid REFERENCES users(id)
);

-- One service job for one vehicle
CREATE TABLE IF NOT EXISTS service_records (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id     uuid NOT NULL REFERENCES vehicles(id),
  description    text NOT NULL,
  status         text NOT NULL DEFAULT 'due'
                 CHECK (status IN ('due', 'booked', 'in_service', 'completed')),
  scheduled_date date,
  due_since      timestamptz NOT NULL DEFAULT now(),
  completed_at   timestamptz,
  created_by     uuid REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- Which technicians are on which service records (many-to-many).
-- The composite primary key stops the same technician being added twice.
CREATE TABLE IF NOT EXISTS record_assignments (
  record_id   uuid NOT NULL REFERENCES service_records(id),
  user_id     uuid NOT NULL REFERENCES users(id),
  assigned_by uuid REFERENCES users(id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (record_id, user_id)
);

-- Permanent history of a service record. Rows are only ever added.
CREATE TABLE IF NOT EXISTS timeline_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id  uuid NOT NULL REFERENCES service_records(id),
  event_type text NOT NULL
             CHECK (event_type IN ('created', 'status_change', 'assigned', 'unassigned', 'note')),
  old_value  text,
  new_value  text,
  note       text,
  actor_id   uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Overdue alerts a manager has dismissed
CREATE TABLE IF NOT EXISTS alert_dismissals (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id    uuid NOT NULL REFERENCES service_records(id),
  dismissed_by uuid NOT NULL REFERENCES users(id),
  dismissed_at timestamptz NOT NULL DEFAULT now()
);

-- Make timeline_events append-only: any UPDATE or DELETE raises an error.
-- This protects the history even if a bug in the app code tries to change it.
CREATE OR REPLACE FUNCTION block_timeline_changes() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'timeline_events is append-only: rows cannot be updated or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS timeline_no_update_delete ON timeline_events;
CREATE TRIGGER timeline_no_update_delete
  BEFORE UPDATE OR DELETE ON timeline_events
  FOR EACH ROW EXECUTE FUNCTION block_timeline_changes();

-- Indexes: make the common searches fast
CREATE INDEX IF NOT EXISTS idx_service_records_vehicle ON service_records (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_service_records_status  ON service_records (status);
CREATE INDEX IF NOT EXISTS idx_readings_vehicle_time   ON odometer_readings (vehicle_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_timeline_record_time    ON timeline_events (record_id, created_at);
CREATE INDEX IF NOT EXISTS idx_assignments_user        ON record_assignments (user_id);

-- A vehicle can have only one open (not completed) service record at a time.
-- The database enforces this, so two requests at once cannot create duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS one_open_record_per_vehicle
  ON service_records (vehicle_id) WHERE status <> 'completed';