# PayAssured Technology Desk

[![CI](https://github.com/thanmaydr0/paysure/actions/workflows/ci.yml/badge.svg)](https://github.com/thanmaydr0/paysure/actions/workflows/ci.yml)

An internal asset and subscription workspace for tracking employee equipment, recurring software costs, renewals, warranty dates, unused licenses, and monthly budget exposure.

## Features

- Employee directory with department/status filters, unique identifiers, editable profiles, and assigned asset counts.
- IT asset inventory with search, category/status/custodian filters, purchase value sorting, detail editing, QR labels, CSV export, and assignment audit history.
- Assignment and unassignment actions that enforce employee and asset status rules in database transactions.
- Subscription register with cycle/category/status filters, license utilization, renewal actions and history, and CSV export.
- Live dashboard summary, expense/category and asset/status charts, overdue and upcoming renewals, warranty expiry, low-utilization recommendations, and budget comparison.
- JWT authentication with administrator, manager, and viewer roles.
- Optional email reminders over configured SMTP.
- OpenAPI/Swagger documentation at `/docs` and a PostgreSQL Docker Compose setup.

## Technology stack

- Python 3.11, FastAPI, SQLAlchemy 2.0, psycopg 3, Pydantic v2, PostgreSQL.
- React 18, Vite, TypeScript, React Router, TanStack Query, react-hook-form, Zod, Recharts, Tailwind CSS.
- pytest, Ruff, mypy, Vitest, ESLint, TypeScript, and Playwright.

## Project structure

```text
backend/app/           FastAPI application, domain services, SQLAlchemy models
backend/app/db/         PostgreSQL engine and session dependency
backend/scripts/       Apply-schema, seed, OpenAPI export, and IST reminder cron commands
db/schema.sql          Idempotent PostgreSQL tables, constraints, triggers, and indexes
db/seed.sql            IST-relative fictional demo records; resets demo register data
tests/backend/         Pytest API and seed-user tests
docs/                  Assignment, design, decisions, progress, OpenAPI schema, requirement trace
frontend/              React application, Vite config, Nginx config, and Playwright E2E suite
screenshots/           Required product UI screenshots
.env.example           Environment variable template
pytest.ini             Root pytest discovery and backend import path
docker-compose.yml     PostgreSQL, backend, frontend, and optional reminders cron services
```

## Prerequisites

- Python 3.11.
- Node.js 22.12 or newer and npm.
- PostgreSQL 16 or a compatible PostgreSQL service. Docker Desktop is optional for local development and required for the Compose workflow.

## Local setup

1. Copy `.env.example` to `.env`. Set `DATABASE_URL` to a PostgreSQL URI, a strong `JWT_SECRET`, and a private `SEED_DEMO_PASSWORD`. Keep `.env` out of version control. Remote PostgreSQL URLs automatically use psycopg 3 and `sslmode=require`.
2. Install the pinned backend dependencies and apply the schema and fictional sample data:

   ```powershell
   cd backend
   py -3.11 -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements-dev.txt
   python -m scripts.apply_schema
   python -m scripts.seed
   ```

   `apply_schema` can be run repeatedly. `seed.sql` deliberately resets employees, assets, subscriptions, and dependent history/log rows; use it only with the demo database. Demo users are upserted separately with hashed passwords.

3. Install and start the backend:

   ```powershell
   uvicorn app.main:app --reload --port 8000
   ```

4. In another terminal, install and start the frontend:

   ```powershell
   cd frontend
   npm ci
   npm run dev
   ```

5. Open `http://localhost:5173`. Sign in as `admin@example.test` using `SEED_DEMO_PASSWORD` (the documented demo-only default is `demo-only-change-me`). Change it before using the app beyond local evaluation.

## Database and sample data

The SQL seed is deterministic relative to the current IST date and intentionally truncates the demo register before re-inserting it. It loads eight fictional employees, fourteen assets across all categories and statuses, and ten subscriptions across all billing cycles/categories. It includes matching assignment/renewal history, current and next-month budgets, and reminder defaults. `seed.py` also upserts three demo users with password hashes; user rows are not stored in the SQL seed file.

The PostgreSQL schema uses CHECK constraints for enumerated values and cross-field business rules. `employees.email` is unique case-insensitively, asset assignment status must agree with the nullable employee foreign key, and employee deletion is restricted while assets refer to that employee. It installs `pg_trgm` in the `extensions` schema for text search, adds update timestamp triggers, and enables RLS on every application table. Tables are read and written through the authenticated FastAPI service; no anonymous or Supabase `authenticated` Data API policies are granted.

```powershell
cd backend
python -m scripts.seed
```

Use `python -m scripts.seed --apply-schema` to apply the schema before seeding. `python -m scripts.reset_db` drops and recreates only assignment objects; it refuses in production unless `--force` is supplied. Append `--seed` to repopulate after reset. All seeded people and vendors are fictional.

## Environment variables

| Variable                                                                                | Purpose                                                                                                                |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                          | PostgreSQL URL; accepts `postgres://` and `postgresql://`, normalizes to psycopg 3, and requires TLS for remote hosts. |
| `TEST_DATABASE_URL`                                                                     | Optional isolated database URL for database integration checks.                                                        |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`                                     | Local Compose database settings.                                                                                       |
| `ENVIRONMENT`                                                                           | Runtime environment label; production database resets require an explicit `--force`.                                   |
| `CORS_ORIGINS`                                                                          | Comma-separated list of allowed browser origins.                                                                       |
| `APP_FAKE_TODAY`                                                                        | Optional `YYYY-MM-DD` test override for IST date logic. Leave blank in normal use.                                     |
| `JWT_SECRET`                                                                            | JWT signing key; use a random value at least 32 characters long.                                                       |
| `JWT_EXPIRE_MINUTES`                                                                    | Access-token lifetime.                                                                                                 |
| `SEED_DEMO_PASSWORD`                                                                    | Password hashed for the three demo accounts; use a demo-only value.                                                    |
| `DEFAULT_MONTHLY_BUDGET`                                                                | Fallback technology budget in INR when a month has no configured row.                                                  |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_USE_TLS` | Optional outbound renewal reminder transport.                                                                          |
| `REMINDER_RECIPIENTS`, `REMINDER_LEAD_DAYS`                                             | Comma-separated reminder recipients and lead-day defaults.                                                             |
| `MAIL_BACKEND`                                                                          | `smtp`, `console`, or `outbox`; outbox messages are written under the ignored `backend/outbox/` directory.             |
| `REMINDER_SCHEDULER`                                                                    | Starts the in-process 09:00 IST scheduler only when set to `true`; disabled by default.                                |
| `APP_BASE_URL`, `PRODUCTION_API_URL`, `FRONTEND_BASE_URL`, `CRON_SECRET`                | Local/production API URLs (advertised in OpenAPI), web origin, and scheduled reminder token.                           |
| `SEED_ON_START`, `POSTGRES_PORT`                                                        | Auto-seed on first Compose start (`true`) and host PostgreSQL port (`5432`).                                           |
| `VITE_API_BASE_URL`, `VITE_SHOW_DEMO_HINT`                                              | Frontend API base URL (runtime `config.js` in Docker, Vite env locally) and optional login demo hint.                  |

No API key or database password is required for normal application features. Configure real SMTP credentials only in the deployment environment when reminders are needed.

## API overview

All JSON endpoints are under `/api`. Successful JSON responses use `{"data": ..., "meta": ...}`; paginated lists include page, page size, total, and total pages. Errors use `{"error":{"code":"...","message":"...","details":[]}}`. API validation returns 422, missing resources 404, and uniqueness/state conflicts 409. Non-integer resource IDs return the same 422 error envelope. List endpoints accept `page`, `page_size` (maximum 100), `q`, `sort`, and `order`, plus the filters listed below.

| Resource                      | Endpoints                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication                | `POST /auth/login`, `GET /auth/me`, `POST /auth/users` (administrator only)                                                                                                                                                                                                                                                                                                                                 |
| Employees                     | `POST /employees`, `GET /employees`, `GET /employees/{id}`, `PATCH /employees/{id}`, `GET /employees/{id}/assets`, `GET /exports/employees.csv`                                                                                                                                                                                                                                                             |
| Assets                        | `POST /assets`, `GET /assets`, `GET /assets/meta`, `GET /assets/{id}`, `PATCH /assets/{id}`, `POST /assets/{id}/assign`, `POST /assets/{id}/unassign`, `GET /assets/{id}/history`, `GET /assets/history`, `GET /assets/{id}/qr.png?size=400`, `GET /assets/{id}/qr.svg`, `GET /assets/{id}/label.pdf`, `GET /assets/qr-sheet.pdf?ids=1,2`, `GET /exports/assets.csv`, `GET /exports/assignment-history.csv` |
| Subscriptions                 | `POST /subscriptions`, `GET /subscriptions`, `GET /subscriptions/meta`, `GET /subscriptions/{id}`, `PATCH /subscriptions/{id}`, `POST /subscriptions/{id}/renew`, `GET /subscriptions/{id}/history`, `GET /subscriptions/renewals/history`, `GET /exports/subscriptions.csv`, `GET /exports/renewal-history.csv`                                                                                            |
| Dashboard and recommendations | `GET /dashboard/summary`, `GET /dashboard/expenses`, `GET /dashboard/upcoming-renewals?days=30`, `GET /dashboard/warranty-expiries?days=30`, `GET /dashboard/recommendations`, `GET /recommendations`                                                                                                                                                                                                       |
| Budgets                       | `GET /budgets`, `PUT /budgets/{yyyy-mm}`, `GET /budgets/current`, `GET /budgets/comparison?months=12`                                                                                                                                                                                                                                                                                                       |
| Reminder administration       | `GET/PUT /reminders/settings`, `POST /reminders/test`, `POST /reminders/run`, `GET /reminders/log`                                                                                                                                                                                                                                                                                                          |
| Legacy administration/export  | `GET /budget`, `PATCH /budget`, `POST /dashboard/send-renewal-reminders`, `GET /export/employees.csv`, `GET /export/assets.csv`, `GET /export/subscriptions.csv`                                                                                                                                                                                                                                            |

Asset creation always sets status to `Available`; the request rejects `asset_status` and `assigned_employee_id`. A non-empty serial number is required, the purchase price must be positive and within `NUMERIC(12,2)`, and purchase dates cannot be in the future in IST. Asset filters include `category`, `status`, `assigned_employee_id` (including the literal `unassigned`), and `warranty_expiring_within_days`. Asset search is case-insensitive across name, asset code and serial number. Sort by `purchase_price`, `purchase_date`, `asset_name`, `asset_code`, `warranty_expiry_date`, or `created_at`. List and detail records include warranty status; detail records also include the 20 latest assignment events. Subscription filters include `category`, `status`, `billing_cycle`, exact case-insensitive `provider`, `low_utilization`, `renewing_within_days`, and `auto_renewal`; supported sort keys include `monthly_equivalent` and `utilization`, evaluated in SQL before pagination. Subscription records include monthly/annual equivalents, unused licenses, one-decimal utilization, estimated unused monthly cost, exclusion status, and IST renewal state. Subscription detail includes its latest 20 renewal history entries. Renewal accepts an optional `Idempotency-Key` header. Employee filters include `department` and `status`. Search checks employee names/IDs/emails/departments, asset names/IDs/serial numbers, and subscription names/providers. Swagger UI is available at `/docs`, ReDoc at `/redoc`, and the OpenAPI JSON at `/openapi.json` (exported to `docs/openapi.json` via `python -m scripts.export_openapi`).

## Business logic

- Purchase and subscription prices are `NUMERIC(12,2)` in PostgreSQL and `Decimal` in Python. API money fields are decimal strings with two places. Dashboard totals accumulate at full precision and round half-up once to two places. The UI uses Indian grouping such as `₹2,64,000.00`.
- Dashboard purchase value includes Retired assets; `purchase_value_excluding_retired` is available as a separate summary value. Summary budget fields use the explicit current IST month budget or the configured default. Dashboard monthly-versus-budget rows repeat the current Active subscription run-rate for each month; they do not represent historical billing. Renewal and warranty endpoints accept `days` from 0 through 365, defaulting to 30.
- Monthly equivalents are monthly cost, quarterly cost divided by three, half-yearly cost divided by six, and yearly cost divided by twelve. Annual equivalents multiply those costs by 12, 4, 2, or 1 respectively.
- Cancelled and expired subscriptions do not affect recurring expense, unused-license totals, or renewal lists. Their monthly and annual equivalents remain visible with `excluded_from_totals=true`, while their estimated unused-license monthly cost is `0.00`. Active unused-license allocation is monthly equivalent cost × unused seats / total seats; it is an estimate, not a guaranteed saving.
- License utilization below 50% is highlighted. The recommendation panel includes active subscriptions below that threshold.
- All “today” and “now” date logic uses `app/core/time.py` in Asia/Kolkata. The 30-day window is inclusive from today through today + 30 days. Past-due active renewals appear in a separate overdue list. Warranty reminders exclude retired assets.
- Renewal uses calendar arithmetic from the stored next renewal date, including when it is overdue; each action advances one billing period instead of jumping to today. `dateutil.relativedelta` clamps month-end dates: for example, 31 January + one month becomes 28 February (or 29 in a leap year). The locked update and history insert share a transaction; the optional unique idempotency key prevents repeat renewal. History preserves the cost and cycle at renewal time.
- Assignment, unassignment, renewal, and multi-row status changes lock the relevant database row and commit related history in the same transaction.
- Monthly budgets are stored per month, with `app_settings.default_monthly_budget` and `DEFAULT_MONTHLY_BUDGET` as fallbacks. Budget comparisons use the current active subscription run-rate for each selected month, with variance defined as run-rate minus budget.
- CSV downloads stream all filtered rows without loading the result set into memory, include a UTF-8 BOM, use RFC 4180 quoting, prefix formula-like cells with a single quote, and format money as plain two-place decimals. QR codes encode the frontend asset URL with error correction M.
- Renewal reminders group due subscriptions into one daily digest per recipient. Delivery keys include subscription, renewal date, lead days, and recipient; sent records are skipped on reruns, failed records are retried, and a PostgreSQL advisory lock serializes concurrent job runs. SMTP uses STARTTLS; console and outbox backends support development. The in-process scheduler is disabled by default; the cron-secret endpoint is the production trigger.
- Asset assignment can only be changed through assign/unassign. Changing an assigned asset to Available, Under Maintenance, or Retired unassigns it and records history. An employee with assigned assets cannot be made inactive.
- Warranty status is computed for each asset in IST: expired before today, expiring soon from today through the next 30 days, and valid after that. The asset database CHECK constraints also prevent empty serial numbers and assignment status/employee mismatches.
- Cost recommendations are deterministic estimates. Each subscription contributes at most one numeric savings rule, choosing the highest saving to avoid double-counting; no vendor discount is assumed. Auto-renewal is informational, and no payment processing is performed.

## Testing and quality checks

Run the complete Windows friendly suite from the repository root with `npm run verify`. It installs dependencies, runs backend lint/type/coverage checks, runs frontend lint/type/coverage checks, verifies the generated OpenAPI contract, starts a seeded isolated schema for Playwright, builds the frontend, and scans for secrets. See [docs/TESTING.md](docs/TESTING.md) for PostgreSQL setup and local commands.

Backend, from the repository root:

```powershell
backend\.venv\Scripts\python.exe -m pytest -q
cd backend
python -m ruff check app scripts ..\tests\backend
python -m ruff format --check app scripts ..\tests\backend
python -m mypy app scripts
```

Frontend, from `frontend/`:

```powershell
npm test
npm run lint
npm run typecheck
npm run build
npm run test:ui
```

The API suite applies the PostgreSQL schema to an isolated test schema and drops it after the run. Set `TEST_DATABASE_URL` to a disposable PostgreSQL database; tests do not use SQLite or an in-memory substitute.

## Docker Compose (optional)

For containerized execution after configuring `.env` (`cp .env.example .env`), run:

```powershell
docker compose up --build
```

The web UI is served at `http://localhost:3000` (with runtime config injected into `/config.js`), the API at `http://localhost:8000`, Swagger UI at `http://localhost:8000/docs`, and ReDoc at `http://localhost:8000/redoc`. PostgreSQL applies `db/schema.sql` and `db/seed.sql` on first volume initialization, and `backend` seeds demo users automatically on first start when `SEED_ON_START=true`. To also run the optional daily 09:00 IST reminder scheduler container:

```powershell
docker compose --profile reminders up --build
```

To re-seed manually inside the container, run `docker compose exec backend python -m scripts.seed --apply-schema`.

## Screenshots

The `screenshots/` directory contains the technology dashboard, IT asset list, IT asset detail, subscription list, and subscription detail screens.

## Known limitations and submission checklist

- A live public deployment URL and repository submission are not included in this local checkout. The deployment blueprint and Compose setup are provided; publish them in the candidate-owned hosting and GitHub accounts before submission.
- Renewal email dispatch is manual from the dashboard and depends on SMTP configuration. No background scheduler or payment integration is included.
- The API does not create tables at startup; apply `db/schema.sql` or run the database scripts before starting application workflows.
- Fill in candidate identity and repository details when submitting: candidate name, email, phone, public GitHub repository URL, and live application URL if deployed.

## Submission deadline

05:00 PM IST, 16 December 2026.
