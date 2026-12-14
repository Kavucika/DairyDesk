# DairyDesk

A web application for managing a small family-run milk business — built with the MERN stack. The owner records daily morning and evening milk quantities for every customer, generates monthly bills, tracks payments, and carries balances forward automatically. Customers can log in to review their own records and report incorrect entries.

---

## Screenshots

> **Instructions for adding screenshots manually:**
>
> Create a `docs/screenshots/` folder in the project root and add the following images. Then replace each placeholder below with the actual image path.
>
> | Screenshot | What to capture |
> |---|---|
> | `docs/screenshots/01-login.png` | The login page showing Owner and Customer tabs |
> | `docs/screenshots/02-dashboard.png` | Owner dashboard with the stat cards and monthly milk matrix |
> | `docs/screenshots/03-daily-entry.png` | Daily milk entry table with morning/evening inputs filled in |
> | `docs/screenshots/04-customers.png` | Customers list page showing balances and status badges |
> | `docs/screenshots/05-bills.png` | Bills page showing pending bills with Opening / Charges / Payments / Closing columns |
> | `docs/screenshots/06-payments.png` | Payments entry screen with amount inputs beside customer names |
> | `docs/screenshots/07-customer-portal.png` | Customer portal showing the monthly table, bill summary, and outstanding balance |
> | `docs/screenshots/08-issues.png` | Owner issues page with an Open report and the resolve panel |
>
> Once added, embed them like this:
>
> ```markdown
> ![Login](docs/screenshots/01-login.png)
> ![Dashboard](docs/screenshots/02-dashboard.png)
> ```

---

## Features

### Owner

