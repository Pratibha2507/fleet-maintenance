# Submission

## Links

- **GitHub repository:** https://github.com/Pratibha2507/fleet-maintenance
- **Live application:** https://fleet-maintenance-wheat.vercel.app

## Notes for the reviewer

- **The first request can take up to a minute.** The API runs on a free Render plan that sleeps when idle. If the first sign-in hangs, wait or open `https://fleetpulse-api-no0p.onrender.com/health` once, and everything is fast after that.
- The database already holds demo data: 17 active vehicles, 1 archived vehicle, and service records in every status. Two vehicles are overdue, so the Alerts badge shows 2.
- Odometer CSV import: the Odometer and CSV page has a "Download a template file" link. The columns are `registration_no,reading_km`.
- The permission rules are enforced on the server. The menu changes by role for convenience only.
- AI assistance (Claude) was used. See `docs/ai-prompts.md` for how.

## Demo credentials

| Role | Email | Password |
|------|-------|----------|
| Fleet manager | manager@fleet.demo | Fleet@2026 |
| Technician | tech1@fleet.demo | Fleet@2026 |

(`tech2@fleet.demo` and `tech3@fleet.demo` also exist, with the same password.)

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | React (Vite), Tailwind CSS, Recharts | Fast to build as a single-page app; Recharts gives the weekly chart |
| Backend | Node.js with Express | Plain REST API; every permission and lifecycle rule is checked here |
| Database | PostgreSQL on Supabase | The data is relational; constraints, a trigger and transactions protect the rules |
| Hosting | Vercel (frontend), Render (API), Supabase (database) | All have free tiers |

## Goal checklist

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | Email and password login, manager and technician roles, checked on the server. There is no sign-up page, and managers create accounts through the API (`POST /api/auth/users`). There is no screen for this yet. |
| 2 | Vehicles | Done | Create, edit, archive and restore. Archiving hides a vehicle from the default view and keeps its history. The odometer changes through readings, not the edit form. |
| 3 | Service records | Done | Technicians assigned to a record can edit its description. A vehicle page shows its service history. Description edits are not written to the timeline. |
| 4 | Service lifecycle | Done | Due, Booked, In Service, Completed, with a single transition map. Booking needs a date and a technician. Completing a service resets both counters. Illegal moves are rejected with a reason. Overdue means 7 days past due without booking. The server opens due records automatically at start-up, every 10 minutes and when the dashboard or alerts are read. |
| 5 | Assignment | Done | Many technicians per record and many records per technician. Only managers assign. Technicians get one list of their records. |
| 6 | Finding service records | Done | Server-side text search, filters for vehicle, status and technician, sorting (including scheduled date, status and last update), and pagination with a total count. |
| 7 | Bulk odometer CSV | Done | Per-row report. Valid rows are applied and others are rejected with a reason. Service history export is a CSV download. |
| 8 | Dashboard | Done | Headline numbers, breakdown by status and technician, and 8 weeks of completed services. "Vehicles due" includes the overdue ones. |
| 9 | History you cannot rewrite | Done | A database trigger blocks any update or delete on the timeline. The demo-data reset script uses TRUNCATE, which the trigger does not catch. It is only for the demo database. |
| 10 | Overdue alerts | Done | Badge in the navigation. A dismissal belongs to one service record, so a new due cycle creates a new record and the alert returns. |

## How much time did you actually spend?

The project took about 9-10 hours when I started on Dec 5 and finished it on December 9.
## What would you do next, with another 12 hours?

- Automated tests, especially for the lifecycle rules, the due calculation and the CSV import.
- A screen for managers to create and deactivate accounts.
- Log description edits in the timeline.
- A proper CSV parser that handles quoted commas.
- The service forecast (estimating when each vehicle becomes due from its mileage history).
- Insurance and registration renewal reminders.

## What are you least happy with in this codebase, and why?

- There are no automated tests. I checked the rules by hand with test scripts.
- The CSV parser splits on commas and would fail on values that contain a comma.
- The login token is kept in the browser's local storage, which is simple but easier to steal than an httpOnly cookie.
- A vehicle that becomes due by mileage only starts its overdue clock when the server notices it, because the exact moment is unknown.
-The search query
The search and filter query is built piece by piece with parameters. I understand the idea (it stops SQL injection and does the work in the database), but I'd need more time to explain every line.
