import logging
import re
import time
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from typing import Annotated, Any
from uuid import uuid4

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ConfigDict
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException

from app.auth import get_current_user
from app.auth_routes import router as auth_router
from app.bonus_routes import router as bonus_router
from app.core.config import settings, validate_production_settings
from app.core.errors import AppError
from app.core.observability import configure_safe_json_logging
from app.core.schema import ERROR_RESPONSES, SchemaBase, SingleResponse, error_response_spec
from app.core.security import RequestSizeLimitMiddleware, SecurityHeadersMiddleware
from app.core.time import IST
from app.db import get_db
from app.routers import router as api_router
from app.services.reminders import run_scheduled_job

logger = logging.getLogger("app.request")
error_logger = logging.getLogger("app.errors")
DatabaseSession = Annotated[Session, Depends(get_db)]
REQUEST_ID_PATTERN = re.compile(r"[A-Za-z0-9._-]{1,128}\Z")

OPENAPI_TAGS = [
    {
        "name": "Auth",
        "description": "Authentication, bearer JWT issuance, password rotation, and admin-only user management.",
    },
    {
        "name": "Employees",
        "description": "Employee directory, department lookup, and assigned asset summaries.",
    },
    {
        "name": "Assets",
        "description": "Company IT hardware inventory, assignment/unassignment transactions, QR/PDF labels, and audit history.",
    },
    {
        "name": "Subscriptions",
        "description": "Software and cloud subscriptions, seat utilization metrics, calendar-cycle renewals, and renewal logs.",
    },
    {
        "name": "Dashboard",
        "description": "Executive KPIs, SQL-aggregated spend series, renewal/warranty windows, and deterministic cost recommendations.",
    },
    {
        "name": "Budgets",
        "description": "Monthly and default INR technology budgets plus run-rate variance comparisons.",
    },
    {
        "name": "Reminders",
        "description": "Renewal reminder configuration, manual/test triggers, cron execution, and delivery logs.",
    },
    {
        "name": "Exports",
        "description": "Streaming UTF-8 CSV downloads with RFC 4180 quoting and spreadsheet formula-injection protection.",
    },
    {
        "name": "Health",
        "description": "Service liveness and PostgreSQL database connectivity checks.",
    },
]

API_DESCRIPTION = """
Internal technology management ledger for tracking company IT assets, employee allocations, software subscriptions, upcoming renewals, and monthly budgets.

### Conventions
- **Authentication**: Obtain a bearer JWT from `POST /auth/login` and pass `Authorization: Bearer <token>`. Only `/health`, `/auth/login`, `/docs`, `/redoc`, and `/openapi.json` are public.
- **Roles**: `viewer` (read-only + CSV/label exports), `manager` (create/edit employees, assets, subscriptions, assign/unassign, renew), and `admin` (all operations plus user administration, budgets, and reminder jobs).
- **Envelopes**: Successful JSON payloads wrap objects in `{"data": ...}` with optional pagination `"meta"`. Errors return `{"error": {"code": "...", "message": "...", "details": [...]}}`.
- **Money & Dates**: Monetary values are stored as `NUMERIC(12,2)` in INR and returned as two-decimal strings (`"22000.00"`). All current-date calculations use **Asia/Kolkata (IST)**.
""".strip()

