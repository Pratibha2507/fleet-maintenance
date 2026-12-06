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

## Decision 5: No public sign-up; managers create accounts

- **Chose:** login only. A seed script creates the first manager, and only managers can create other accounts.
- **Rejected:** an open registration page where anyone picks their own role.
- **Why:** with open registration, anyone could register as a manager and get full access. Roles are checked on the server using the token, so hiding buttons in the frontend is not what keeps the app safe.

## Decision 6: Lifecycle as one transition map on the server

- **Chose:** a single ALLOWED_TRANSITIONS object in the server code. Any status move not listed is rejected with an explanation.
- **Rejected:** checking transitions separately in each route, or in the frontend.
- **Why:** with one map there is one place to read and change the rules, and the rules apply no matter which client calls the API. The record row is locked during a change, so two people cannot move it at once.

## Decision 7: One open service record per vehicle, enforced by a partial unique index

- **Chose:** a unique index on vehicle_id that only covers records whose status is not completed.
- **Rejected:** checking "does an open record exist?" in the application before inserting.
- **Why:** a check-then-insert can fail when two requests arrive together. The index makes duplicates impossible, and the app only translates the database error into a clear message.

## Decision 8: Technicians only see records they are assigned to

- **Chose:** the server checks the assignment table on every record read and note, and a separate /mine endpoint returns a technician's own records.
- **Rejected:** hiding other records only in the frontend.
- **Why:** anything the frontend hides can still be requested directly by someone with a valid token. Checking on the server makes the limit real. Assigning and unassigning also write timeline events, so changes to who is on a job are permanent history.
## Decision 9: Search, filter, sort and paginate in one SQL query

- **Chose:** the server builds one parameterised SQL query from the request options, with a separate COUNT query for the total. Sort columns come from a fixed allow-list.
- **Rejected:** fetching all records and filtering in the browser, or pasting request values into the SQL text.
- **Why:** fetching everything gets slower as the data grows, and the browser would not know the true total. Parameters protect against SQL injection, and the allow-list does the same for sorting, because column names cannot be passed as parameters. Technicians are limited to their own records inside the same query, so the filter and the permission can't disagree.

## Decision 10: Who may make which status move

- **Chose:** only managers can book (booking also assigns a technician). Assigned technicians can start and complete their own records. Everyone else is rejected by the server.
- **Rejected:** making every status change manager-only, which would stop technicians from updating the work they are doing.
- **Why:** the brief says technicians update their own records but can't reassign them. Booking is the step that puts people on a job, so it stays with managers. I first built every status change as manager-only and changed it after re-reading the brief.
## Decision 11: Due records are opened by the server, not by hand

- **Chose:** one idempotent SQL statement that opens a due record for every vehicle past its date or mileage interval. It runs at start-up, every 10 minutes, and whenever the alerts or dashboard are read. The one-open-record index makes duplicates impossible. The grace period lives in a single config file.
- **Rejected:** a separate scheduler service, or relying on managers to notice and create records.
- **Why:** a free-tier host may restart or sleep, so a scheduler that must keep running is fragile. This check is safe to run at any time and in any quantity, so the numbers are right whenever someone looks. The cost is that reading the dashboard can write a record; I accepted that because the write is idempotent.
## Decision 12: CSV import reports each row and applies the valid ones

- **Chose:** the server loads and locks every vehicle named in the file, checks each row in memory against that vehicle's most recent recorded reading (including earlier rows of the same file), then saves all valid rows in one transaction and returns a per-row report with a reason for each rejection.
- **Rejected:** rejecting the whole file when any row is bad, and saving rows one at a time.
- **Why:** the brief asks for valid rows to be applied even when others fail, so partial success is the rule. Checking in memory means a few queries per file instead of several per row, which matters when the database is far away. Locking the vehicles stops two uploads from overwriting each other.
## Decision 13: React with Vite and Tailwind; the token lives in localStorage

- **Chose:** a React single-page app. Login returns a token that the app keeps in localStorage and sends with each request. In development, Vite passes /api calls on to the Express server.
- **Rejected:** server-rendered pages, and keeping the token in an httpOnly cookie.
- **Why:** a separate frontend and API let me deploy them on free hosts independently. A cookie would be safer against script injection, but it needs CORS credentials, same-site settings and CSRF protection across two different domains, which is a lot of extra risk to take on in a few days. Every permission is checked on the server, so the app hides buttons for convenience only.