# Production Deployment

This guide deploys the FastAPI API and React site to Render, with Supabase Postgres. The Blueprint is in [`render.yaml`](../render.yaml). It creates a new Render project named `Paysure` with a `production` environment containing `payassured-api`, `payassured-web`, and the daily `payassured-reminders` cron job. It leaves the existing `My project` and its services untouched.

The API is configured on Render's Free plan for an assignment/demo deployment. Render documents Free services as unsuitable for production workloads: they can sleep, restart, and have networking limits. The cron job is not Free; its smallest plan is billed while it runs and has a $1/month minimum. The static site is Free. Check the current [Render Free plan limitations](https://render.com/docs/free) and [cron billing](https://render.com/docs/cronjobs#compute-plans-and-billing) before applying the Blueprint.

The initial free deployment uses [`render.api-site.yaml`](../render.api-site.yaml), which creates `Paysure/production` with only the API and static site. The daily reminders cron remains defined in `render.yaml` but is pending because Render requires billing details for its minimum $1/month cron plan and the user chose to leave reminders pending. Once the paid cron is authorized, change the Blueprint path to `render.yaml` and sync it.

The live API is [payassured-api.onrender.com](https://payassured-api.onrender.com) and the live site is [payassured-web.onrender.com](https://payassured-web.onrender.com). The active Render Blueprint is `Paysure production`, using `render.api-site.yaml` from `main`.

## 1. Create and secure Supabase Postgres

1. In the Supabase Dashboard, create a project and choose a strong database password. Keep the password in a password manager; do not put it in the repo.
2. In the project, choose **Connect** and copy the **Session pooler** connection string. Use the pooler hostname and port `5432`; the username normally includes the project reference (for example, `postgres.<project-ref>`). URL-encode special characters in the password if needed. The Session pooler is the suitable option for the persistent API and works on IPv4-only hosts such as Render Free.
3. Apply the schema from the repo. In a local ignored `.env` at the repo root, temporarily set `DATABASE_URL` to the Session pooler URL. From PowerShell:

   ```powershell
   Set-Location C:\5thsem\Projects\paysure\backend
   python -m scripts.apply_schema
   python -m scripts.seed
   ```

   `scripts.apply_schema` applies `db/schema.sql`; `scripts.seed` inserts the fictional sample records and demo accounts. Before seeding, set `SEED_DEMO_PASSWORD` in the ignored `.env` to a strong password you choose. The seed script sets that password on all three demo users. The admin login email is `admin@example.test`.

   Keep the Supabase URL/password and demo password out of shell history, screenshots, and Git. Remove the temporary production URL from `.env` when local commands are finished.

4. Alternatively, copy the complete contents of [`db/schema.sql`](../db/schema.sql) into the Supabase **SQL Editor** and run it there. Then set `DATABASE_URL` locally and run `python -m scripts.seed` from `backend` to load demo records and accounts.
5. Disable Supabase's auto-generated Data API for this project: **Project Settings → Integrations → Data API → Enable Data API: off**. This app uses direct PostgreSQL connections and does not use Supabase REST, GraphQL, Auth, or client libraries. With the Data API disabled, its generated REST endpoints do not respond.
6. The schema also enables RLS on all nine application tables and deliberately creates no policies. This is defense in depth for any later Data API configuration: `anon` and `authenticated` cannot access rows under RLS, while the database owner used by this backend (and roles with `BYPASSRLS`) can. Do not add broad policies to silence a Supabase advisor warning. Keep these statements in the commented **SUPABASE DATA API GUARD** block in `schema.sql`.

Supabase distinguishes RLS from Data API exposure: RLS determines row access; grants and the Data API integration determine whether roles can reach objects at all. This deployment disables the Data API as requested and keeps RLS enabled with no policies. See Supabase's [API security guide](https://supabase.com/docs/guides/api/securing-your-api) and [RLS behavior](https://supabase.com/docs/guides/database/postgres/row-level-security).

### Pooler prepared statements

The Blueprint uses the Session pooler on port `5432` by default. If you switch to Supabase's **Transaction pooler** on port `6543`, set `DB_DISABLE_PREPARED=true` on the API in Render. The SQLAlchemy engine passes `prepare_threshold=None` to psycopg in that mode, because the transaction pooler does not support prepared statements. The cron job inherits the setting from the API service. Set it to `false` for the Session pooler.

## 2. Prepare the repository

1. Commit and push these deployment files to the Git provider branch you will connect to Render. I have not created a commit.
2. Ensure the pushed branch contains `render.yaml`, `backend/scripts/run_reminders.py`, `scripts/verify_deployment.py`, and `docs/DEPLOYMENT.md`.
3. In Render, connect the Git provider account that can read this repository. Blueprint sync reads the file from the pushed branch; local unpushed files are not visible to Render.

## 3. Apply the Render Blueprint

From the Render Dashboard:

1. Open **New → Blueprint**, connect the repository, select the branch containing the Blueprint, and set the path to `render.api-site.yaml` at the repository root. The Blueprint plan creates the separate Render project `Paysure` and its `production` environment.
2. For the initial free deploy, set the Blueprint path to `render.api-site.yaml`. Review the API and static-site names and commands:

   | Service | Type / plan | Root directory | Build command | Start command |
   | --- | --- | --- | --- | --- |
   | `payassured-api` | Python web / `Free` | `backend` | `pip install -r requirements.txt` | `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"` |
   | `payassured-web` | Static site / Free | `frontend` | `npm ci && npm run build` | Render serves `dist` |
   | `payassured-reminders` | Python cron / `0.5c-512mb` — pending billing | `backend` | `pip install -r requirements.txt` | `python -m scripts.run_reminders` |

   The static site's Blueprint field is `staticPublishPath: dist` (Render's field name for the publish path). It has the SPA rewrite `/* → /index.html` and the security response headers in `render.yaml`.

