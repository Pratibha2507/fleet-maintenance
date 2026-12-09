# Architecture

## The moving pieces

1. **The browser app** (React). It shows the pages and sends requests.
2. **The API** (Node and Express). It checks the login token, applies every rule and talks to the database.
3. **The database** (PostgreSQL on Supabase). It stores the data and protects some rules itself.

The browser and the API talk over HTTPS using JSON. The browser sends a login token with every request. The API talks to the database over an encrypted connection through a small connection pool.

## Where each piece runs

- Browser app: Vercel (static files)
- API: Render (free plan, so it sleeps when idle)
- Database: Supabase (Postgres)

The secrets (the database address and the token secret) live in environment variables on Render and in a local `.env` file that Git ignores.

## One request from click to database: booking a service

1. A manager clicks "Book service", picks a date and a technician, and presses the button.
2. The browser's `api()` helper adds the login token and sends `POST /api/service-records/:id/status`.
3. The API checks the token (`requireAuth`) and, because the move is booking, that the user is a manager.
4. The API opens a database transaction and locks the record row, so nobody else can move it at the same moment.
5. It looks the record's status up in the transition map. If the move is not allowed, it returns an error that explains why.
6. It assigns the technician and checks that at least one technician is on the record.
7. It updates the status and date, and adds the "assigned" and "status change" events to the timeline.
8. It commits the transaction. All of it succeeds or none of it does.
9. The browser reloads the record and the page shows the new status and timeline.

## What I decided not to build, and why

- **A separate scheduler service for due checks.** A free host may restart or sleep. The due check is safe to run any time, so it runs at start-up, every 10 minutes, and whenever the dashboard or alerts are read.
- **A user-management screen.** Accounts are created through the API and the seed script. The brief doesn't ask for a screen.
- **The service forecast and the optional stretch ideas.** The ten required goals came first, and there wasn't time left over.
- **Automated tests.** I tested by hand with scripts.
- **Cookies for login, and refresh tokens.** They add cross-site complexity I didn't want to take on in a few days.