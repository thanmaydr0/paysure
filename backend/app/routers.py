import io
from typing import Annotated, Any, Literal

from fastapi import Depends, Header, Query
from fastapi.responses import StreamingResponse
from pydantic import EmailStr
from sqlalchemy.orm import Session

from app import services
from app.auth import (
    authenticated_router,
    get_current_user,
    require_roles,
)
from app.core.enums import (
    AssetCategory,
    AssetStatus,
    BillingCycle,
    EmployeeStatus,
    SubscriptionCategory,
    SubscriptionStatus,
)
from app.core.query import PaginationParams, pagination_params
from app.core.schema import ERROR_RESPONSES, ListResponse, SingleResponse, error_response_spec
from app.db import get_session
from app.formatting import (
    asset_data,
    asset_history_data,
    employee_data,
    employee_detail_data,
    renewal_history_data,
    subscription_data,
)
from app.models import User
from app.schemas import (
    AssetActionNote,
    AssetCreate,
    AssetDetailRecord,
    AssetHistoryRecord,
    AssetMetaResponse,
    AssetRecord,
    AssetUpdate,
    AssignmentRequest,
    BudgetUpdate,
    DashboardExpensesRecord,
    DashboardSummaryRecord,
    EmployeeCreate,
    EmployeeDetailRecord,
    EmployeeRecord,
    EmployeeUpdate,
    LegacyBudgetRecord,
    LegacyRecommendationItem,
    ReminderDispatchLegacyResult,
    RenewalHistoryRecord,
    SubscriptionCreate,
    SubscriptionDetailRecord,
    SubscriptionMetaResponse,
    SubscriptionRecord,
    SubscriptionRenewalResult,
    SubscriptionTotalsRecord,
    SubscriptionUpdate,
    UpcomingRenewalsRecord,
    WarrantyExpiriesRecord,
)

