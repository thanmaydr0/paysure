import re
from collections.abc import Callable, Generator
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from pydantic import BaseModel, Field
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from app.auth import hash_password
from app.auth_routes import login_rate_limiter
from app.auth_routes import router as auth_router
from app.bonus_routes import router as bonus_router
from app.core.config import settings
from app.db import get_session
from app.main import create_app
from app.models import Asset, Employee, Subscription, User
from app.routers import router

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_SQL = REPOSITORY_ROOT / "db" / "schema.sql"
APPLICATION_TABLES = (
    "asset_assignment_history",
    "assets",
    "app_settings",
    "budgets",
    "employees",
    "reminder_log",
    "subscription_renewal_history",
    "subscriptions",
    "users",
)


def postgres_dsn() -> str:
    configured_url = settings.test_database_url or settings.database_url
    url = make_url(configured_url)
    if url.get_backend_name() != "postgresql":
        raise RuntimeError(
            "Backend tests require TEST_DATABASE_URL or DATABASE_URL to use PostgreSQL"
        )
    return url.set(drivername="postgresql").render_as_string(hide_password=False)


@pytest.fixture(scope="session")
def postgres_schema() -> Generator[str, None, None]:
    schema_name = f"test_{uuid4().hex}"
    dsn = postgres_dsn()
    schema_source = SCHEMA_SQL.read_text(encoding="utf-8")
    isolated_sql = re.sub(r"\bpublic\.", f'"{schema_name}".', schema_source)

    with psycopg.connect(dsn) as connection:
        connection.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema_name)))
        connection.execute(isolated_sql, prepare=False)

    try:
        yield schema_name
    finally:
        with psycopg.connect(dsn) as connection:
            connection.execute(
                sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(schema_name))
            )


@pytest.fixture(scope="session")
def postgres_engine(postgres_schema: str) -> Generator[Any, None, None]:
    engine = create_engine(
        settings.test_database_url or settings.database_url,
        connect_args={"options": f"-c search_path={postgres_schema},extensions"},
        pool_pre_ping=True,
    )
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture(scope="session")
def postgres_connection(
    postgres_schema: str,
) -> Generator[psycopg.Connection[Any], None, None]:
    connection = psycopg.connect(postgres_dsn())
    try:
        yield connection
    finally:
        connection.close()


@pytest.fixture(scope="session")
def postgres_sessions(postgres_engine: Any) -> sessionmaker[Session]:
    return sessionmaker(bind=postgres_engine, autoflush=False, expire_on_commit=False)


def truncate_test_schema(connection: psycopg.Connection[Any], schema_name: str) -> None:
    table_list = sql.SQL(", ").join(
        sql.Identifier(schema_name, table_name) for table_name in APPLICATION_TABLES
    )
    connection.execute(sql.SQL("TRUNCATE TABLE {} RESTART IDENTITY CASCADE").format(table_list))
    connection.commit()


@pytest.fixture
def clean_test_schema(
    postgres_connection: psycopg.Connection[Any], postgres_schema: str
) -> Generator[None, None, None]:
    truncate_test_schema(postgres_connection, postgres_schema)
    yield


@pytest.fixture
def db_session(
    clean_test_schema: None, postgres_sessions: sessionmaker[Session]
) -> Generator[Session, None, None]:
    session = postgres_sessions()
    try:
        yield session
    finally:
        session.rollback()
        session.close()


@pytest.fixture
def client(
    clean_test_schema: None,
    postgres_sessions: sessionmaker[Session],
) -> Generator[TestClient, None, None]:
    login_rate_limiter.reset()
    with postgres_sessions.begin() as session:
        session.add(
            User(
                email="admin@example.com",
                password_hash=hash_password("test-secret"),
                role="admin",
            )
        )
        session.add(
            User(
                email="viewer@example.com",
                password_hash=hash_password("viewer-secret"),
                role="viewer",
            )
        )

    def override_session() -> Generator[Session, None, None]:
        session = postgres_sessions()
        try:
            yield session
        finally:
            session.close()

    test_app = create_app()
    test_app.include_router(auth_router, prefix="/api")
    test_app.include_router(bonus_router, prefix="/api")
    test_app.include_router(router, prefix="/api")

    class ValidationSmoke(BaseModel):
        purchase_price: Decimal = Field(gt=0)

    @test_app.post("/_validation-smoke")
    def validation_smoke(
        payload: ValidationSmoke,
    ) -> dict[str, Any]:
        return {"data": {"purchase_price": payload.purchase_price}}

    test_app.dependency_overrides[get_session] = override_session
    test_client = TestClient(test_app, raise_server_exceptions=False)
    try:
        yield test_client
    finally:
        test_app.dependency_overrides.clear()


@pytest.fixture
def admin_headers(client: TestClient) -> dict[str, str]:
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "test-secret"},
    )
    assert response.status_code == 200, response.text
    token = response.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def employee_factory(db_session: Session) -> Callable[..., Employee]:
    def make_employee(**overrides: Any) -> Employee:
        suffix = uuid4().hex[:10]
        values: dict[str, Any] = {
            "employee_id": f"EMP-{suffix}",
            "employee_name": "Test Employee",
            "email": f"{suffix}@example.test",
            "department": "Engineering",
            "employment_status": "Active",
        }
        values.update(overrides)
        employee = Employee(**values)
        db_session.add(employee)
        db_session.flush()
        return employee

    return make_employee


@pytest.fixture
def asset_factory(db_session: Session) -> Callable[..., Asset]:
    def make_asset(**overrides: Any) -> Asset:
        suffix = uuid4().hex[:10]
        values: dict[str, Any] = {
            "asset_code": f"AST-{suffix}",
            "asset_name": "Test Laptop",
            "asset_category": "Laptop",
            "brand": "Example",
            "model": "Model 1",
            "serial_number": f"SN-{suffix}",
            "purchase_date": date(2026, 1, 1),
            "purchase_price": "1000.00",
            "warranty_expiry_date": date(2027, 1, 1),
            "asset_status": "Available",
        }
        values.update(overrides)
        asset = Asset(**values)
        db_session.add(asset)
        db_session.flush()
        return asset

    return make_asset


@pytest.fixture
def subscription_factory(db_session: Session) -> Callable[..., Subscription]:
    def make_subscription(**overrides: Any) -> Subscription:
        suffix = uuid4().hex[:10]
        values: dict[str, Any] = {
            "subscription_name": f"Test Subscription {suffix}",
            "service_provider": "Example Provider",
            "subscription_category": "Productivity Software",
            "subscription_cost": "1000.00",
            "billing_cycle": "Monthly",
            "subscription_start_date": date(2026, 1, 1),
            "next_renewal_date": date(2027, 1, 1),
            "total_licenses": 10,
            "used_licenses": 4,
            "subscription_status": "Active",
            "auto_renewal": False,
        }
        values.update(overrides)
        subscription = Subscription(**values)
        db_session.add(subscription)
        db_session.flush()
        return subscription

    return make_subscription


@pytest.fixture
def user_factory(db_session: Session) -> Callable[..., User]:
    def make_user(**overrides: Any) -> User:
        suffix = uuid4().hex[:10]
        values: dict[str, Any] = {
            "email": f"{suffix}@example.test",
            "full_name": "Test User",
            "password_hash": hash_password("test-secret"),
            "role": "viewer",
            "is_active": True,
        }
        values.update(overrides)
        user = User(**values)
        db_session.add(user)
        db_session.flush()
        return user

    return make_user