3. Set the prompted API values in the Blueprint form. Values marked `sync: false` stay in Render and are not stored in YAML:

   | Key | Value to enter |
   | --- | --- |
   | `DATABASE_URL` | Supabase **Session pooler** URL, port `5432`, database `postgres`; use port `6543` only if you also set `DB_DISABLE_PREPARED=true`. |
   | `SMTP_HOST` | Your SMTP provider's hostname. |
   | `SMTP_USERNAME` | Your SMTP provider's username; leave blank only if the provider does not use SMTP authentication. |
   | `SMTP_PASSWORD` | Your SMTP provider's password or app password; leave blank only if the provider does not use SMTP authentication. |
   | `SMTP_FROM` | The verified sender address accepted by your SMTP provider. |

   `JWT_SECRET` and `CRON_SECRET` use Render's `generateValue: true`; leave their generated values in place. Do not paste them into chat or commit them. If Render's initial setup asks for the generated values, let Render generate them.

4. The Blueprint includes first-pass URL values based on the service names:

   - API: `https://payassured-api.onrender.com`
   - Static site: `https://payassured-web.onrender.com`

   Render may choose a different subdomain if a name is unavailable. The initial values let the services build; after the first deploy, read the actual public URLs from each service's **Settings** page and complete Step 4 below. `CORS_ORIGINS` must be the static site's exact origin, with `https://` and no trailing slash. `VITE_API_BASE_URL` must be the API's exact origin, with `https://` and no trailing slash.

5. Apply the API/site Blueprint. Select Oregon for the API if Render asks for a region; the static site has no compute region. Watch both deploys until they finish. Do not add or sync the cron while billing is pending.

The web start command enables Uvicorn proxy-header handling and trusts forwarded headers from Render's ingress, as required for client IP/scheme awareness. `/docs`, `/redoc`, and `/openapi.json` remain enabled for the assignment; this configuration does not disable Swagger's interactive controls.

## 4. Confirm URLs and environment values after the first deploy

Do these steps in order after Render assigns the public URLs:

1. Open `payassured-web` → **Settings** and copy its public `onrender.com` URL.
2. Open `payassured-api` → **Environment**. Set both `CORS_ORIGINS` and `FRONTEND_BASE_URL` to the exact static-site origin from Step 1 (no trailing slash). Save and deploy the API.
3. Open `payassured-api` → **Settings** and copy its public URL.
4. Open `payassured-web` → **Environment**. Set `VITE_API_BASE_URL` to the exact API origin from Step 3 (no trailing slash), then select **Save, rebuild, and deploy**. This value is embedded in the Vite build.
5. After both deployments finish, verify the URLs and CORS preflight with the verification script in Step 7. If you later change either public URL or add a custom domain, update both sides and redeploy the API and static build.

