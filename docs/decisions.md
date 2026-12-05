# Decisions

## Decision 1: PostgreSQL

- **Chose:** PostgreSQL, hosted on Supabase.
- **Rejected:** a NoSQL database such as MongoDB.
- **Why:** the data is full of relationships (vehicles, service records, technicians, timeline events), and the brief needs search, filters, sorting and counts. SQL does these well. Postgres also lets me enforce rules in the database, such as constraints and the trigger that protects the timeline.

## Decision 2: A separate odometer_readings table

- **Chose:** store every reading in its own table, and also keep the latest value in vehicles.current_odometer.
- **Rejected:** storing only one current_odometer number on the vehicle.
- **Why:** the CSV import has to compare a new reading with the most recently recorded one, and the forecast feature needs the history to work out average daily distance. A single number can't do either. The cost is a little duplicated data, which I accept.

## Decision 3: One service record per due cycle

- **Chose:** when a vehicle becomes due, a new service record is created, and an alert dismissal is attached to that record.
- **Rejected:** a single record per vehicle that gets reset, with a "dismissed" flag on the vehicle.
- **Why:** with a flag on the vehicle, I would need extra logic to decide when the alert should come back. With one record per cycle, the dismissal belongs to that record only. When the next cycle starts, it is a new record with no dismissal, so the alert returns naturally.

## Decision 4: Append-only timeline enforced by a database trigger

- **Chose:** a PostgreSQL trigger on timeline_events that raises an error on any UPDATE or DELETE.
- **Rejected:** only leaving out the edit and delete routes in the application code.
- **Why:** the brief says the timeline can't be changed, even by managers. If protection lived only in the app, a future bug or a direct database query could still change history. The trigger protects it at the lowest level, whatever code is running.