router = authenticated_router()
employee_router = authenticated_router()
SessionDep = Annotated[Session, Depends(get_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]
Editor = Annotated[User, Depends(require_roles("admin", "manager"))]
Admin = Annotated[User, Depends(require_roles("admin"))]

CSV_RESPONSES: dict[int | str, dict[str, Any]] = {
    **ERROR_RESPONSES,
    200: {
        "description": "UTF-8 CSV download",
        "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
    },
}


def success(data: Any, meta: dict[str, Any] | None = None) -> dict[str, Any]:
    result: dict[str, Any] = {"data": data}
    if meta is not None:
        result["meta"] = meta
    return result


@employee_router.post(
    "/employees",
    status_code=201,
    tags=["Employees"],
    summary="Create an employee",
    description=(
        "**Manager/Admin.** Adds an employee record. Both `employee_id` and `email` are trimmed "
        "and enforced unique case-insensitively (`409` on conflict)."
    ),
    response_model=SingleResponse[EmployeeRecord],
    responses=ERROR_RESPONSES,
)
def post_employee(payload: EmployeeCreate, session: SessionDep, _user: Editor) -> dict[str, Any]:
    return success(employee_data(services.create_employee(session, payload)))


@employee_router.get(
    "/employees",
    tags=["Employees"],
    summary="List employees",
    description=(
        "Returns paginated employees with assigned asset counts. Supports search (`q`), "
        "case-insensitive `department` filter, `status` filter, and sorting."
    ),
    response_model=ListResponse[EmployeeRecord],
    responses=ERROR_RESPONSES,
)
def get_employees(
    session: SessionDep,
    _user: CurrentUser,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
    q: str = "",
    department: str | None = None,
    status: EmployeeStatus | None = None,
    sort: str = "employee_name",
    order: Literal["asc", "desc"] = "asc",
) -> dict[str, Any]:
    records, meta = services.list_employees(
        session,
        pagination.page,
        pagination.page_size,
        q,
        department,
        status.value if status else None,
        sort,
        order,
    )
    return success([employee_data(item) for item in records], meta)


@employee_router.get(
    "/employees/departments",
    tags=["Employees"],
    summary="List distinct employee departments",
    description="Returns the sorted list of distinct department names currently stored on employees.",
    response_model=SingleResponse[list[str]],
    responses=ERROR_RESPONSES,
)
def get_employee_departments(session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    return success(services.list_employee_departments(session))


@employee_router.get(
    "/employees/{employee_id}",
    tags=["Employees"],
    summary="Get employee detail",
    description="Returns an employee profile, currently held assets, assignment timestamps, and asset counts.",
    response_model=SingleResponse[EmployeeDetailRecord],
    responses=ERROR_RESPONSES,
)
def get_employee(employee_id: int, session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    employee = services.get_employee(session, employee_id)
    assigned_since = services.get_employee_assigned_since(session, employee_id)
    return success(employee_detail_data(employee, assigned_since))


@employee_router.patch(
    "/employees/{employee_id}",
    tags=["Employees"],
    summary="Update an employee",
    description=(
        "**Manager/Admin.** Updates employee fields. Setting `employment_status` to `Inactive` "
        "while the employee still holds assigned assets returns `409` (`employee_has_assigned_assets`)."
    ),
    response_model=SingleResponse[EmployeeRecord],
    responses=ERROR_RESPONSES,
)
def patch_employee(
    employee_id: int, payload: EmployeeUpdate, session: SessionDep, _user: Editor
) -> dict[str, Any]:
    return success(employee_data(services.update_employee(session, employee_id, payload)))


@employee_router.get(
    "/employees/{employee_id}/assets",
    tags=["Employees"],
    summary="List assets assigned to an employee",
    description="Returns all IT assets currently assigned to the specified employee, ordered by `asset_code`.",
    response_model=SingleResponse[list[AssetRecord]],
    responses=ERROR_RESPONSES,
)
def get_employee_assets(
    employee_id: int, session: SessionDep, _user: CurrentUser
) -> dict[str, Any]:
    records = services.list_employee_assets(session, employee_id)
    return success([asset_data(item) for item in records])


router.include_router(employee_router)


@router.get(
    "/export/employees.csv",
    tags=["Exports"],
    summary="Legacy employee CSV export",
    description="Exports all employees ordered by `employee_name` as CSV. Prefer `GET /exports/employees.csv` for filtered streaming.",
    response_class=StreamingResponse,
    responses=CSV_RESPONSES,
)
def export_employees(session: SessionDep, _user: CurrentUser) -> StreamingResponse:
    text = services.employee_export(session)
    return StreamingResponse(
        io.StringIO(text),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=employees.csv"},
    )


@router.post(
    "/assets",
    status_code=201,
    tags=["Assets"],
    summary="Register an IT asset",
    description=(
        "**Manager/Admin.** New assets always start as `Available` with no custodian. "
        "The request rejects `asset_status` and `assigned_employee_id` (`422`), non-positive "
        "`purchase_price`, blank `serial_number`, future IST `purchase_date`, or `warranty_expiry_date < purchase_date`."
    ),
    response_model=SingleResponse[AssetRecord],
    responses=ERROR_RESPONSES,
)
def post_asset(payload: AssetCreate, session: SessionDep, _user: Editor) -> dict[str, Any]:
    return success(asset_data(services.create_asset(session, payload)))


@router.get(
    "/assets",
    tags=["Assets"],
    summary="List IT assets",
    description=(
        "Returns paginated IT assets with IST warranty status annotations and custodian summaries. "
        "Supports search (`q` across name, code, serial number), `category`, `status`, "
        "`assigned_employee_id` (positive integer or `unassigned`), `warranty_expiring_within_days`, and sorting."
    ),
    response_model=ListResponse[AssetRecord],
    responses=ERROR_RESPONSES,
)
def get_assets(
    session: SessionDep,
    _user: CurrentUser,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    q: str = "",
    category: AssetCategory | None = None,
    status: AssetStatus | None = None,
    assigned_employee_id: str | None = Query(None, pattern="^(unassigned|[1-9][0-9]*)$"),
    warranty_expiring_within_days: int | None = Query(None, ge=0),
    sort: Literal[
        "purchase_price",
        "purchase_date",
        "asset_name",
        "asset_code",
        "warranty_expiry_date",
        "created_at",
    ] = "asset_code",
    order: Literal["asc", "desc"] = "asc",
) -> dict[str, Any]:
    records, meta = services.list_assets(
        session,
        page,
        page_size,
        q,
        category.value if category else None,
        status.value if status else None,
        assigned_employee_id,
        warranty_expiring_within_days,
        sort,
        order,
    )
    return success([asset_data(item) for item in records], meta)


@router.get(
    "/assets/meta",
    tags=["Assets"],
    summary="Get asset filter metadata",
    description="Returns supported `AssetCategory` and `AssetStatus` enum values.",
    response_model=SingleResponse[AssetMetaResponse],
    responses=ERROR_RESPONSES,
)
def get_asset_meta(_user: CurrentUser) -> dict[str, Any]:
    return success(services.asset_metadata())


@router.get(
    "/assets/{asset_id}",
    tags=["Assets"],
    summary="Get IT asset detail",
    description="Returns a single asset record along with its latest 20 assignment history events.",
    response_model=SingleResponse[AssetDetailRecord],
    responses=ERROR_RESPONSES,
)
def get_asset(asset_id: int, session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    asset = services.get_asset(session, asset_id)
    result = asset_data(asset)
    result["history"] = [
        asset_history_data(item) for item in services.list_asset_history(session, asset_id)
    ]
    return success(result)


@router.patch(
    "/assets/{asset_id}",
    tags=["Assets"],
    summary="Update an IT asset",
    description=(
        "**Manager/Admin.** Updates asset attributes under a row lock.\n\n"
        "- Setting `asset_status` to `Assigned` returns `409` (`use_assign_endpoint`).\n"
        "- Moving an `Assigned` asset to `Available`, `Under Maintenance`, or `Retired` "
        "automatically unassigns the employee and records an audit event."
    ),
    response_model=SingleResponse[AssetRecord],
    responses=ERROR_RESPONSES,
)
def patch_asset(
    asset_id: int, payload: AssetUpdate, session: SessionDep, _user: Editor
) -> dict[str, Any]:
    return success(asset_data(services.update_asset(session, asset_id, payload, _user.id)))


@router.post(
    "/assets/{asset_id}/assign",
    tags=["Assets"],
    summary="Assign an asset to an active employee",
    description=(
        "**Manager/Admin.** Locks both the asset and employee rows (`SELECT ... FOR UPDATE`), "
        "validates the asset is `Available` and the employee is `Active`, sets `asset_status` to "
        "`Assigned`, and writes an `assigned` history row in one transaction."
    ),
    response_model=SingleResponse[AssetRecord],
    responses=ERROR_RESPONSES,
)
def post_assign(
    asset_id: int, payload: AssignmentRequest, session: SessionDep, _user: Editor
) -> dict[str, Any]:
    return success(
        asset_data(
            services.assign_asset(session, asset_id, payload.employee_id, payload.note, _user.id)
        )
    )


@router.post(
    "/assets/{asset_id}/unassign",
    tags=["Assets"],
    summary="Unassign an asset",
    description=(
        "**Manager/Admin.** Locks the asset row, clears `assigned_employee_id`, restores "
        "`asset_status` to `Available`, and writes an `unassigned` audit entry in one transaction."
    ),
    response_model=SingleResponse[AssetRecord],
    responses=ERROR_RESPONSES,
)
def post_unassign(
    asset_id: int,
    session: SessionDep,
    _user: Editor,
    payload: AssetActionNote | None = None,
) -> dict[str, Any]:
    note = payload.note if payload else ""
    return success(asset_data(services.unassign_asset(session, asset_id, note, _user.id)))


@router.get(
    "/assets/{asset_id}/history",
    tags=["Assets"],
    summary="Get asset assignment history",
    description="Returns the latest 20 assignment/unassignment events for the specified asset.",
    response_model=SingleResponse[list[AssetHistoryRecord]],
    responses=ERROR_RESPONSES,
)
def get_asset_history(asset_id: int, session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    records = services.list_asset_history(session, asset_id)
    data = [asset_history_data(item) for item in records]
    return success(data)


@router.get(
    "/export/assets.csv",
    tags=["Exports"],
    summary="Legacy asset CSV export",
    description="Exports all assets ordered by `asset_code` as CSV. Prefer `GET /exports/assets.csv` for filtered streaming.",
    response_class=StreamingResponse,
    responses=CSV_RESPONSES,
)
def export_assets(session: SessionDep, _user: CurrentUser) -> StreamingResponse:
    text = services.asset_export(session)
    return StreamingResponse(
        io.StringIO(text),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=assets.csv"},
    )


@router.post(
    "/subscriptions",
    status_code=201,
    tags=["Subscriptions"],
    summary="Create a software subscription",
    description=(
        "**Manager/Admin.** Registers a software or cloud subscription. Enforces positive "
        "`subscription_cost`, `used_licenses <= total_licenses`, and `next_renewal_date >= subscription_start_date`."
    ),
    response_model=SingleResponse[SubscriptionRecord],
    responses=ERROR_RESPONSES,
)
def post_subscription(
    payload: SubscriptionCreate, session: SessionDep, _user: Editor
) -> dict[str, Any]:
    return success(subscription_data(services.create_subscription(session, payload)))


@router.get(
    "/subscriptions",
    tags=["Subscriptions"],
    summary="List subscriptions",
    description=(
        "Returns paginated subscriptions with computed monthly/annual equivalents, license "
        "utilization, estimated unused monthly cost, and IST renewal state. Supports sorting by "
        "`monthly_equivalent` and `utilization` directly in SQL before pagination."
    ),
    response_model=ListResponse[SubscriptionRecord],
    responses=ERROR_RESPONSES,
)
def get_subscriptions(
    session: SessionDep,
    _user: CurrentUser,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    q: str = "",
    category: SubscriptionCategory | None = None,
    status: SubscriptionStatus | None = None,
    billing_cycle: BillingCycle | None = None,
    provider: str | None = None,
    low_utilization: bool | None = None,
    renewing_within_days: int | None = Query(default=None, ge=0),
    auto_renewal: bool | None = None,
    sort: Literal[
        "subscription_name",
        "service_provider",
        "subscription_cost",
        "monthly_equivalent",
        "next_renewal_date",
        "utilization",
        "created_at",
    ] = "subscription_name",
    order: str = Query("asc", pattern="^(asc|desc)$"),
) -> dict[str, Any]:
    records, meta = services.list_subscriptions(
        session,
        page,
        page_size,
        q,
        category.value if category else None,
        status.value if status else None,
        billing_cycle.value if billing_cycle else None,
        provider,
        low_utilization,
        renewing_within_days,
        auto_renewal,
        sort,
        order,
    )
    return success([subscription_data(item) for item in records], meta)


@router.get(
    "/subscriptions/meta",
    tags=["Subscriptions"],
    summary="Get subscription filter metadata",
    description="Returns supported subscription categories, billing cycles, statuses, and distinct service providers.",
    response_model=SingleResponse[SubscriptionMetaResponse],
    responses=ERROR_RESPONSES,
)
def get_subscription_meta(session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    return success(services.subscription_metadata(session))


@router.get(
    "/subscriptions/totals",
    tags=["Subscriptions"],
    summary="Get filtered active subscription cost totals",
    description=(
        "Sums full-precision monthly and annual equivalents in PostgreSQL for `Active` "
        "subscriptions matching the filter criteria and rounds half-up once to two decimal places."
    ),
    response_model=SingleResponse[SubscriptionTotalsRecord],
    responses=ERROR_RESPONSES,
)
def get_subscription_totals(
    session: SessionDep,
    _user: CurrentUser,
    q: str = "",
    category: SubscriptionCategory | None = None,
    status: SubscriptionStatus | None = None,
    billing_cycle: BillingCycle | None = None,
    provider: str | None = None,
    low_utilization: bool | None = None,
    renewing_within_days: int | None = Query(default=None, ge=0),
    auto_renewal: bool | None = None,
) -> dict[str, Any]:
    return success(
        services.subscription_totals(
            session,
            q,
            category.value if category else None,
            status.value if status else None,
            billing_cycle.value if billing_cycle else None,
            provider,
            low_utilization,
            renewing_within_days,
            auto_renewal,
        )
    )


@router.get(
    "/subscriptions/{subscription_id}",
    tags=["Subscriptions"],
    summary="Get subscription detail",
    description="Returns computed subscription metrics along with the latest 20 renewal history entries.",
    response_model=SingleResponse[SubscriptionDetailRecord],
    responses=ERROR_RESPONSES,
)
def get_subscription(
    subscription_id: int, session: SessionDep, _user: CurrentUser
) -> dict[str, Any]:
    subscription, history = services.get_subscription_with_history(session, subscription_id)
    result = subscription_data(subscription)
    result["renewal_history"] = [renewal_history_data(item) for item in history]
    return success(result)


@router.patch(
    "/subscriptions/{subscription_id}",
    tags=["Subscriptions"],
    summary="Update a subscription",
    description=(
        "**Manager/Admin.** Updates subscription fields under a row lock and re-validates "
        "cross-field license and date invariants against existing stored values."
    ),
    response_model=SingleResponse[SubscriptionRecord],
    responses=ERROR_RESPONSES,
)
def patch_subscription(
    subscription_id: int, payload: SubscriptionUpdate, session: SessionDep, _user: Editor
) -> dict[str, Any]:
    return success(
        subscription_data(services.update_subscription(session, subscription_id, payload))
    )


@router.post(
    "/subscriptions/{subscription_id}/renew",
    tags=["Subscriptions"],
    summary="Renew an active subscription",
    description=(
        "**Manager/Admin.** Advances `next_renewal_date` by one calendar billing period from the "
        "stored renewal date (including when overdue) and appends a renewal history row.\n\n"
        "- Supports an optional `Idempotency-Key` header; replays for the same subscription return "
        "the original renewal entry without double-advancing (`409` if reused on a different subscription)."
    ),
    response_model=SingleResponse[SubscriptionRenewalResult],
    responses=ERROR_RESPONSES,
)
def post_renew(
    subscription_id: int,
    session: SessionDep,
    _user: Editor,
    idempotency_key: str | None = Header(
        default=None, alias="Idempotency-Key", min_length=1, max_length=255
    ),
) -> dict[str, Any]:
    subscription, history = services.renew_subscription(
        session, subscription_id, _user.id, idempotency_key
    )
    return success(
        {"subscription": subscription_data(subscription), "history": renewal_history_data(history)}
    )


@router.get(
    "/subscriptions/{subscription_id}/history",
    tags=["Subscriptions"],
    summary="Get subscription renewal history",
    description="Returns renewal audit entries for the specified subscription, newest first.",
    response_model=SingleResponse[list[RenewalHistoryRecord]],
    responses=ERROR_RESPONSES,
)
def get_renewal_history(
    subscription_id: int, session: SessionDep, _user: CurrentUser
) -> dict[str, Any]:
    records = services.list_renewal_history(session, subscription_id)
    return success([renewal_history_data(item) for item in records])


@router.get(
    "/export/subscriptions.csv",
    tags=["Exports"],
    summary="Legacy subscription CSV export",
    description="Exports all subscriptions ordered by `subscription_name` as CSV. Prefer `GET /exports/subscriptions.csv` for filtered streaming.",
    response_class=StreamingResponse,
    responses=CSV_RESPONSES,
)
def export_subscriptions(session: SessionDep, _user: CurrentUser) -> StreamingResponse:
    text = services.subscription_export(session)
    return StreamingResponse(
        io.StringIO(text),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=subscriptions.csv"},
    )


@router.get(
    "/dashboard/summary",
    tags=["Dashboard"],
    summary="Get executive dashboard summary",
    description=(
        "Returns real-time PostgreSQL aggregates for asset counts, purchase values (with and without "
        "retired assets), active subscription expenses, unused license metrics, IST upcoming/overdue "
        "window counts, and current-month budget exposure."
    ),
    response_model=SingleResponse[DashboardSummaryRecord],
    responses=ERROR_RESPONSES,
)
def get_dashboard_summary(session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    return success(services.dashboard_summary(session))


@router.get(
    "/dashboard/expenses",
    tags=["Dashboard"],
    summary="Get dashboard chart series",
    description=(
        "Returns SQL-aggregated category and provider spend breakdowns (providers capped at 8 rows "
        "with an `Other` bucket), license utilization, asset distributions across all enum values, "
        "and 12-month budget run-rate comparisons."
    ),
    response_model=SingleResponse[DashboardExpensesRecord],
    responses=ERROR_RESPONSES,
)
def get_dashboard_expenses(session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    return success(services.dashboard_expenses(session))


@router.get(
    "/dashboard/upcoming-renewals",
    tags=["Dashboard"],
    summary="Get overdue and upcoming renewals",
    description=(
        "Returns `Active` subscriptions separated into `overdue` (`next_renewal_date < today`) and "
        "`upcoming` (`today <= next_renewal_date <= today + days`) in IST."
    ),
    response_model=SingleResponse[UpcomingRenewalsRecord],
    responses=ERROR_RESPONSES,
)
def get_upcoming_renewals(
    session: SessionDep,
    _user: CurrentUser,
    days: Annotated[int, Query(ge=0, le=365)] = 30,
) -> dict[str, Any]:
    return success(services.upcoming_renewals(session, days))


@router.get(
    "/dashboard/warranty-expiries",
    tags=["Dashboard"],
    summary="Get overdue and upcoming warranty expiries",
    description=(
        "Returns non-retired assets separated into `overdue` and `upcoming` warranty expiry groups "
        "within the requested IST day window, including assigned custodian details."
    ),
    response_model=SingleResponse[WarrantyExpiriesRecord],
    responses=ERROR_RESPONSES,
)
def get_warranty_expiries(
    session: SessionDep,
    _user: CurrentUser,
    days: Annotated[int, Query(ge=0, le=365)] = 30,
) -> dict[str, Any]:
    return success(services.warranty_expiries(session, days))


@router.get(
    "/dashboard/recommendations",
    tags=["Dashboard"],
    summary="Get low-utilization subscription alerts",
    description="Returns active subscriptions strictly below 50% license utilization with estimated monthly unused seat costs.",
    response_model=SingleResponse[list[LegacyRecommendationItem]],
    responses=ERROR_RESPONSES,
)
def get_recommendations(session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    return success(services.recommendations(session))


@router.get(
    "/budget",
    tags=["Budgets"],
    summary="Get current month technology budget",
    description="Returns the current IST month's technology budget in INR, falling back to the configured default.",
    response_model=SingleResponse[LegacyBudgetRecord],
    responses=ERROR_RESPONSES,
)
def get_budget(session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    return success({"monthly_amount": f"{services.get_budget(session):.2f}"})


@router.patch(
    "/budget",
    tags=["Budgets"],
    summary="Update current month technology budget",
    description="**Admin only.** Upserts the explicit technology budget for the current IST month.",
    response_model=SingleResponse[LegacyBudgetRecord],
    responses=ERROR_RESPONSES,
)
def patch_budget(payload: BudgetUpdate, session: SessionDep, _user: Admin) -> dict[str, Any]:
    record = services.update_budget(session, payload.monthly_amount)
    return success({"monthly_amount": f"{record.amount:.2f}"})


@router.post(
    "/dashboard/send-renewal-reminders",
    tags=["Reminders"],
    summary="Send renewal reminders via SMTP",
    description=(
        "**Admin only.** Legacy endpoint that sends individual SMTP emails for active subscriptions "
        "due within the maximum configured lead window to `recipient`. Returns `503` if SMTP is not configured."
    ),
    response_model=SingleResponse[ReminderDispatchLegacyResult],
    responses={
        **ERROR_RESPONSES,
        503: error_response_spec(
            "SMTP settings are not configured",
            code="email_not_configured",
            message="Email reminders are unavailable until SMTP settings are configured",
        ),
    },
)
def post_reminders(recipient: EmailStr, session: SessionDep, _user: Admin) -> dict[str, Any]:
    return success(services.send_renewal_reminders(session, str(recipient)))