The render.yaml values use the service names above as a first-pass prediction. If the actual URL differs, the Dashboard value is the one to use. Keep the Blueprint values aligned before any later Blueprint sync so the sync does not restore an old origin.

## 5. Configure email and reminders

1. The web service uses `MAIL_BACKEND=smtp`, `SMTP_PORT=587`, and `SMTP_USE_TLS=true`. Use a provider that permits outbound SMTP on the selected plan. Render Free web services block outbound ports `25`, `465`, and `587`; the Free API therefore cannot send the test email or manually triggered SMTP mail over those ports. The scheduled cron is a paid compute service and runs the reminder job directly against Postgres, independently of the sleeping API.
2. In the PayAssured app, sign in as admin and set real reminder recipients and enable reminders under **Settings → Reminders**. Seed data deliberately starts with reminders disabled and a fictional `.test` recipient. Do not enable delivery until a verified sender, real recipients, and SMTP credentials are configured.
3. Use the cron job's **Trigger Run** action once after saving settings. Review its run logs and the app's reminder log. `run_reminders` uses the existing PostgreSQL advisory lock and delivery log for idempotence; the script exits nonzero if sending failed so the cron run is reported as failed.
4. The daily schedule is `30 3 * * *` UTC, which is 09:00 Asia/Kolkata. Supabase and Render settings are not changed by this step.

## 6. Production safeguards and runtime behavior

- The API refuses to start when `ENVIRONMENT=production` and `JWT_SECRET` is missing, shorter than 32 characters, or a known default/placeholder. Keep the Render-generated 256-bit value.
- The API caps request bodies at 1 MiB and returns the standard error envelope with HTTP 413 above that limit.
- API responses include `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy`; HTTPS responses also include HSTS. The static site has matching security headers in the Blueprint.
- Application logs are JSON and only include allowlisted operational fields such as request ID, method, path, status, and duration. They omit authorization headers, bodies, passwords, SMTP values, and exception messages.
- `GET /health` is deliberately lightweight and does not open a database connection. Render uses it as the health check. `/health/db` is authenticated and executes `SELECT 1`.
- Render Free suspends an idle web service. The first request after idle can take about 50 seconds; the frontend already displays the “Server is waking up” banner after a slow request. Open the app about a minute before an interview or demo.
- Keep demo accounts away from real company records. After verification, change the seeded demo password and disable or remove unused demo users before storing real operational data.

## 7. Verify the deployment

The script uses Python's standard library and `httpx` (already listed in `backend/requirements-dev.txt`). From the repo root, install the development requirements if needed, then run:

```powershell
python -m pip install -r backend/requirements-dev.txt
python scripts/verify_deployment.py --api-url https://payassured-api.onrender.com --web-url https://payassured-web.onrender.com
```

It prompts for the demo password without echoing it. Set `VERIFY_DEMO_PASSWORD` in the process environment instead if running non-interactively. The script prints PASS/FAIL for `/health`, demo login, authenticated `/health/db`, the `/dashboard/summary` response shape, CORS preflight from the frontend origin, and the frontend rewrite for `/assets/1`. It exits nonzero if any check fails.

For local verification, start the API and frontend against a seeded local PostgreSQL database, then run:

```powershell
python scripts/verify_deployment.py --api-url http://127.0.0.1:8000 --web-url http://127.0.0.1:5173
```

Use the same demo password that was supplied to `scripts.seed`.

## 8. Failure checklist