CONSTRAINT_MESSAGES: dict[str, tuple[str, str, int, str]] = {
    "employees_employment_status_check": (
        "invalid_employee_status",
        "Employment status must be Active or Inactive",
        422,
        "employment_status",
    ),
    "uq_employees_employee_id_lower": (
        "uniqueness_conflict",
        "An employee with this employee ID already exists",
        409,
        "employee_id",
    ),
    "employees_employee_id_key": (
        "uniqueness_conflict",
        "An employee with this employee ID already exists",
        409,
        "employee_id",
    ),
    "uq_employees_email_lower": (
        "uniqueness_conflict",
        "An employee with this email already exists",
        409,
        "email",
    ),
    "users_email_key": (
        "uniqueness_conflict",
        "A user with this email address already exists",
        409,
        "email",
    ),
    "assets_asset_code_key": (
        "uniqueness_conflict",
        "An asset with this asset code already exists",
        409,
        "asset_code",
    ),
    "budgets_month_key": (
        "uniqueness_conflict",
        "A budget for this month already exists",
        409,
        "month",
    ),
    "uq_reminder_log_delivery": (
        "uniqueness_conflict",
        "This reminder has already been recorded",
        409,
        "subscription_id",
    ),
    "uq_subscription_renewal_history_idempotency_key": (
        "idempotency_key_conflict",
        "This idempotency key has already been used",
        409,
        "idempotency_key",
    ),
    "assets_purchase_price_check": (
        "invalid_purchase_price",
        "Purchase price must be greater than zero",
        422,
        "purchase_price",
    ),
    "ck_assets_serial_number_nonempty": (
        "invalid_serial_number",
        "Serial number cannot be empty",
        422,
        "serial_number",
    ),
    "assets_asset_category_check": (
        "invalid_asset_category",
        "Choose a supported asset category",
        422,
        "asset_category",
    ),
    "assets_asset_status_check": (
        "invalid_asset_status",
        "Choose a supported asset status",
        422,
        "asset_status",
    ),
    "ck_assets_warranty_after_purchase": (
        "invalid_warranty_date",
        "Warranty expiry date cannot be earlier than the purchase date",
        422,
        "warranty_expiry_date",
    ),
    "ck_assets_assignment_status": (
        "invalid_asset_assignment",
        "Assigned assets must have an employee; other assets cannot have one",
        422,
        "assigned_employee_id",
    ),
    "subscriptions_subscription_cost_check": (
        "invalid_subscription_cost",
        "Subscription cost must be greater than zero",
        422,
        "subscription_cost",
    ),
    "subscriptions_subscription_category_check": (
        "invalid_subscription_category",
        "Choose a supported subscription category",
        422,
        "subscription_category",
    ),
    "subscriptions_billing_cycle_check": (
        "invalid_billing_cycle",
        "Billing cycle must be Monthly, Quarterly, Half-Yearly or Yearly",
        422,
        "billing_cycle",
    ),
    "subscriptions_total_licenses_check": (
        "invalid_total_licenses",
        "Total licenses must be greater than zero",
        422,
        "total_licenses",
    ),
    "subscriptions_used_licenses_check": (
        "invalid_used_licenses",
        "Used licenses cannot be negative",
        422,
        "used_licenses",
    ),
    "subscriptions_subscription_status_check": (
        "invalid_subscription_status",
        "Choose a supported subscription status",
        422,
        "subscription_status",
    ),
    "ck_subscriptions_licenses_used_lte_total": (
        "invalid_used_licenses",
        "Used licenses cannot exceed purchased licenses",
        422,
        "used_licenses",
    ),
    "ck_subscriptions_renewal_after_start": (
        "invalid_renewal_date",
        "Next renewal date cannot be earlier than the subscription start date",
        422,
        "next_renewal_date",
    ),
    "budgets_amount_check": (
        "invalid_budget",
        "Budget amount cannot be negative",
        422,
        "amount",
    ),
    "budgets_month_check": (
        "invalid_budget_month",
        "Budget month must be the first day of the month",
        422,
        "month",
    ),
    "users_role_check": (
        "invalid_user_role",
        "Role must be admin, manager or viewer",
        422,
        "role",
    ),
    "asset_assignment_history_action_check": (
        "invalid_assignment_action",
        "Assignment action must be assigned or unassigned",
        422,
        "action",
    ),
    "subscription_renewal_history_billing_cycle_check": (
        "invalid_billing_cycle",
        "Billing cycle must be Monthly, Quarterly, Half-Yearly or Yearly",
        422,
        "billing_cycle",
    ),
    "subscription_renewal_history_cost_at_renewal_check": (
        "invalid_subscription_cost",
        "Renewal cost must be greater than zero",
        422,
        "cost_at_renewal",
    ),
    "reminder_log_days_before_check": (
        "invalid_reminder_days",
        "Reminder lead days must be greater than zero",
        422,
        "days_before",
    ),
    "reminder_log_status_check": (
        "invalid_reminder_status",
        "Reminder status must be sent, failed or skipped",
        422,
        "status",
    ),
    "assets_assigned_employee_id_fkey": (
        "employee_in_use",
        "The assigned employee does not exist, or cannot be deleted while assets remain assigned",
        409,
        "assigned_employee_id",
    ),
    "asset_assignment_history_asset_id_fkey": (
        "invalid_asset_reference",
        "The referenced asset does not exist",
        422,
        "asset_id",
    ),
    "asset_assignment_history_employee_id_fkey": (
        "invalid_employee_reference",
        "The referenced employee does not exist",
        422,
        "employee_id",
    ),
    "asset_assignment_history_performed_by_user_id_fkey": (
        "invalid_user_reference",
        "The referenced user does not exist",
        422,
        "performed_by_user_id",
    ),
    "subscription_renewal_history_subscription_id_fkey": (
        "invalid_subscription_reference",
        "The referenced subscription does not exist",
        422,
        "subscription_id",
    ),
    "subscription_renewal_history_performed_by_user_id_fkey": (
        "invalid_user_reference",
        "The referenced user does not exist",
        422,
        "performed_by_user_id",
    ),
    "reminder_log_subscription_id_fkey": (
        "invalid_subscription_reference",
        "The referenced subscription does not exist",
        422,
        "subscription_id",
    ),
}