- **Daily milk entry** — Bulk entry screen for all active customers on a selected date. Morning and evening quantities are entered side-by-side with the total and amount calculated live. Only changed fields are sent to the server, so saving can never accidentally overwrite an untouched quantity with zero.
- **Monthly milk matrix** — Full calendar grid on the dashboard: every date × every customer, with Morning and Evening columns per customer, monthly totals, and prev/next month navigation.
- **Dashboard statistics** — Active customer count, today's morning/evening/total milk, previous month's milk quantity, charges and payments received, and total outstanding balance split by previous-month dues and current-month running charges.
- **Customer management** — Add customers with individual milk rates, optional opening balance, and optional login password. Edit details, activate/deactivate, enable/disable portal login. Rate changes only affect future entries — historical sales keep their rate snapshot.
- **Opening balance** — Recorded once as an immutable transaction (the customer's outstanding amount before they were added to DairyDesk). Corrections are adjustment records, never edits.
- **Monthly billing** — An idempotent batch generates one pending bill per applicable customer per month. The batch runs on a scheduler (1st of the month, 00:05 IST) and also runs on server startup to recover any months missed while the server was offline. Bills stay pending until the owner reviews and finalizes them. Finalized bills are never modified; later corrections become adjustment records.
- **Payment recording** — Quick bulk entry: type an amount beside a customer name and pick the payment method (Cash / UPI / Bank Transfer). The whole batch saves all-or-nothing in one MongoDB transaction. A client-generated idempotency key prevents duplicate payments on retry.
- **Adjustments** — Any correction to a finalized bill, opening balance, daily sale, or payment is recorded as an adjustment: original value, corrected value/delta, reason, timestamp, and the owner's identity.
- **Issue management** — Owner can view, review, and resolve all customer-reported issues. Corrections to open months update the daily record; corrections to finalized months create adjustments.

### Customer portal

- Read-only view of own monthly milk records (every date, rate, amount), bill summary (opening, charges, payments, closing), payment history, and current outstanding/credit balance.
- Month navigation clamped to the customer's creation month through the current month.
- Report an incorrect entry (date + description) for the owner to review.
- Login via mobile number and owner-assigned password.

---

## Technologies Used

| Layer | Technology |
|---|---|
| Frontend | React 19, React Router v7, Vite 6 |
| Backend | Node.js 20+, Express 4 |
| Database | MongoDB (Atlas or local replica set), Mongoose 8 |
| Auth | JWT (httpOnly cookie), bcryptjs |
| Scheduling | node-cron |
| Testing | Node.js built-in test runner, mongodb-memory-server (replica set), supertest |
| Dev tooling | Vite HMR, node --watch, concurrently |

---

## Architecture

```
DairyDesk/
├── client/                  # React + Vite frontend
│   └── src/
│       ├── pages/           # One file per page/route
│       ├── api.js           # Centralised fetch wrapper + helper utilities
│       ├── auth.jsx         # AuthContext (login state, role)
│       └── styles.css       # Single CSS file (no framework)
│
├── server/                  # Express backend
│   └── src/
│       ├── models/          # 8 Mongoose models (Users, Customers, DailySales,
│       │                    #   MonthlyBills, Payments, OpeningBalances,
│       │                    #   Adjustments, CustomerIssueReports)
│       ├── routes/          # Thin route handlers — parse request, call service
│       ├── services/        # Business logic (auth, billing, balance, payments…)
│       ├── utils/           # dates.js (IST), money.js (paise), errors.js
│       ├── config/          # db.js, env.js
│       └── index.js         # Startup: connect DB → ensureOwner → recoverMissedBills
│                            #          → startScheduler → listen
│
└── server/scripts/
    ├── seedOwner.js         # One-time owner account creation
    └── e2eTest.mjs          # End-to-end integration test (runs against live server)
```

**Key design decisions:**

- All money is stored as **integer paise** and all quantities as **integer milli-litres** — no floating-point money math anywhere on the backend.
- The balance calculation (`computeMonthFigures`) is **recursive**: it uses the previous finalized bill's closing balance as the opening for the next month. If no finalized bill exists, it derives the opening from scratch going back to the opening balance record.
- **Payments belong to the month of their date**, counted only once and never moved. Excess payments become credit (negative closing balance) that automatically reduces the next month's bill.
- **Bills are immutable once finalized.** The only mechanism for changing historical figures is an Adjustment record with a full audit trail.
- The customer portal resolves identity **from the server session only** — any customer ID supplied in the request URL or body is silently ignored.

---

## Prerequisites

- **Node.js** 20 or later
- **MongoDB** running as a **replica set** (required for all-or-nothing bulk payment transactions)
  - Easiest option: [MongoDB Atlas free tier](https://cloud.mongodb.com) (M0, free)
  - Local option: MongoDB Community 7+ started with `--replSet rs0` and `rs.initiate()` run once

---

## Setup and Installation

### 1. Clone the repository

```bash
git clone <your-repo-url>
cd DairyDesk
```

### 2. Install all dependencies

```bash
npm run install:all
```

This installs dependencies for the root, server, and client in one command.

### 3. Configure environment variables

```bash
# Windows
copy server\.env.example server\.env

# macOS / Linux
cp server/.env.example server/.env
```

Open `server/.env` and set the values:

```env
PORT=4000
MONGODB_URI=mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/dairydesk
JWT_SECRET=replace-with-a-long-random-string
JWT_EXPIRES_IN=7d
OWNER_EMAIL=owner@yourdairy.local
OWNER_PASSWORD=changeme123
OWNER_NAME=Owner
CLIENT_ORIGIN=http://localhost:5173
RUN_SCHEDULER=true
```

> **MongoDB Atlas setup:** Create a free M0 cluster → Database Access (add a user) → Network Access (add `0.0.0.0/0` for dev) → Connect → Drivers → Node.js 6.x → copy the connection string.

### 4. Create the owner account

```bash
npm run seed:owner
```

This creates the owner login using `OWNER_EMAIL` and `OWNER_PASSWORD` from `.env`. It is idempotent — safe to run multiple times.

---

## Running the Application

Open **two separate terminals** in the project root:

**Terminal 1 — Backend (port 4000)**
```bash
npm --prefix server run dev
```

**Terminal 2 — Frontend (port 5173)**
```bash
npm --prefix client run dev
```

Then open **http://localhost:5173** in your browser.

**Owner login credentials** (from your `.env`):
- Email: value of `OWNER_EMAIL`
- Password: value of `OWNER_PASSWORD`

Customer accounts are created by the owner through the Customers page.

---

## Running Tests

```bash
npm test
```

The test suite uses an in-memory MongoDB **replica set** (`mongodb-memory-server`), so no external database is needed. Tests are fully self-contained and cover:

- Authentication and role-based access control
- Customer CRUD, opening balances, and adjustment-only corrections
- Daily entry data-safety rules (untouched fields preserved, explicit zero saved, duplicates impossible)
- Dashboard statistics and monthly matrix accuracy
- Idempotent bill generation (scheduler + startup recovery)
- Billing formula: carry-forward, excess-payment credit, payment-date boundary
- All-or-nothing bulk payments with duplicate-proof idempotency key
- Customer portal session isolation (forged IDs ignored)
- Issue reporting and owner resolution

---

## End-to-End Test

An end-to-end integration test runs against the live server:

```bash
# Start the server first (npm --prefix server run dev), then:
node server/scripts/e2eTest.mjs
```

This creates test customers with November opening balances, seeds November and December daily entries, generates bills, records payments, finalizes November bills, verifies that December bills carry the correct opening balance from finalized November bills, tests idempotency and double-finalize rejection, and checks customer portal isolation.

---

## Financial Rules (brief)

| Rule | Behaviour |
|---|---|
| Opening balance | Immutable record, counted once in the first applicable month's bill |
| Rate changes | Only affect future daily entries; historical sales keep their rate snapshot |
| Bill generation | Idempotent; unique index on `{customer, month, year}` prevents duplicates |
| Finalized bills | Never modified; corrections go in as Adjustment records |
| Payments | Belong to their calendar month; excess becomes credit carried to next bill |
| Bulk payments | All-or-nothing MongoDB transaction; idempotency key prevents duplicate saves |

---

## AI Development Experience — Built with Code0

DairyDesk was developed entirely using **[Code0](https://code0.dev)** (Kiro), an AI-powered development environment. Code0 acted as a collaborative software engineer throughout the project — writing code, debugging issues, running tests, and explaining decisions.

### How Code0 was used

Code0 was given the full implementation plan (8 phases, 30 API endpoints, 8 database collections) as a specification document. From that starting point, it:

- Read and understood the existing codebase before making any changes
- Proposed and explained design decisions (e.g. recursive balance carry-forward, idempotency key design for payments)
- Made targeted edits rather than rewriting files unnecessarily
- Ran the application, caught errors from server logs, and fixed them
- Wrote and ran the end-to-end test suite against the live server to verify correctness

### Specific tasks where Code0 was used

**1. Full-stack codebase analysis before any changes**
Before touching a single file, Code0 analysed all 60+ files — every model, route, service, utility, and frontend page — and produced a complete inventory of what was implemented, what was missing, and what had minor gaps. This grounded all subsequent work in the actual code rather than assumptions.

**2. Identifying and fixing 5 real bugs from live testing**
After the application was running and tested manually, the user reported 5 bugs with screenshots. Code0 read the relevant source files, diagnosed each bug (e.g. outstanding balance not refreshing after payment save; customer portal navigation not clamped; daily entry allowing future dates), applied targeted fixes across both backend and frontend, and restarted the server — without touching any unrelated code.

**3. Dashboard stats redesign and navigation clamping**
When the user requested that "this month" stats be replaced with "previous month" stats, and that all month navigation be restricted to the application's active date range, Code0 modified the backend `getDashboardStats` service to compute the correct figures, exposed a new `appStartMonth` field (derived from the earliest customer's `createdAt`), and updated all four pages that had month navigation — clipping each one at the correct boundary.

**4. End-to-end test suite written and run automatically**
Code0 wrote a 15-section end-to-end test script (`server/scripts/e2eTest.mjs`) that covers the entire billing lifecycle: creating customers with opening balances, seeding multi-month daily entries, generating bills, recording payments, finalizing months, verifying December bills carry the exact paise value from finalized November bills, testing idempotency, double-finalize rejection, and customer portal session isolation. The script was run against the live Atlas-connected server and all assertions passed.

**5. MongoDB transaction and idempotency architecture**
The bulk payment feature required MongoDB multi-document transactions (Atlas replica set), a client-generated idempotency key to prevent duplicate payments on retry, and a unique compound index `{bulkRequestId, customer}` to make duplication structurally impossible. Code0 designed and implemented this pattern across the Payment model, payment service, and frontend — including the logic to retain the idempotency key across retries and discard it only on confirmed success.

---

## Licence

MIT
