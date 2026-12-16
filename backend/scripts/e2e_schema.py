import argparse
import re
from pathlib import Path

import psycopg
from psycopg import sql
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from scripts.seed import upsert_demo_users

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATTERN = re.compile(r"[a-z][a-z0-9_]{0,62}\Z")


def dsn() -> str:
    return (
        make_url(settings.database_url)
        .set(drivername="postgresql")
        .render_as_string(hide_password=False)
    )


def create_schema(schema_name: str) -> None:
    with psycopg.connect(dsn()) as connection:
        connection.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema_name)))
    schema_sql = (REPOSITORY_ROOT / "db" / "schema.sql").read_text(encoding="utf-8")
    seed_sql = (REPOSITORY_ROOT / "db" / "seed.sql").read_text(encoding="utf-8")
    schema_sql = re.sub(r"\bpublic\.", f'"{schema_name}".', schema_sql)
    seed_sql = re.sub(r"\bpublic\.", f'"{schema_name}".', seed_sql)
    with psycopg.connect(dsn()) as connection:
        connection.execute(schema_sql, prepare=False)
        connection.execute(seed_sql, prepare=False)

    engine = create_engine(
        settings.database_url,
        connect_args={"options": f"-c search_path={schema_name},extensions"},
    )
    try:
        with Session(engine) as session:
            with session.begin():
                upsert_demo_users(session, settings.seed_demo_password)
    finally:
        engine.dispose()


def drop_schema(schema_name: str) -> None:
    with psycopg.connect(dsn()) as connection:
        connection.execute(
            sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(schema_name))
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Create or remove an isolated E2E schema.")
    parser.add_argument("action", choices=("create", "drop"))
    parser.add_argument("--schema", required=True)
    args = parser.parse_args()
    if SCHEMA_PATTERN.fullmatch(args.schema) is None:
        parser.error("schema name must be a lowercase PostgreSQL identifier")
    if args.action == "create":
        create_schema(args.schema)
        print(f"Seeded E2E schema {args.schema} with demo records and users.")
    else:
        drop_schema(args.schema)
        print(f"Removed E2E schema {args.schema}.")


if __name__ == "__main__":
    main()
