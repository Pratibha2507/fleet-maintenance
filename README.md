# FleetPulse: fleet maintenance tracking

FleetPulse replaces the wall calendar and whiteboard a logistics company uses to track vehicle servicing. It shows which vehicles are due, booked, in service or overdue, who is working on each job, and a permanent history of every change.

- **Live app:** <https://fleet-maintenance-wheat.vercel.app> (the first sign-in can take up to a minute, because the free API server sleeps)
- **Submission details:** see [SUBMISSION.md](SUBMISSION.md)
- **Original brief:** [docs/ASSIGNMENT.md](docs/ASSIGNMENT.md)

## Demo accounts

| Role | Email | Password |
|------|-------|----------|
| Fleet manager | manager@fleet.demo | Fleet@2026 |
| Technician | tech1@fleet.demo | Fleet@2026 |

## What it does

- Manager and technician roles, enforced on the server
- Vehicles with service intervals by date and mileage, archive and restore
- A service lifecycle (Due, Booked, In Service, Completed) with rules that reject illegal moves
- A health bar on every vehicle showing how much of its interval is used
- Technician assignment, and one work list per technician
- Search, filters, sorting and pagination done on the server
- Bulk odometer updates from a CSV file with a per-row report, and a service history export
- A dashboard with headline numbers and an 8-week chart
- A timeline that cannot be edited or deleted, protected by a database trigger
- Overdue alerts with dismissal

## Run it locally

You need Node.js and a PostgreSQL database (for example a free Supabase project).

1. In `server`, copy `.env.example` to `.env` and fill in your values.
2. In `server`: `npm install`, then `npm run migrate`, `npm run seed` and `npm run seed:demo`, then `npm run dev`.
3. In `client`: `npm install`, then `npm run dev`, and open http://localhost:5173.

## Documents

[Architecture](docs/architecture.md) · [Schema](docs/schema.md) · [Decisions](docs/decisions.md) · [Plan](docs/plan.md) · [AI prompts](docs/ai-prompts.md)