1. **API build or startup fails:** open `payassured-api` → **Logs**. Confirm Python is `3.11.11`, the build root is `backend`, dependencies installed, `ENVIRONMENT=production`, `JWT_SECRET` is generated and at least 32 characters, and the start command binds `$PORT` on `0.0.0.0`.
2. **`/health` passes but `/health/db` fails:** check that Supabase is active, `DATABASE_URL` is the Session pooler URL on port `5432`, the password is URL-encoded, and the project allows connections. For a transaction pooler URL on port `6543`, set `DB_DISABLE_PREPARED=true` and redeploy.
3. **Login fails:** confirm the schema and seed ran against the same Supabase project used by Render. Use `admin@example.test` and the password entered in `SEED_DEMO_PASSWORD` before seeding. Check API logs for the request ID; do not paste credentials into logs or chat.
4. **Dashboard fails after login:** confirm all schema tables exist and the seed completed. Check the API log line for status and request ID; `/health/db` isolates basic database connectivity.
5. **Browser reports CORS:** compare the browser's exact frontend origin with API `CORS_ORIGINS` (scheme and hostname, no slash), then save and deploy the API. `CORS_ORIGINS=*` is rejected by the app.
6. **Frontend calls localhost or the wrong API:** update `VITE_API_BASE_URL` on `payassured-web`, then choose **Save, rebuild, and deploy**. A runtime restart alone does not change a Vite build-time value.
7. **A deep link returns 404:** confirm the static site's rewrite is `/* → /index.html` and `staticPublishPath` is `dist`.
8. **Reminder run fails:** confirm the cron job has the API's current `DATABASE_URL` and SMTP variables, reminders are enabled with real recipients, and the mail provider accepts the configured host, port, TLS, sender, and authentication. The API's Free plan cannot send SMTP on ports 25/465/587; the cron runs on its paid plan.
9. **Supabase advisor says RLS is enabled without policies:** this is intentional for backend-only tables. Verify the Data API is disabled and the service connects as the database owner. Do not add a public policy to clear the notice.

## 9. Exact dashboard checklist

1. **Supabase:** use the existing healthy `Paysure` project. It already has the nine expected application tables, RLS enabled with no policies, and existing data; do not rerun schema or seed on it. The Supabase Data API is now disabled.
2. **Supabase → Connect:** use the **Session pooler** URI on port `5432`; keep it in the ignored local `.env` and enter it only in Render's API environment. Use port `6543` only with `DB_DISABLE_PREPARED=true`.
3. **Push repo:** commit `d218236` is on `main`, so Render can read the Blueprint files.
4. **Render → New → Blueprint:** connect `https://github.com/thanmaydr0/paysure`, choose branch `main`, set the Blueprint path to `render.api-site.yaml`, then review the `Paysure/production` project and its API and static-site services. Existing Render projects are left untouched.
5. **Blueprint environment values:** enter the Supabase Session pooler URI for `DATABASE_URL`; use the SMTP provider's host, username/password if used, and verified `SMTP_FROM`. Keep `PYTHON_VERSION=3.11.11`, `ENVIRONMENT=production`, `MAIL_BACKEND=smtp`, `SMTP_PORT=587`, `SMTP_USE_TLS=true`, `DB_DISABLE_PREPARED=false`, and `REMINDER_SCHEDULER=false`. Leave generated `JWT_SECRET` and `CRON_SECRET` in Render. Do not add credentials to YAML.
6. **Plans and deploy:** choose `Free` for `payassured-api` and no compute plan for `payassured-web`. The reminders cron is deferred; its `0.5c-512mb` plan has a $1/month minimum and requires active billing.
7. **After the first deploy, update CORS:** copy the actual `payassured-web` public URL. In API **Environment**, set `CORS_ORIGINS` and `FRONTEND_BASE_URL` to that exact origin. Save and deploy the API.
8. **After the first deploy, update Vite:** copy the actual `payassured-api` public URL. In static site **Environment**, set `VITE_API_BASE_URL` to that origin and choose **Save, rebuild, and deploy**.
9. **Run production verification:** execute `scripts/verify_deployment.py` with the two actual URLs and enter the seeded demo password at the masked prompt. All six checks should print `PASS`.
10. **When billing is authorized:** switch the Blueprint path to `render.yaml`, plan and review the addition of `payassured-reminders`, then approve that sync. Configure recipients and test a run.
11. **Keep the dashboard URLs handy:** API `/docs` and `/health`; site root; Render API, static site, and cron Logs/Runs; Supabase SQL Editor and Database Logs.
