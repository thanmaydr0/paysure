import json
import logging
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.core.config import Settings, validate_production_settings
from app.core.enums import UserRole
from app.core.observability import SafeJsonFormatter, configure_safe_json_logging
from app.core.security import MAX_REQUEST_BODY_BYTES
from app.db import get_session
from app.main import OPENAPI_TAGS
from app.main import app as production_app
from app.models import User


def test_health_and_database_health(client: TestClient, admin_headers: dict[str, str]) -> None:
    health_response = client.get("/health", headers={"X-Request-ID": "health-smoke-1"})
    assert health_response.status_code == 200
    assert health_response.json() == {"data": {"status": "ok"}}
    assert health_response.headers["X-Request-ID"] == "health-smoke-1"
    assert health_response.headers["X-Content-Type-Options"] == "nosniff"
    assert health_response.headers["X-Frame-Options"] == "DENY"
    assert health_response.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"

    https_response = client.get("https://testserver/health")
    assert https_response.headers["Strict-Transport-Security"].startswith("max-age=")

    database_response = client.get("/health/db", headers=admin_headers)
    assert database_response.status_code == 200
    assert database_response.json() == {"data": {"status": "ok"}}


def test_request_body_limit_uses_error_envelope(client: TestClient) -> None:
    response = client.post(
        "/auth/login",
        content=b"x" * (MAX_REQUEST_BODY_BYTES + 1),
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 413
    assert response.json() == {
        "error": {
            "code": "request_too_large",
            "message": "Request body exceeds the 1 MiB limit",
            "details": [],
        }
    }


def test_production_settings_reject_missing_strength_secrets() -> None:
    settings = Settings(
        database_url="postgresql://localhost/paysure",
        environment="production",
        jwt_secret="short-secret",
    )

    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        validate_production_settings(settings)

    settings.jwt_secret = "production-secret-" + "x" * 40
    validate_production_settings(settings)


def test_safe_json_logs_keep_operational_fields_and_drop_secret_fields() -> None:
    record = logging.LogRecord("app.request", logging.INFO, "", 0, "request_complete", (), None)
    record.request_id = "request-123"
    record.http_method = "GET"
    record.path = "/health"
    record.status_code = 200
    record.authorization = "Bearer fake-secret"
    record.password = "fake-password"

    output = SafeJsonFormatter().format(record)
    payload = json.loads(output)

    assert payload["event"] == "request_complete"
    assert payload["request_id"] == "request-123"
    assert payload["status_code"] == 200
    assert "fake-secret" not in output
    assert "fake-password" not in output

    record.msg = "unsafe dynamic event %s"
    record.args = ("fake-secret",)
    record.exc_info = (RuntimeError, RuntimeError("fake-password"), None)
    output = SafeJsonFormatter().format(record)
    payload = json.loads(output)

    assert payload["event"] == "application_event"
    assert payload["exception_type"] == "RuntimeError"
    assert "fake-secret" not in output
    assert "fake-password" not in output


def test_safe_json_logging_configuration_is_idempotent() -> None:
    logger = logging.getLogger("app")
    original_handlers = logger.handlers[:]
    original_level = logger.level
    original_propagate = logger.propagate
    try:
        logger.handlers = []
        configure_safe_json_logging()
        configure_safe_json_logging()

        assert len(logger.handlers) == 1
        assert isinstance(logger.handlers[0].formatter, SafeJsonFormatter)
    finally:
        for handler in logger.handlers:
            if handler not in original_handlers:
                handler.close()
        logger.handlers = original_handlers
        logger.setLevel(original_level)
        logger.propagate = original_propagate


def test_unmatched_route_uses_error_envelope(client: TestClient) -> None:
    response = client.get("/route-that-does-not-exist")

    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "not_found",
            "message": "The requested route was not found",
            "details": [],
        }
    }


def test_validation_errors_are_friendly_and_enveloped(client: TestClient) -> None:
    response = client.post("/_validation-smoke", json={"purchase_price": 0})

    assert response.status_code == 422
    assert response.json() == {
        "error": {
            "code": "validation_error",
            "message": "Request validation failed",
            "details": [
                {
                    "field": "purchase_price",
                    "message": "Purchase price must be greater than zero",
                }
            ],
        }
    }


def test_database_failure_returns_a_safe_503_envelope(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    class UnavailableSession:
        def get(self, _model: type[User], _user_id: int) -> User:
            return User(
                id=1,
                email="admin@example.com",
                full_name="Admin",
                password_hash="unused",
                role=UserRole.ADMIN,
                is_active=True,
            )

        def commit(self) -> None:
            return None

        def execute(self, _statement: object) -> None:
            raise OperationalError("SELECT 1", {}, RuntimeError("sensitive connection text"))

    def unavailable_session() -> Generator[UnavailableSession, None, None]:
        yield UnavailableSession()

    client.app.dependency_overrides[get_session] = unavailable_session
    response = client.get("/health/db", headers=admin_headers)

    assert response.status_code == 503
    assert response.json() == {
        "error": {
            "code": "database_unavailable",
            "message": "The database is currently unavailable",
            "details": [],
        }
    }
    assert "sensitive connection text" not in response.text


def test_production_app_exposes_employees_and_has_all_openapi_tags() -> None:
    schema = production_app.openapi()

    assert production_app.title == "Smart IT Asset & Subscription Management API"
    expected_core_paths = {
        "/health",
        "/health/db",
        "/auth/login",
        "/auth/me",
        "/auth/change-password",
        "/users",
        "/users/{user_id}",
        "/employees",
        "/employees/departments",
        "/employees/{employee_id}",
        "/employees/{employee_id}/assets",
        "/assets",
        "/subscriptions",
        "/dashboard/summary",
        "/dashboard/expenses",
        "/dashboard/upcoming-renewals",
        "/dashboard/warranty-expiries",
    }
    assert expected_core_paths.issubset(set(schema["paths"]))
    assert [item["name"] for item in schema["tags"]] == [item["name"] for item in OPENAPI_TAGS]
    assert schema["components"]["securitySchemes"]["HTTPBearer"] == {
        "type": "http",
        "scheme": "bearer",
    }
    assert "security" not in schema["paths"]["/auth/login"]["post"]
    assert schema["paths"]["/auth/me"]["get"]["security"] == [{"HTTPBearer": []}]
