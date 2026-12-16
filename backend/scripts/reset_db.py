import argparse

from app.core.config import settings
from scripts.apply_schema import apply_schema
from scripts.database import run_sql
from scripts.seed import seed

DROP_ASSIGNMENT_OBJECTS = """
BEGIN;
DROP TABLE IF EXISTS
    public.reminder_log,
    public.app_settings,
    public.budgets,
    public.subscription_renewal_history,
    public.asset_assignment_history,
    public.users,
    public.subscriptions,
    public.assets,
    public.employees
CASCADE;
DROP FUNCTION IF EXISTS public.set_updated_at() CASCADE;
COMMIT;
"""


def reset_database(force: bool = False, include_seed: bool = False) -> None:
    if settings.environment.lower() == "production" and not force:
        raise SystemExit("Refusing to reset a production database without --force.")
    run_sql(DROP_ASSIGNMENT_OBJECTS)
    apply_schema()
    if include_seed:
        seed()
    print("Assignment tables recreated.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Drop and recreate assignment database objects.")
    parser.add_argument(
        "--force", action="store_true", help="Allow reset when ENVIRONMENT=production."
    )
    parser.add_argument("--seed", action="store_true", help="Load fictional demo data after reset.")
    args = parser.parse_args()
    reset_database(force=args.force, include_seed=args.seed)


if __name__ == "__main__":
    main()
