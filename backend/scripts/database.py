from pathlib import Path

import psycopg
from sqlalchemy.engine import make_url

from app.core.config import settings

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]


def psycopg_dsn() -> str:
    url = make_url(settings.database_url)
    if url.get_backend_name() != "postgresql":
        raise RuntimeError("Database scripts require a PostgreSQL DATABASE_URL")
    return url.set(drivername="postgresql").render_as_string(hide_password=False)


def run_sql(sql: str) -> None:
    with psycopg.connect(psycopg_dsn(), connect_timeout=15, autocommit=True) as connection:
        connection.execute(sql, prepare=False)


def run_sql_file(path: Path) -> None:
    run_sql(path.read_text(encoding="utf-8"))
