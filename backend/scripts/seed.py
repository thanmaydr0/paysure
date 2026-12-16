import argparse
import time

import psycopg
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.core.config import settings
from app.core.enums import UserRole
from app.db import SessionLocal
from app.models import User
from scripts.apply_schema import apply_schema
from scripts.database import REPOSITORY_ROOT, psycopg_dsn, run_sql_file

DEMO_USERS = (
    ("admin@example.test", "Demo Administrator", "admin"),
    ("manager@example.test", "Demo Manager", "manager"),
    ("viewer@example.test", "Demo Viewer", "viewer"),
)


def upsert_demo_users(session: Session, password: str) -> None:
    for email, full_name, role in DEMO_USERS:
        password_hash = hash_password(password)
        user = session.scalar(select(User).where(User.email == email))
        if user is None:
            session.add(
                User(
                    email=email,
                    full_name=full_name,
                    password_hash=password_hash,
                    role=UserRole(role),
                    is_active=True,
                )
            )
        else:
            user.full_name = full_name
            user.password_hash = password_hash
            user.role = UserRole(role)
            user.is_active = True


def seed(include_schema: bool = False) -> None:
    if include_schema:
        apply_schema()
    run_sql_file(REPOSITORY_ROOT / "db" / "seed.sql")
    with SessionLocal.begin() as session:
        upsert_demo_users(session, settings.seed_demo_password)
    print("Seed complete: 8 employees, 14 assets, 10 subscriptions; 3 demo users upserted.")


def _database_seed_state() -> tuple[bool, bool]:
    dsn = psycopg_dsn()
    last_error: psycopg.OperationalError | None = None
    for attempt in range(5):
        try:
            with psycopg.connect(dsn, connect_timeout=10, autocommit=True) as connection:
                users_table = connection.execute("SELECT to_regclass('public.users')").fetchone()
                if users_table is None or users_table[0] is None:
                    return (False, False)
                has_users_row = connection.execute(
                    "SELECT EXISTS (SELECT 1 FROM public.users)"
                ).fetchone()
                has_users = bool(has_users_row and has_users_row[0])
                return (True, has_users)
        except psycopg.OperationalError as exc:
            last_error = exc
            if attempt < 4:
                time.sleep(1)
    assert last_error is not None
    raise last_error


def seed_if_empty() -> bool:
    schema_exists, has_users = _database_seed_state()
    if has_users:
        print("Seed skipped: users table already populated.")
        return False
    seed(include_schema=not schema_exists)
    return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Reset and load fictional PayAssured demo data.")
    parser.add_argument(
        "--apply-schema",
        action="store_true",
        help="Apply db/schema.sql before loading demo records.",
    )
    parser.add_argument(
        "--if-empty",
        action="store_true",
        help="Seed only when public.users is missing or empty.",
    )
    args = parser.parse_args()
    if args.if_empty:
        seed_if_empty()
    else:
        seed(include_schema=args.apply_schema)


if __name__ == "__main__":
    main()
