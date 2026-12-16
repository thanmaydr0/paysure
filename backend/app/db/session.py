from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


database_url = make_url(settings.database_url)
engine_options: dict[str, object] = {"pool_pre_ping": True}
if database_url.get_backend_name() == "postgresql":
    engine_options.update(
        pool_size=5,
        max_overflow=2,
        pool_timeout=30,
        pool_recycle=1800,
    )
    if settings.db_disable_prepared:
        engine_options["connect_args"] = {"prepare_threshold": None}
elif database_url.get_backend_name() == "sqlite" and database_url.database in {
    None,
    "",
    ":memory:",
}:
    engine_options["connect_args"] = {"check_same_thread": False}

engine = create_engine(settings.database_url, **engine_options)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


get_session = get_db
