# Decisions

## Asset status transitions

PATCH cannot set `assigned_employee_id`; assignment only through `/assign` and `/unassign`. Setting status to Under Maintenance, Retired or Available while an employee is assigned automatically unassigns first (and logs history). Setting status to Assigned via PATCH is rejected with 409 ("Use the assign action").

Asset creation always sets status to Available and rejects `asset_status` and `assigned_employee_id` in the request. Serial numbers are required and non-empty. Purchase dates cannot be in the future in IST; warranty and purchase dates are checked together on create and again on PATCH against the stored counterpart. Asset assignment and non-empty serial number rules also have PostgreSQL CHECK constraints.

Asset list warranty state is computed in IST: dates before today are Expired, today through today + 30 days are Expiring soon, and later dates are Valid. Asset detail embeds the 20 newest assignment history events.

## Employee deactivation

An employee cannot be set Inactive while holding assigned assets (409 listing the assets).

## Employee ID storage and uniqueness

Employee IDs are trimmed and stored with the case supplied by the user. Uniqueness is case-insensitive, enforced both in the employee service and by a unique index on `lower(employee_id)`. Email addresses are trimmed and are also unique case-insensitively.

## Renewal date math

Renewal date math uses `dateutil.relativedelta` from the current renewal date; month-end clamping (31 Jan + 1 month = 28/29 Feb) is documented as a known behaviour in the README.

The renewal action advances exactly one billing cycle from the stored next-renewal date, even when that date is overdue; it does not jump forward from today. It locks the subscription row and writes the updated renewal date and history entry in one transaction. `Idempotency-Key` values are nullable and unique in renewal history, and a replay for the same subscription returns its original history entry. Each renewal records the subscription cost and billing cycle at that time; later cost edits do not rewrite history.

Subscription detail includes the latest 20 renewal history rows. The separate history endpoint remains available to the UI.

## Renewal and warranty windows

"Within 30 days" means today <= date <= today + 30 days inclusive, in IST. Active subscriptions with `next_renewal_date < today` are shown separately as "Overdue".

## Utilization highlight

Utilization highlight threshold is strictly below 50%.

## Excluded subscription states

Cancelled and expired subscriptions are excluded from every recurring-cost figure, unused-license figure and renewal list.

List and detail responses still show monthly and annual equivalent costs for cancelled and expired subscriptions, with `excluded_from_totals=true`. Their estimated unused-license monthly cost is `0.00`. Active dashboard expense totals and license cost estimates are aggregated in SQL at full precision and rounded half-up once for the final amount. Per-subscription estimated unused-license cost is rounded half-up to two places.

## Dashboard aggregates

Dashboard values are queried from PostgreSQL on each request. Summary counts and costs use conditional aggregates; expense charts group in SQL, and the renewal/warranty endpoints select only fields needed for their rows. Chart cost groups are rounded half-up to two places and reconciled to the corresponding rounded summary total. Asset category and status charts include zero-count enum values for a stable shape.

`total_asset_purchase_value` includes retired assets because it represents the purchase value of all IT assets. `purchase_value_excluding_retired` is also returned for consumers that need the active inventory basis. Subscription totals, utilization, and renewal lists include Active subscriptions only; warranty windows exclude Retired assets. Dashboard budget fields describe a row configured for the current IST month and are null when no such row exists, even though the standalone budget endpoint can use its configured fallback.

## Database enum and integrity strategy

PostgreSQL CHECK constraints encode the finite status/category values and cross-field rules, so the schema remains explicit and portable across PostgreSQL installations. Asset status and nullable assignment are constrained together, employee deletion uses RESTRICT, and employee email uniqueness uses a unique index on `lower(email)`. `pg_trgm` search operator classes live in the Supabase `extensions` schema.

## Supabase access path

Application tables have row-level security enabled and no Data API policies. The React app calls the authenticated FastAPI service, which accesses PostgreSQL with the server-side connection string. Anonymous browser clients never connect directly to PostgreSQL.

## Demo seed behavior

`db/seed.sql` intentionally truncates and replaces demo employees, assets, subscriptions, and dependent history/log rows. Its dates are calculated from the current IST date. Demo users are created separately by `python -m scripts.seed` with Argon2 password hashes, and user rows are not truncated by the data seed.

## Monthly technology budgets

Budget rows are unique by month and must use the month's first day. Dashboard and admin budget operations target the current IST month; the `default_monthly_budget` setting and environment value provide a fallback.

## Frontend authentication token contract

The frontend keeps the access token in memory and `sessionStorage`. It restores the token after a page refresh, and the browser clears `sessionStorage` when the tab is closed. API requests send `Authorization: Bearer <access_token>`; passwords are never stored in browser storage.

This keeps authentication state simple for the separate frontend and API services. An `httpOnly` cookie would protect the token from JavaScript reads, but the deployed frontend and API use separate `onrender.com` origins. Cross-site cookies would need `SameSite=None; Secure` and would add a CSRF surface that requires explicit CSRF defenses. The bearer-token contract avoids cross-site cookie credentials and relies on careful handling of the token in the frontend.

## API authorization defaults

Every feature router is created with `authenticated_router()` so routes require a valid bearer token by default. Read endpoints use `get_current_user`; manager writes add `require_roles("admin", "manager")`; admin-only operations add `require_roles("admin")`. Only liveness `/health` and credential submission `/auth/login` are public. The database health endpoint and account-management endpoints require authentication.
