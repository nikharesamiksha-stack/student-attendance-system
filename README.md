# Attendly — Student Attendance Management System

A complete, responsive attendance management system for a college or school. Built with **Node.js, Express, MongoDB, EJS and plain CSS/JavaScript**, with a calm pastel design and a codebase that is easy for a beginner to read and explain.

> **Portfolio project** — full-stack CRUD, secure admin authentication, bulk attendance marking, analytics, CSV export, printable reports and a smoke-test suite, with no front-end build step.

---

## Table of contents

1. [Highlights](#highlights)
2. [Screens & flows](#screens--flows)
3. [Tech stack](#tech-stack)
4. [Project structure](#project-structure)
5. [Quick start](#quick-start)
6. [Using your own MongoDB](#using-your-own-mongodb)
7. [Environment variables](#environment-variables)
8. [How a few important parts work](#how-a-few-important-parts-work)
9. [Security](#security)
10. [Available scripts](#available-scripts)
11. [Smoke test](#smoke-test)
12. [Deployment notes](#deployment-notes)
13. [Troubleshooting](#troubleshooting)
14. [What I learned / possible next steps](#what-i-learned--possible-next-steps)

---

## Highlights

- **Secure admin authentication** — bcrypt password hashing, session regeneration on login, CSRF protection, login rate limiting and protected routes.
- **Dashboard** — total students, today's classes, attendance percentage, today's snapshot, 7-day trend bar chart, students who need attention (below 75%), department-wise performance and today's schedule.
- **Student management** — add, view, edit and delete students; search and filter by department, year, section and status; pagination; CSV export; an individual profile with subject-wise attendance and recent history.
- **Class management** — schedule classes by subject, group, date and time; edit, cancel or delete; duplicate and time-range validation; filters and pagination.
- **Fast attendance marking** — every active student in the class group starts as **Present**, so you only tap the students who were late or absent. One button saves the whole class in a single bulk database operation.
- **Reports & analytics** — filter by date range, department, year, section or student, see summary cards and a per-student table, export CSV, or print a clean report.
- **Settings** — update the admin name and email, change password with a fresh session, and review account details.
- **Polished, accessible UI** — mobile sidebar with keyboard support, reduced-motion support, focus styles, print styles, empty states and clear error messages.
- **Zero-setup demo mode** — runs with a temporary in-memory MongoDB so you can try everything without installing a database.
- **Automated smoke test** — starts the real server and walks through login, CRUD, attendance, reports, password change and logout.

---

## Screens & flows

| Page | What you can do |
| --- | --- |
| **Sign in** | Log in with the admin account. Demo credentials can be auto-filled from `.env` while developing. |
| **Dashboard** | Get a quick picture of students, classes and attendance trends. Jump into today's classes to mark attendance. |
| **Students** | Search/filter the student list, add a student, open a profile, edit, delete, or export the filtered list as CSV. |
| **Student profile** | See contact details, overall attendance, attended/late/absent breakdown, subject-wise performance and recent records. |
| **Classes** | Search/filter class sessions, schedule a new class, edit, mark attendance, or delete. |
| **Mark attendance** | Tap Present / Late / Absent per student, add optional notes, use "All present" or "Clear all", then save the whole class. |
| **Reports** | Filter by date range and group, review summary metrics, print the report, or download it as CSV. |
| **Settings** | Update your profile, change your password and sign out. |

Attendance percentage is calculated as:

```
attendance % = (present + late) / classes marked × 100
```

Students below **75%** are flagged as needing attention. Cancelled classes are excluded from reports.

---

## Tech stack

| Layer | Choice | Why it fits a beginner portfolio |
| --- | --- | --- |
| Server | **Node.js + Express 4** | Minimal, well-documented routing and middleware |
| Database | **MongoDB + Mongoose** | Flexible documents and readable schemas |
| Views | **EJS** | Plain HTML with small `<% %>` tags, no build tools |
| Styling | **Vanilla CSS** (modular files) | Easy to inspect and change; no framework needed |
| Interactivity | **Vanilla JavaScript** | One small `app.js` file with clearly labelled sections |
| Sessions | **express-session + connect-mongo** | Sessions survive server restarts when using a real database |
| Security | **helmet, bcryptjs, express-rate-limit, custom CSRF** | Practical security habits explained in code comments |
| Demo database | **mongodb-memory-server** (dev only) | Try the app without installing MongoDB |
| Testing | **Custom HTTP smoke test** | No test framework to learn first |

No React, no Tailwind, no bundler — just HTML, CSS, JavaScript and Node.

---

## Project structure

```text
student-attendance-system/
├── app.js                     Express app: security, sessions, routes, errors
├── server.js                  Starts DB, seeds data, launches the server
├── config/
│   └── db.js                  MongoDB connection helpers
├── middleware/
│   ├── asyncHandler.js        Catches errors in async route handlers
│   ├── auth.js                requireAuth / redirectIfAuthenticated
│   └── csrf.js                Synchroniser-token CSRF protection
├── models/
│   ├── Admin.js               Admin account + bcrypt hash + comparePassword()
│   ├── Student.js             Student details, status and group
│   ├── ClassSession.js        Class date, time, subject, group and status
│   └── Attendance.js          One record per student per class
├── routes/
│   ├── auth.js                Login / logout + rate limiting
│   ├── dashboard.js           Dashboard page
│   ├── students.js            Student list, filters, CRUD, CSV export
│   ├── classes.js             Class CRUD + attendance marking
│   ├── reports.js             Report filters + CSV export
│   └── settings.js            Profile and password updates
├── utils/
│   ├── analytics.js           Aggregation pipelines for dashboards/reports
│   ├── format.js              Dates, attendance labels, CSV escaping, errors
│   ├── icons.js               Inline SVG icon helper
│   ├── seedAdmin.js           Creates the first admin from .env
│   ├── seedDemo.js            Sample students, classes and attendance
│   └── validation.js          Normalises and validates form input
├── views/
│   ├── partials/              head, sidebar, topbar, flash, pagination, csrf
│   ├── auth/login.ejs
│   ├── dashboard/index.ejs
│   ├── students/              index, form, show
│   ├── classes/               index, form
│   ├── attendance/mark.ejs
│   ├── reports/index.ejs
│   ├── settings/index.ejs
│   └── error.ejs
├── public/
│   ├── css/                   base, components, layout, dashboard, pages,
│   │                          responsive, print (style.css imports them all)
│   ├── js/app.js              Sidebar, alerts, confirms, attendance interactions
│   └── favicon.svg
├── scripts/
│   ├── seedDemo.js            CLI: add demo data to the database in .env
│   └── smokeTest.js           End-to-end HTTP smoke test
├── .env.example               Copy to .env and fill in your values
├── .gitignore                 Ignores node_modules and .env
└── package.json
```

Each request follows the same simple path:

```text
Browser → app.js (security, session, CSRF) → route → Mongoose model → EJS view
```

---

## Quick start

### 1. Requirements

- **Node.js 20.19 or newer** (Node 22 LTS or 24 recommended; developed and tested on Node 24). Mongoose 9 and the demo database need this version.
- **npm** (comes with Node.js)
- Nothing else for the demo mode — no local MongoDB needed

Check your versions:

```bash
node -v
npm -v
```

### 2. Install dependencies

```bash
cd student-attendance-system
npm install
```

> The demo uses `mongodb-memory-server`, which keeps a MongoDB binary in its cache. On Windows the first demo start downloads a large archive (around 600 MB) and may take several minutes, so a slow first start is normal. Later starts reuse the cached binary. If `npm install` pauses on the `mongodb-memory-server` postinstall step, stop it and run `npm install --ignore-scripts`; the binary will be downloaded the first time you start the demo.

### 3. Create your `.env` file

```bash
# macOS / Linux
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

Open `.env` and set at least:

- `SESSION_SECRET` — a long random string (32+ characters)
- `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` — your first admin account
- `MONGODB_URI` — only needed when you move off demo mode

Generate a strong secret quickly:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 4. Run the demo (no database setup)

```bash
npm run dev:memory
```

Open **http://localhost:3000**.

This mode starts a temporary in-memory MongoDB, creates the admin from `.env`, and fills the app with realistic sample data (30 students, five weeks of classes and attendance records, plus two classes today). **Data disappears when the server stops**, so it is perfect for a first look — not for real use.

Sign in with the credentials from `.env`. With the example values that is:

```text
Email:    admin@attendly.app
Password: Attendance@123
```

The login page shows the demo credentials only while `SHOW_DEMO_CREDENTIALS=true`. **Turn this off before deploying.**

> The first demo start downloads and extracts the MongoDB binary into the user cache (`~/.cache/mongodb-binaries`), so it can take several minutes on a slow connection. Later starts are quick. No download is needed once the binary is cached.

---

## Using your own MongoDB

To keep data between restarts, use a real MongoDB database.

### Option A — MongoDB Atlas (free, recommended for deployment)

1. Create a free cluster at [mongodb.com/atlas](https://www.mongodb.com/atlas).
2. Add a database user with a strong password.
3. Under **Network Access**, allow your current IP (and `0.0.0.0/0` only if you must, e.g. for cloud hosting).
4. Copy your connection string and add the database name `student_attendance`, e.g.

   ```env
   MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/student_attendance?retryWrites=true&w=majority
   ```

   URL-encode special characters in the password (`@` → `%40`, etc.).

### Option B — Local MongoDB

If you already have MongoDB installed and running:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/student_attendance
```

### Then run

```bash
# Load sample data (optional)
npm run seed:demo        # only adds data when there are no students
npm run seed:demo -- --reset   # clears students/classes/attendance first

# Start the app
npm run dev              # auto-restarts with nodemon
# or
npm start                # plain node
```

On first start, the admin account from `.env` is created automatically only when no admin exists. Change the password from **Settings** after signing in, especially if you used the example values.

---

## Environment variables

| Variable | Required | Example | Purpose |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | Port the server listens on |
| `NODE_ENV` | No | `development` | Set to `production` when deployed (enables secure cookies, caching) |
| `MONGODB_URI` | Yes | `mongodb://127.0.0.1:27017/student_attendance` | MongoDB connection string |
| `SESSION_SECRET` | Yes | long random string | Signs session IDs; must be 32+ characters |
| `ADMIN_NAME` | No | `Samiksha Nikhare` | Name for the first admin account |
| `ADMIN_EMAIL` | Yes | `admin@attendly.app` | Email for the first admin account |
| `ADMIN_PASSWORD` | Yes | strong password | Password for the first admin (8–72 chars, letters + numbers) |
| `SHOW_DEMO_CREDENTIALS` | No | `true` | Shows demo credentials + autofill on the login page. **Set `false` in production** |
| `TRUST_PROXY` | No | `1` | Set to `1` behind Render/Railway/Nginx for secure cookies and rate limiting |
| `USE_MEMORY_DB` | No | `true` | Starts temporary in-memory MongoDB (demo only) |
| `SEED_DEMO` | No | `true` | Adds demo data on startup when the database is empty |

`.env` is git-ignored. Commit `.env.example` instead.

---

## How a few important parts work

### Attendance marking

1. `GET /classes/:id/attendance` finds active students matching the class's department, year and section, plus any already-saved attendance for that class.
2. Unsaved students default to **Present** in the page.
3. On submit, `POST /classes/:id/attendance` checks that every eligible student has a valid status (`present`, `late` or `absent`).
4. Records are saved with a single `Attendance.bulkWrite()` using upserts, so marking and updating use the same code.
5. Saving attendance moves a scheduled class to **Completed**. Cancelled classes cannot be marked.

The browser-side script keeps the coloured counts in sync, supports "All present", "Clear all", highlights rows without a choice, and asks for confirmation before deletes. The server always re-validates everything — client-side checks are only for convenience.

### Data model

- **Admin** — name, unique email, hashed password, last login.
- **Student** — name, unique roll number, unique email, optional phone, department, year (1–4), section (A–D), status (`active` / `inactive`).
- **ClassSession** — subject, optional topic, department, year, section, date (`YYYY-MM-DD`), start/end time (`HH:MM`), status (`scheduled` / `completed` / `cancelled`).
- **Attendance** — links one class and one student (unique together), status (`present` / `late` / `absent`), optional note, who marked it.

Deleting a student or class also removes its related attendance records so reports stay accurate.

### Dates and times

Class dates are stored as plain `YYYY-MM-DD` strings (not timezone-sensitive `Date` objects). That avoids the classic bug where a class scheduled for 19 December appears as 18 December for someone in another timezone.

### Validation

Every form is normalised and validated on the server (`utils/validation.js`) and friendly field-level errors are shown next to the inputs. Duplicate roll numbers, emails and clashing class sessions are checked with clear messages.

---

## Security

| Protection | How it works |
| --- | --- |
| Password storage | bcrypt hashing (12 rounds); the hash is excluded from normal queries with `select: false` |
| Session fixation | `req.session.regenerate()` runs after login and after a password change |
| Session cookies | `httpOnly`, `sameSite: 'lax'`, `secure` in production, 8-hour lifetime, signed with `SESSION_SECRET` |
| CSRF | A random token per session is embedded in every non-GET form and checked with `crypto.timingSafeEqual` |
| Login brute force | `express-rate-limit`: 10 attempts per 15 minutes per IP (successful logins are not counted) |
| Security headers | `helmet` with a strict Content-Security-Policy; no inline scripts or event handlers |
| Input safety | EJS escapes output (`<%= %>`), regex searches escape special characters, inputs are length-limited and validated |
| Safe redirects | Login only redirects to local paths |
| Open-redirect / access control | Every dashboard route goes through `requireAuth`, which also verifies the admin still exists |

Report and student CSV exports neutralise spreadsheet formula characters to reduce CSV injection risk.

---

## Available scripts

| Command | What it does |
| --- | --- |
| `npm start` | Runs `node server.js` (uses `.env` as-is) |
| `npm run dev` | Runs with nodemon for auto-restart during development |
| `npm run dev:memory` | Demo mode: in-memory MongoDB + demo data + nodemon |
| `npm run seed:demo` | Seeds demo students/classes/attendance into the database in `.env` |
| `npm run seed:demo -- --reset` | Clears students/classes/attendance before seeding |
| `npm run test:smoke` | Starts the app in memory mode and runs 45 end-to-end checks |

The in-memory demo pins MongoDB `7.0.24` through `MONGOMS_VERSION=7.0.24` so it downloads a known-good binary.

---

## Smoke test

```bash
npm run test:smoke
```

What it checks, over real HTTP against a temporary server and database:

- health check, security headers, custom 404 page
- login redirects, CSRF rejection, wrong password error, successful login
- every main page plus filtered student/class/report URLs
- report CSV export and student CSV export
- student create, validation errors, duplicate rejection, edit with `_method=PUT`, delete
- class schedule, duplicate and time validation, edit, cancel
- attendance page, missing-status rejection, bulk save, cancellation lock, cascade delete
- profile update/restore, password validation, full password change, old password rejected, new password accepted
- logout, protected route after logout, CSRF-protected logout

The test database is temporary — your real data is never touched.

---

## Deployment notes

Attendly is a standard Node.js web service and can be deployed to **Render, Railway, Fly.io** or any host that runs Node.

1. Push the project to GitHub (`.env` is ignored; never commit secrets).
2. Create a **MongoDB Atlas** cluster and allow access from your host.
3. Create a web service on your host:
   - Build command: `npm install`
   - Start command: `npm start`
   - Health check path: `/health`
4. Add environment variables:

   ```env
   NODE_ENV=production
   MONGODB_URI=mongodb+srv://...
   SESSION_SECRET=<long random string>
   ADMIN_NAME=Your Name
   ADMIN_EMAIL=you@example.com
   ADMIN_PASSWORD=<strong password>
   SHOW_DEMO_CREDENTIALS=false
   TRUST_PROXY=1
   ```

5. After the first deploy, sign in and change your password from **Settings** if needed.

Notes:

- `NODE_ENV=production` turns on secure (HTTPS-only) session cookies — always access the site via HTTPS.
- Demo mode (`USE_MEMORY_DB`) is for local previews only; never enable it in production.
- If your host's Node version is older than 20.19, set it to 20.19 or newer (Node 22 LTS is a good choice).

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `MONGODB_URI is missing` / `SESSION_SECRET must be at least 32 characters` | Copy `.env.example` to `.env` and fill in the values. |
| `connect ECONNREFUSED 127.0.0.1:27017` | No local MongoDB is running. Use `npm run dev:memory` for the demo, or switch `MONGODB_URI` to Atlas. |
| Error connecting to Atlas | Check database user/password (URL-encode special characters), network access allow-list, and that the cluster is running. |
| First `dev:memory` start is slow | It is downloading a MongoDB archive (roughly 600 MB on Windows) into `~/.cache/mongodb-binaries`. Wait for it once; later starts use the cache. |
| `npm install` appears stuck on `mongodb-memory-server` | Stop it and run `npm install --ignore-scripts`; the binary downloads when you first run the demo. |
| Port 3000 is already in use | Change `PORT` in `.env`. |
| "Too many sign-in attempts" | The login limiter allows 10 failed attempts per 15 minutes per IP. Wait, or restart the server in development. |
| Demo data missing | Demo seeding only runs when the database has no students. Use `npm run seed:demo -- --reset` on a real database, or just restart demo mode. |
| "Your session form token is invalid or expired" | Go back, refresh the page (session may have expired) and submit again. |

---

## What I learned / possible next steps

This project demonstrates:

- structuring a full-stack app into models, routes, middleware, utilities, views and static assets
- designing MongoDB schemas with validation, indexes and cascading deletes
- building aggregation pipelines for dashboard and report analytics
- implementing authentication, sessions, CSRF protection, rate limiting and security headers
- writing progressive enhancement with plain JavaScript (including keyboard and ARIA basics)
- testing real user flows end to end

Ideas for version 2:

- multiple admin roles and teacher accounts
- per-student attendance export (PDF) and email low-attendance alerts
- timetable / recurring class generation
- biometric or QR-based check-in
- dark mode

---

## License

MIT — free to use and adapt for learning and portfolio purposes.

Built as a B.Tech CSE portfolio project.
