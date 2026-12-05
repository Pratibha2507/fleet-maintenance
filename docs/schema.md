# Schema

The database is PostgreSQL (hosted on Supabase). It has 7 tables.

## Tables

### users
Everyone who can log in: fleet managers and technicians.
| Column | Type | Notes |
|---|---|---|
| id | uuid | primary key |
| name | text | |
| email | text | unique, used to log in |
| password_hash | text | the password is stored hashed, never as plain text |
| role | text | 'manager' or 'technician' |
| created_at | timestamptz | |

### vehicles
The fleet. A vehicle is archived instead of deleted, so its history is kept.
| Column | Type | Notes |
|---|---|---|
| id | uuid | primary key |
| registration_no | text | unique |
| make | text | |
| model | text | |
| current_odometer | integer | km, cannot be negative |
| interval_days | integer | service due every N days, must be above 0 |
| interval_km | integer | service due every N km, must be above 0 |
| last_service_date | date | start point for the date interval |
| last_service_odometer | integer | start point for the mileage interval |
| is_archived | boolean | default false |
| created_at | timestamptz | |

### odometer_readings
Every odometer reading ever recorded for a vehicle.
| Column | Type | Notes |
|---|---|---|
| id | uuid | primary key |
| vehicle_id | uuid | foreign key to vehicles |
| reading_km | integer | cannot be negative |
| recorded_at | timestamptz | |
| source | text | 'manual' or 'csv' |
| recorded_by | uuid | foreign key to users |

### service_records
One service job for one vehicle.
| Column | Type | Notes |
|---|---|---|
| id | uuid | primary key |
| vehicle_id | uuid | foreign key to vehicles |
| description | text | the work to be done |
| status | text | 'due', 'booked', 'in_service' or 'completed' |
| scheduled_date | date | set when the record is booked |
| due_since | timestamptz | when the record became due, used for the overdue check |
| completed_at | timestamptz | set when completed |
| created_by | uuid | foreign key to users |
| updated_at | timestamptz | |

### record_assignments
Which technicians are on which service records.
| Column | Type | Notes |
|---|---|---|
| record_id | uuid | foreign key to service_records |
| user_id | uuid | foreign key to users |
| assigned_by | uuid | foreign key to users (the manager) |
| assigned_at | timestamptz | |

The primary key is (record_id, user_id), so the same technician cannot be assigned twice to the same record.

### timeline_events
The permanent history of a service record. Rows are only ever added.
| Column | Type | Notes |
|---|---|---|
| id | uuid | primary key |
| record_id | uuid | foreign key to service_records |
| event_type | text | 'created', 'status_change', 'assigned', 'unassigned' or 'note' |
| old_value | text | for example the old status |
| new_value | text | for example the new status |
| note | text | free text, used for notes |
| actor_id | uuid | foreign key to users, who did it |
| created_at | timestamptz | |

### alert_dismissals
Records which overdue alerts a manager has dismissed.
| Column | Type | Notes |
|---|---|---|
| id | uuid | primary key |
| record_id | uuid | foreign key to service_records |
| dismissed_by | uuid | foreign key to users |
| dismissed_at | timestamptz | |

## Relationships

**One-to-many**
- One vehicle has many service records.
- One vehicle has many odometer readings.
- One service record has many timeline events.
- One user (manager) creates many service records.

**Many-to-many**
- Technicians and service records, through `record_assignments`. A record can have many technicians, and a technician can be on many records.

## What the database enforces and what the application enforces

**Database:**
- Unique email and unique registration number.
- Status must be one of the four allowed values (a CHECK constraint).
- Role must be 'manager' or 'technician'.
- Odometer values cannot be negative, and intervals must be above 0.
- Foreign keys, so a record cannot point to a vehicle that doesn't exist.
- A technician cannot be assigned twice to the same record (the composite primary key).
- Timeline rows cannot be updated or deleted (a database trigger blocks it).

**Application (server code):**
- Which status moves are allowed (Due to Booked to In Service to Completed).
- Who is allowed to do what (manager or technician).
- The "is this vehicle due" and "is this overdue" calculations.
- Rejecting odometer readings lower than the last one.

**Why I drew the line there:** rules that must never be broken, whatever code talks to the database, go in the database. Rules that need business logic and explanatory error messages go in the application.

## What I denormalised on purpose

- `vehicles.current_odometer` repeats the latest value from `odometer_readings`. It makes the fleet list and the due check fast, because they don't have to search the readings table each time.
- `vehicles.last_service_date` and `last_service_odometer` repeat data from the last completed service record, for the same reason.

## What would break first at 100x the data

`odometer_readings` and `timeline_events` grow the fastest. Searching and the forecast would slow down first. The fixes would be indexes on (vehicle_id, recorded_at) and (record_id, created_at), and paging through results. After that, old readings could be archived or summarised. The service list search with ILIKE would also slow down, and a full-text search index would fix that.

