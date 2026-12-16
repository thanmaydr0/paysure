# Quality checks

From the repository root, run the complete Windows friendly verification suite:

```powershell
npm run verify
```

The runner installs the pinned Python and frontend dependencies, checks Ruff and mypy, runs the PostgreSQL-backed pytest suite with coverage enforcement, checks generated OpenAPI types, runs ESLint and TypeScript, runs Vitest with coverage thresholds, starts a seeded isolated schema for the Playwright suite, builds the frontend, and scans the repository for secrets. It also prints the Python coverage percentages and fails below 85% overall, 90% for `app/core`, or 90% for `app/services`.

Requirements are Python 3.11, Node 22 or newer, npm, and PostgreSQL. The default database address is `127.0.0.1:55432`. The runner starts and stops the repository's `.pgdata` cluster when it is stopped. If the PostgreSQL cluster has not been initialized, initialize it once with the PostgreSQL tools installed on the machine, then rerun the command. For an already running local server on a different port, set `TEST_DATABASE_URL` in the PowerShell session, for example:

```powershell
$env:TEST_DATABASE_URL = 'postgresql+psycopg://postgres@127.0.0.1:5432/paysure_test'
npm run verify
```

The runner refuses non-local database hosts. Playwright screenshots and reports are written under `frontend/test-results`; backend and frontend coverage reports are written under `coverage` and `frontend/coverage`.

Refresh the committed API contract after changing backend routes or schemas:

```powershell
npm --prefix frontend run api:types
npm --prefix frontend run api:types:check
```

Install and run the configured pre-commit checks with:

```powershell
python -m pip install pre-commit
pre-commit install
pre-commit run --all-files
```

The secret scan excludes `.env` so it never reads local credentials, and fails if Git tracks `.env`. The baseline is expected to contain zero findings. Git history is also checked for common credential and private-key patterns.
