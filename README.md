# DairyDesk

A web application for managing a small family-run milk business — built with the MERN stack. The owner records daily morning and evening milk quantities for every customer, generates monthly bills, tracks payments, and carries balances forward automatically. Customers can log in to review their own records and report incorrect entries.

---

## Screenshots

**Login page** — owner and customer tabs

![Login](docs/screenshots/01-login.png)

---

**Owner dashboard** — stat cards and monthly milk matrix

![Dashboard](docs/screenshots/02-dashboard.png)

---

**Daily milk entry** — bulk morning/evening entry for all active customers

![Daily Entry](docs/screenshots/03-daily-entry.png)

---

**Customers** — list with individual rates, login status, and live balances

![Customers](docs/screenshots/04-customers.png)

---

**Bills** — pending bills with Opening / Charges / Payments / Adjustments / Closing

![Bills](docs/screenshots/05-bills.png)

---

**Payments** — quick bulk entry with per-customer amount and payment method

![Payments](docs/screenshots/06-payments.png)

---

**Customer portal** — monthly milk table, bill summary, and outstanding balance

![Customer Portal](docs/screenshots/07-customer-portal.png)

---

**Issues** — owner issue management with Open reports and resolution panel

![Issues](docs/screenshots/08-issues.png)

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

## AI Development Experience — Using Code0

I used **[Code0 VS Code Extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0)** throughout the development of DairyDesk. It helped me understand the existing codebase, implement features, debug issues, and improve the application's overall functionality.

I first prepared a detailed implementation plan covering the application requirements, architecture, database collections, API endpoints, and development phases. I then used Code0 as a development assistant throughout the implementation process.

### Development activities using Code0

**1. Understanding the existing codebase**

Before making changes, I used Code0 to analyse the existing project structure, including the frontend pages, backend routes, services, database models, and utility functions.

- **How it helped:** It provided an overview of the existing implementation and identified missing features and areas that needed improvement.
- **What I verified:** I reviewed the relevant source files and compared the findings with the application's requirements.
- **Outcome:** I had a clearer understanding of the codebase and could plan the remaining development work without making unnecessary changes.

**2. Debugging issues through application testing**

During manual testing, I encountered issues in different parts of the application, including balance updates after payments, customer portal navigation, and date validation in daily milk entry.

- **How it helped:** I shared the issues and screenshots with Code0. It analysed the relevant frontend and backend files, identified possible causes, and helped implement targeted fixes.
- **What I verified:** I restarted the application and repeated the affected workflows to check whether the issues were resolved and whether existing functionality continued to work.
- **Outcome:** The reported issues were addressed, and the affected workflows worked as expected during retesting.

**3. Improving dashboard statistics and month navigation**

I wanted the dashboard to display previous-month statistics instead of the current month's running statistics. I also wanted month navigation across the application to remain within the available date range.

- **How it helped:** Code0 helped update the dashboard calculations, expose the application's starting month through the backend, and apply the appropriate navigation restrictions across the relevant pages.
- **What I verified:** I checked the displayed statistics against the underlying records and tested navigation at the starting month and current month boundaries.
- **Outcome:** The dashboard displayed the requested statistics, and month navigation followed the intended date range.

**4. Writing and running end-to-end tests**

I used Code0 to create an end-to-end integration test covering the main billing lifecycle, including customer creation, opening balances, daily entries, bill generation, payments, and balance carry-forward.

- **How it helped:** It helped prepare the test scenarios, execute them against the running application, and identify issues during testing.
- **What I verified:** I reviewed the test scenarios and checked the results for billing calculations, payment handling, duplicate prevention, finalized bills, and customer portal access.
- **Outcome:** The end-to-end test completed successfully, with the expected results for the tested workflows.

**5. Implementing reliable bulk payment handling**

The bulk payment feature required multiple customer payments to be saved together without creating duplicate records if a request was retried.

- **How it helped:** Code0 helped implement MongoDB transactions, an idempotency key, and a unique database index to handle duplicate requests safely.
- **What I verified:** I tested successful bulk payments, retry behaviour, and the handling of payment records to check that duplicate payments were not created.
- **Outcome:** Bulk payments were implemented with all-or-nothing transaction handling and duplicate-request protection.

### Overall experience

Using Code0 helped me work more efficiently, especially when understanding unfamiliar parts of the codebase, debugging issues, and testing complete workflows. I also reviewed the generated changes, tested the application, and checked the important business rules rather than relying only on generated code.

## Known Limitations

- The application is designed for a small, single-owner dairy business and does not include multi-branch or employee management.
- Payments are recorded manually by the owner. Online payment gateway integration is not included.
- Customer accounts are created and managed by the owner. Customers cannot register independently.
- MongoDB must run as a replica set to support bulk payment transactions.
- The application is currently intended to run in a local development environment. Production deployment requires appropriate hosting, environment configuration, and security settings.
