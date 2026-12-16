RULES
1. Correctness over speed. Never claim something works unless you ran it and saw it work. Paste real command output when reporting.
2. Stack is fixed: Python 3.11 + FastAPI + SQLAlchemy 2.0 + psycopg 3 + Pydantic v2; PostgreSQL (Supabase); React 18 + Vite + TypeScript + React Router + TanStack Query + react-hook-form + zod + Recharts + Tailwind CSS; pytest; Vitest; Playwright.
3. Money: NUMERIC(12,2) in DB, Decimal in Python, never float. Totals are summed at full precision and rounded half-up to 2 places once, at the end. API returns money as strings with exactly 2 decimals (e.g. "22000.00"). The UI formats with en-IN grouping (₹2,64,000.00 style; hide ".00" only in compact KPI contexts).
4. Dates: all "today" logic goes through app/core/time.py: today_ist() and now_ist() using zoneinfo Asia/Kolkata. Never call date.today() or datetime.now() anywhere else. Tests may override via env APP_FAKE_TODAY=YYYY-MM-DD. Date columns are DATE, timestamps are TIMESTAMPTZ.
5. API conventions:
   - Success: {"data": <object|array>, "meta": {...optional pagination: page, page_size, total, total_pages}}
   - Error: {"error": {"code": "<machine_code>", "message": "<human sentence>", "details": [{"field": "...", "message": "..."}]}}
   - Status codes: 200, 201, 204 (none used unless needed), 400 malformed, 401, 403, 404, 409 (state/uniqueness conflicts), 422 (validation). Invalid or non-existent IDs return 404 with a clear message; non-integer IDs return 422 in the same error envelope.
   - List endpoints support: page, page_size (max 100), q, sort, order (asc|desc), plus specific filters.
6. Backend layering: routers (HTTP only) -> services (business rules, transactions) -> repositories/queries -> models. No business logic in routers. No raw SQL strings built with f-strings; use bound parameters.
7. All writes that touch several rows (assign, unassign, renew, status change) run in a single transaction, and lock the target row with SELECT ... FOR UPDATE to prevent double-assignment races.
8. No secrets in the repo. All config via environment variables, documented in .env.example. .env is gitignored.
9. Code quality: type hints everywhere in Python, strict TypeScript (no any), small modules, no dead code, no commented-out code, no TODOs left behind, meaningful names, docstrings only where they add information.
10. UI quality bar (non-negotiable): the interface must look like it was designed by a human product designer, not generated. See docs/DESIGN.md (created in Prompt 8) for the system. Never use: purple/blue-violet gradients, glassmorphism, emoji as icons or decoration, oversized rounded cards with soft drop shadows everywhere, centered hero text, generic "Welcome back!" copy, lorem ipsum, stock illustrations, or default unstyled component-library looks.
11. After every task: run the full relevant test suite, the linters (ruff, mypy for backend; eslint, tsc --noEmit for frontend) and fix everything before finishing. Leave zero warnings.
12. Keep docs/PROGRESS.md updated: what is done, what is verified, what is left.
13. Commit nothing yourself unless asked. Never delete user files outside the repo.