FIELD_LABELS = {
    "purchase_price": "Purchase price",
    "subscription_cost": "Subscription cost",
    "total_licenses": "Total licenses",
    "used_licenses": "Used licenses",
    "next_renewal_date": "Next renewal date",
    "idempotency_key": "Idempotency key",
    "purchase_date": "Purchase date",
    "warranty_expiry_date": "Warranty expiry date",
    "asset_code": "Asset code",
    "employee_id": "Employee ID",
    "email": "Email",
    "page": "Page",
    "page_size": "Page size",
}


class HealthStatus(SchemaBase):
    model_config = ConfigDict(from_attributes=True, json_schema_extra={"example": {"status": "ok"}})

    status: str


def _error_response(
    request: Request,
    *,
    code: str,
    message: str,
    details: list[dict[str, str]] | None = None,
    status_code: int,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    response_headers = dict(headers or {})
    response_headers["X-Request-ID"] = getattr(request.state, "request_id", str(uuid4()))
    return JSONResponse(
        status_code=status_code,
        content={
            "error": {
                "code": code,
                "message": message,
                "details": details or [],
            }
        },
        headers=response_headers,
    )


def _validation_message(error: dict[str, Any], field: str) -> str:
    label = FIELD_LABELS.get(field, field.replace("_", " ").capitalize() or "Value")
    error_type = str(error.get("type", ""))
    context = error.get("ctx") or {}
    if error_type == "missing":
        return f"{label} is required"
    if error_type == "greater_than":
        threshold = context.get("gt")
        if threshold == 0:
            return f"{label} must be greater than zero"
        return f"{label} must be greater than {threshold}"
    if error_type == "greater_than_equal":
        threshold = context.get("ge")
        return f"{label} must be at least {threshold}"
    if error_type == "less_than_equal":
        threshold = context.get("le")
        return f"{label} cannot exceed {threshold}"
    if error_type in {"int_parsing", "int_type"}:
        return f"{label} must be a whole number"
    if error_type in {"decimal_parsing", "float_parsing", "number_parsing"}:
        return f"{label} must be a valid number"
    if error_type in {"date_from_datetime_parsing", "date_parsing"}:
        return f"{label} must be a valid date"
    if error_type == "string_too_short":
        return f"{label} is too short"
    if error_type == "string_too_long":
        return f"{label} is too long"
    if error_type == "extra_forbidden":
        return f"{label} is not allowed"
    if error_type == "enum":
        return f"{label} has an unsupported value"
    return f"{label} is invalid"


def create_app() -> FastAPI:
    validate_production_settings()
    if settings.environment.strip().lower() == "production":
        configure_safe_json_logging()
    if "*" in settings.cors_origins:
        raise ValueError("CORS_ORIGINS must contain explicit origins, not '*'")

    @asynccontextmanager
    async def lifespan(_application: FastAPI) -> AsyncIterator[None]:
        scheduler: BackgroundScheduler | None = None
        if settings.reminder_scheduler:
            scheduler = BackgroundScheduler(timezone=IST)
            scheduler.add_job(
                run_scheduled_job,
                CronTrigger(hour=9, minute=0, timezone=IST),
                id="daily-renewal-reminders",
                replace_existing=True,
                max_instances=1,
                coalesce=True,
            )
            scheduler.start()
        try:
            yield
        finally:
            if scheduler is not None:
                scheduler.shutdown(wait=False)

    production_url = (settings.production_api_url or "https://paysure-api.example.com").rstrip("/")
    servers = [
        {
            "url": settings.app_base_url.rstrip("/"),
            "description": "Local development / Docker Compose",
        },
        {
            "url": production_url,
            "description": "Production deployment (configured via PRODUCTION_API_URL)",
        },
    ]

    application = FastAPI(
        title="Smart IT Asset & Subscription Management API",
        version="1.0.0",
        summary="Internal technology asset, subscription, renewal, and budget ledger API.",
        description=API_DESCRIPTION,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        servers=servers,
        contact={
            "name": "PayAssured Technology Desk Engineering",
            "url": "https://github.com/thanmaydr0/paysure",
            "email": "technology-ops@example.com",
        },
        license_info={
            "name": "MIT",
            "url": "https://opensource.org/licenses/MIT",
        },
        openapi_tags=OPENAPI_TAGS,
        lifespan=lifespan,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition"],
    )
    application.add_middleware(RequestSizeLimitMiddleware)
    application.add_middleware(SecurityHeadersMiddleware)

    @application.middleware("http")
    async def request_context(request: Request, call_next: Any) -> Any:
        provided = request.headers.get("X-Request-ID", "")
        request_id = provided if REQUEST_ID_PATTERN.fullmatch(provided) else str(uuid4())
        request.state.request_id = request_id
        start = time.perf_counter()
        status_code = 500
        try:
            response = await call_next(request)
            status_code = response.status_code
            response.headers["X-Request-ID"] = request_id
            return response
        except Exception:
            status_code = 500
            raise
        finally:
            logger.info(
                "request_complete",
                extra={
                    "request_id": request_id,
                    "http_method": request.method,
                    "path": request.url.path,
                    "status_code": status_code,
                    "duration_ms": round((time.perf_counter() - start) * 1000, 3),
                },
            )

    @application.exception_handler(AppError)
    async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
        return _error_response(
            request,
            code=exc.code,
            message=exc.message,
            details=exc.details,
            status_code=exc.status,
            headers={"WWW-Authenticate": "Bearer"} if exc.status == 401 else None,
        )

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        errors = exc.errors()
        malformed = any(item.get("type") == "json_invalid" for item in errors)
        details = []
        for item in errors:
            location = [part for part in item.get("loc", ()) if part not in {"body", "query"}]
            field = ".".join(str(part) for part in location) or "request"
            details.append(
                {
                    "field": field,
                    "message": (
                        "Request body must contain valid JSON"
                        if item.get("type") == "json_invalid"
                        else _validation_message(item, str(location[-1]) if location else "")
                    ),
                }
            )
        return _error_response(
            request,
            code="malformed_request" if malformed else "validation_error",
            message="Malformed JSON request body" if malformed else "Request validation failed",
            details=details,
            status_code=400 if malformed else 422,
        )

    @application.exception_handler(IntegrityError)
    async def integrity_error_handler(request: Request, exc: IntegrityError) -> JSONResponse:
        original = exc.orig
        sqlstate = getattr(original, "sqlstate", None) or getattr(original, "pgcode", None)
        diagnostic = getattr(original, "diag", None)
        constraint = getattr(diagnostic, "constraint_name", None)
        mapped = CONSTRAINT_MESSAGES.get(str(constraint)) if constraint else None
        if mapped is not None:
            code, message, status_code, field = mapped
            details = [{"field": field, "message": message}]
        elif sqlstate == "23514":
            code, message, status_code = (
                "constraint_violation",
                "The submitted values do not satisfy a data rule",
                422,
            )
            details = []
        elif sqlstate == "23503":
            code, message, status_code = (
                "invalid_reference",
                "A referenced record does not exist or is still in use",
                422,
            )
            details = []
        else:
            code, message, status_code = (
                "conflict",
                "The request conflicts with an existing record",
                409,
            )
            details = []
        return _error_response(
            request,
            code=code,
            message=message,
            details=details,
            status_code=status_code,
        )

    @application.exception_handler(HTTPException)
    async def http_error_handler(request: Request, exc: HTTPException) -> JSONResponse:
        detail = exc.detail
        if isinstance(detail, dict):
            error_value = detail.get("error", detail)
            if isinstance(error_value, dict):
                code = str(error_value.get("code", "http_error"))
                message = str(error_value.get("message", "The request could not be completed"))
                details_value = error_value.get("details", [])
                details = details_value if isinstance(details_value, list) else []
                return _error_response(
                    request,
                    code=code,
                    message=message,
                    details=details,
                    status_code=exc.status_code,
                    headers=exc.headers,
                )
        message = str(detail) if isinstance(detail, str) else "The request could not be completed"
        if exc.status_code == 404 and message in {"Not Found", ""}:
            message = "The requested route was not found"
        code = {
            400: "bad_request",
            401: "unauthorized",
            403: "forbidden",
            404: "not_found",
            409: "conflict",
            422: "validation_error",
        }.get(exc.status_code, "http_error")
        return _error_response(
            request,
            code=code,
            message=message,
            status_code=exc.status_code,
            headers=exc.headers,
        )

    @application.exception_handler(Exception)
    async def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
        error_logger.exception(
            "unhandled_exception",
            extra={"request_id": getattr(request.state, "request_id", "unknown")},
        )
        return _error_response(
            request,
            code="internal_error",
            message="An unexpected server error occurred",
            status_code=500,
        )

    @application.get(
        "/health",
        tags=["Health"],
        summary="Service liveness check",
        description='Public health probe returning `{"data": {"status": "ok"}}` when the FastAPI worker is ready.',
        response_model=SingleResponse[HealthStatus],
        responses={
            **ERROR_RESPONSES,
            503: error_response_spec(
                "Service is unavailable",
                code="service_unavailable",
                message="The service is currently unavailable",
            ),
        },
    )
    def health() -> dict[str, Any]:
        return {"data": {"status": "ok"}}

    @application.get(
        "/health/db",
        tags=["Health"],
        summary="Database connectivity check",
        description="Authenticated health probe that executes `SELECT 1` against PostgreSQL. Returns `503` if the database is unreachable.",
        response_model=SingleResponse[HealthStatus],
        responses={
            **ERROR_RESPONSES,
            503: error_response_spec(
                "The database is currently unavailable",
                code="database_unavailable",
                message="The database is currently unavailable",
            ),
        },
        dependencies=[Depends(get_current_user)],
    )
    def database_health(session: DatabaseSession) -> dict[str, Any]:
        try:
            session.execute(text("SELECT 1"))
        except SQLAlchemyError as exc:
            raise AppError(
                "database_unavailable",
                "The database is currently unavailable",
                503,
            ) from exc
        return {"data": {"status": "ok"}}

    application.include_router(auth_router)
    application.include_router(bonus_router)
    application.include_router(api_router)
    return application


app = create_app()
