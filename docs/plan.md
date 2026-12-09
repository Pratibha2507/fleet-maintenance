# Plan

## How I broke the work into sessions

The work ran over five days, 5 to 9 December. I split it by layer: first the database and the rules, then the screens, then deployment, then the documents.

- **Saturday 5 December: setup and the whole backend.** Installed the tools, created the GitHub repository and the Supabase database, and wrote the schema and first decisions before any code. Then I built the server: connection to the database, login and roles, vehicles, service records and the lifecycle, technician assignments, server-side search and pagination, automatic due detection, alerts, the dashboard API, odometer CSV import and export, and a script that fills the database with demo data. After most of this existed, I re-read the brief and found four gaps (technicians moving their own records, booking assigning a technician, sorting by last update, and vehicles becoming due automatically), and fixed them.
- **Sunday 6 December: the React app.** Login page, navigation with the alert badge, the dashboard with its chart, the vehicle pages with the health bar, and the service record list and detail pages.
- **Monday 7 December: the last two pages.** The Alerts page and the Odometer and CSV page, then I tested the CSV import and export in the browser.
- **Tuesday 8 December:** Resolving errors 
- **Wednesday 9 December: going live and documents.** Deployed the API to Render and the website to Vercel, checked both logins on the live site, and wrote the submission file, architecture notes, AI notes and README.

## What order I built in, and why

I built the database design first, because every other part depends on it and it is the costliest thing to change later. Then login and roles, because every route needs them. Then the rules (lifecycle, assignment, search, alerts) before any screens, so that the screens would sit on top of rules that already worked and had been tested with scripts. I deployed after the app worked end to end, so that I was fixing hosting problems rather than app problems.

## What I estimated versus what it actually took

I estimated the same about 10-11 hours. Setting up the tools and Git took longer than expected for the project, and I lost time running commands in the wrong folder. The backend rules took more time than the frontend.Resolving errors and making efficient logic were major tasks for me but with AI assisstance it didn't feel much tough. Deployment was quicker than I feared, and the main delay was the free API server sleeping, which makes the first login slow.

## What I cut when I ran short

- The service forecast. I kept the health bar on each vehicle (how much of its date and mileage interval is used) as a simple version.
- All the optional stretch ideas.
- A screen for creating accounts, and automated tests.
- Extra polish on the design.