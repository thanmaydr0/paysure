import hmac
import io
from collections.abc import Iterator
from datetime import date
from typing import Annotated, Any, Literal

import qrcode
from fastapi import APIRouter, Depends, Header, Query, Response
from fastapi.responses import StreamingResponse
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import bearer, get_current_user, require_roles
from app.bonus_schemas import (
    AssetHistoryItem,
    BudgetComparisonData,
    BudgetRecord,
    DefaultBudgetRecord,
    DefaultBudgetUpdate,
    MonthlyBudgetUpdate,
    RecommendationResponse,
    ReminderLogItem,
    ReminderRunResult,
    ReminderSettings,
    ReminderSettingsUpdate,
    RenewalHistoryItem,
    TestReminderResult,
)
from app.core.config import settings
from app.core.enums import (
    AssetCategory,
    AssetStatus,
    BillingCycle,
    EmployeeStatus,
    ReminderStatus,
    SubscriptionCategory,
    SubscriptionStatus,
    UserRole,
)
from app.core.errors import ForbiddenError, NotFoundError, ValidationFailed
from app.core.schema import ERROR_RESPONSES, ListResponse, SingleResponse
from app.core.time import today_ist
from app.db import get_session
from app.models import Asset, User
from app.services import bonus as bonus_services
from app.services import exports as export_services
from app.services import get_asset
from app.services import reminders as reminder_services

router = APIRouter()
SessionDep = Annotated[Session, Depends(get_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]
Editor = Annotated[User, Depends(require_roles("admin", "manager"))]
Admin = Annotated[User, Depends(require_roles("admin"))]
Manager = Annotated[User, Depends(require_roles("admin", "manager"))]

PDF_CACHE_HEADERS = {"Cache-Control": "private, max-age=3600"}


def envelope(data: Any, meta: dict[str, Any] | None = None) -> dict[str, Any]:
    result: dict[str, Any] = {"data": data}
    if meta is not None:
        result["meta"] = meta
    return result


def _filename(kind: str) -> str:
    return f"{kind}_{today_ist().isoformat()}.csv"


def _csv_body(session: Session, headers: list[str], rows: Any) -> Iterator[bytes]:
    try:
        yield from export_services.stream_csv(headers, rows)
    finally:
        close_rows = getattr(rows, "close", None)
        if callable(close_rows):
            close_rows()
        session.rollback()


def _csv_response(session: Session, kind: str, headers: list[str], rows: Any) -> StreamingResponse:
    return StreamingResponse(
        _csv_body(session, headers, rows),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{_filename(kind)}"'},
    )


def _asset_qr_url(asset_id: int) -> str:
    return f"{settings.frontend_base_url.rstrip('/')}/assets/{asset_id}"


def _draw_qr(pdf: canvas.Canvas, value: str, x: float, y: float, size: float) -> None:
    from reportlab.graphics import renderPDF
    from reportlab.graphics.barcode.qr import QrCodeWidget
    from reportlab.graphics.shapes import Drawing

    widget = QrCodeWidget(value, barLevel="M")
    x0, y0, x1, y1 = widget.getBounds()
    drawing = Drawing(size, size, transform=[size / (x1 - x0), 0, 0, size / (y1 - y0), 0, 0])
    drawing.add(widget)
    renderPDF.draw(drawing, pdf, x, y)


def _draw_label(
    pdf: canvas.Canvas, asset: Asset, x: float, y: float, width: float, height: float
) -> None:
    qr_size = min(22 * mm, height - 5 * mm)
    _draw_qr(pdf, _asset_qr_url(asset.id), x + 2 * mm, y + (height - qr_size) / 2, qr_size)
    text_x = x + qr_size + 5 * mm
    pdf.setFont("Courier-Bold", 7)
    code_lines = [asset.asset_code[index : index + 21] for index in range(0, 42, 21)]
    pdf.drawString(text_x, y + height - 8 * mm, code_lines[0])
    if len(code_lines) > 1:
        pdf.drawString(text_x, y + height - 12 * mm, code_lines[1])
    pdf.setFont("Helvetica", 7)
    name = asset.asset_name.strip()
    available_width = width - (text_x - x) - 2 * mm
    while name and pdf.stringWidth(name, "Helvetica", 7) > available_width:
        name = name[:-4].rstrip() + "..."
    pdf.drawString(text_x, y + height - 19 * mm, name)


@router.get(
    "/assets/history",
    summary="List global asset assignment history",
    description="Returns a paginated audit trail across assets, optionally filtered by employee, asset, action, or IST date range.",
    tags=["Assets"],
    response_model=ListResponse[AssetHistoryItem],
    responses=ERROR_RESPONSES,
)
def get_global_assignment_history(
    session: SessionDep,
    _user: CurrentUser,
    employee_id: Annotated[int | None, Query(ge=1)] = None,
    asset_id: Annotated[int | None, Query(ge=1)] = None,
    action: Literal["assigned", "unassigned"] | None = None,
    from_date: date | None = None,
    to_date: date | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
) -> dict[str, Any]:
    records, meta = bonus_services.list_assignment_history(
        session,
        employee_id=employee_id,
        asset_id=asset_id,
        action=action,
        from_date=from_date,
        to_date=to_date,
        page=page,
        page_size=page_size,
    )
    return envelope(records, meta)


@router.get(
    "/subscriptions/renewals/history",
    summary="List subscription renewal history",
    description="Returns a paginated audit trail of renewals, filterable by subscription and IST renewal timestamp date.",
    tags=["Subscriptions"],
    response_model=ListResponse[RenewalHistoryItem],
    responses=ERROR_RESPONSES,
)
def get_global_renewal_history(
    session: SessionDep,
    _user: CurrentUser,
    subscription_id: Annotated[int | None, Query(ge=1)] = None,
    from_date: date | None = None,
    to_date: date | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
) -> dict[str, Any]:
    records, meta = bonus_services.list_renewal_history(
        session,
        subscription_id=subscription_id,
        from_date=from_date,
        to_date=to_date,
        page=page,
        page_size=page_size,
    )
    return envelope(records, meta)


@router.get(
    "/exports/employees.csv",
    summary="Export employees as CSV",
    description="Streams every employee matching GET /employees filters and sort order, without loading the result set into memory. A UTF-8 BOM and formula-injection protection are applied.",
    tags=["Exports"],
    response_class=StreamingResponse,
    responses={
        **ERROR_RESPONSES,
        200: {
            "description": "UTF-8 CSV download",
            "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
        },
    },
)
def export_employees(
    session: SessionDep,
    _user: CurrentUser,
    q: str = "",
    department: str | None = None,
    status: EmployeeStatus | None = None,
    sort: Literal["employee_name", "employee_id", "department", "created_at"] = "employee_name",
    order: Literal["asc", "desc"] = "asc",
) -> StreamingResponse:
    rows = export_services.employee_rows(
        session,
        q=q,
        department=department,
        status=status,
        sort=sort,
        order=order,
    )
    return _csv_response(
        session, "employees", ["Employee ID", "Name", "Email", "Department", "Status"], rows
    )


@router.get(
    "/exports/assets.csv",
    summary="Export assets as CSV",
    description="Streams filtered asset rows using the GET /assets query filters and sort order. Includes ISO dates, plain two-place decimal prices, a UTF-8 BOM, and formula-injection protection.",
    tags=["Exports"],
    response_class=StreamingResponse,
    responses={
        **ERROR_RESPONSES,
        200: {
            "description": "UTF-8 CSV download",
            "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
        },
    },
)
def export_assets(
    session: SessionDep,
    _user: CurrentUser,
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
) -> StreamingResponse:
    rows = export_services.asset_rows(
        session,
        q=q,
        category=category,
        status=status,
        assigned_employee_id=assigned_employee_id,
        warranty_expiring_within_days=warranty_expiring_within_days,
        sort=sort,
        order=order,
    )
    return _csv_response(
        session,
        "assets",
        [
            "Asset ID",
            "Name",
            "Category",
            "Brand",
            "Model",
            "Serial Number",
            "Purchase Date",
            "Purchase Price",
            "Warranty Expiry",
            "Status",
            "Assigned Employee",
        ],
        rows,
    )


@router.get(
    "/exports/subscriptions.csv",
    summary="Export subscriptions as CSV",
    description="Streams filtered subscription rows using GET /subscriptions filters and sort order, including monthly-equivalent cost, annual-equivalent cost, and utilization.",
    tags=["Exports"],
    response_class=StreamingResponse,
    responses={
        **ERROR_RESPONSES,
        200: {
            "description": "UTF-8 CSV download",
            "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
        },
    },
)
def export_subscriptions(
    session: SessionDep,
    _user: CurrentUser,
    q: str = "",
    category: SubscriptionCategory | None = None,
    status: SubscriptionStatus | None = None,
    billing_cycle: BillingCycle | None = None,
    provider: str | None = None,
    low_utilization: bool | None = None,
    renewing_within_days: int | None = Query(None, ge=0),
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
    order: Literal["asc", "desc"] = "asc",
) -> StreamingResponse:
    rows = export_services.subscription_rows(
        session,
        q=q,
        category=category,
        status=status,
        billing_cycle=billing_cycle,
        provider=provider,
        low_utilization=low_utilization,
        renewing_within_days=renewing_within_days,
        auto_renewal=auto_renewal,
        sort=sort,
        order=order,
    )
    return _csv_response(
        session,
        "subscriptions",
        [
            "Name",
            "Provider",
            "Category",
            "Cost",
            "Billing Cycle",
            "Start Date",
            "Next Renewal",
            "Total Licenses",
            "Used Licenses",
            "Utilization %",
            "Monthly Equivalent",
            "Annual Equivalent",
            "Status",
            "Auto Renew",
        ],
        rows,
    )


@router.get(
    "/exports/assignment-history.csv",
    summary="Export assignment history as CSV",
    description="Streams all filtered global assignment audit rows using the filters from GET /assets/history.",
    tags=["Exports"],
    response_class=StreamingResponse,
    responses={
        **ERROR_RESPONSES,
        200: {
            "description": "UTF-8 CSV download",
            "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
        },
    },
)
def export_assignment_history(
    session: SessionDep,
    _user: CurrentUser,
    employee_id: Annotated[int | None, Query(ge=1)] = None,
    asset_id: Annotated[int | None, Query(ge=1)] = None,
    action: Literal["assigned", "unassigned"] | None = None,
    from_date: date | None = None,
    to_date: date | None = None,
) -> StreamingResponse:
    rows = export_services.assignment_history_rows(
        session,
        employee_id=employee_id,
        asset_id=asset_id,
        action=action,
        from_date=from_date,
        to_date=to_date,
    )
    return _csv_response(
        session,
        "assignment-history",
        [
            "ID",
            "Asset ID",
            "Asset Code",
            "Asset Name",
            "Employee ID",
            "Employee Name",
            "Action",
            "Performed By User ID",
            "Performed By Email",
            "Note",
            "Occurred At",
        ],
        rows,
    )


@router.get(
    "/exports/renewal-history.csv",
    summary="Export renewal history as CSV",
    description="Streams all filtered global subscription renewal rows using the filters from GET /subscriptions/renewals/history.",
    tags=["Exports"],
    response_class=StreamingResponse,
    responses={
        **ERROR_RESPONSES,
        200: {
            "description": "UTF-8 CSV download",
            "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
        },
    },
)
def export_renewal_history(
    session: SessionDep,
    _user: CurrentUser,
    subscription_id: Annotated[int | None, Query(ge=1)] = None,
    from_date: date | None = None,
    to_date: date | None = None,
) -> StreamingResponse:
    rows = export_services.renewal_history_rows(
        session,
        subscription_id=subscription_id,
        from_date=from_date,
        to_date=to_date,
    )
    return _csv_response(
        session,
        "renewal-history",
        [
            "ID",
            "Subscription ID",
            "Subscription Name",
            "Provider",
            "Previous Renewal",
            "New Renewal",
            "Billing Cycle",
            "Cost at Renewal",
            "Performed By User ID",
            "Renewed At",
        ],
        rows,
    )


@router.get(
    "/assets/{asset_id}/qr.png",
    summary="Get an asset QR code as PNG",
    description="Encodes the public frontend asset detail URL using QR error correction level M. The generated image is square and cached privately for one hour.",
    tags=["Assets"],
    response_class=Response,
    responses={
        **ERROR_RESPONSES,
        200: {
            "description": "PNG QR image",
            "content": {"image/png": {"schema": {"type": "string", "format": "binary"}}},
        },
    },
)
def get_asset_qr_png(
    asset_id: int,
    session: SessionDep,
    _user: CurrentUser,
    size: Annotated[int, Query(ge=200, le=1000)] = 400,
) -> Response:
    asset = get_asset(session, asset_id)
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=10, border=4)
    qr.add_data(_asset_qr_url(asset.id))
    qr.make(fit=True)
    image = qr.make_image(fill_color="black", back_color="white").get_image()
    from PIL import Image

    image = image.resize((size, size), resample=Image.Resampling.NEAREST)
    output = io.BytesIO()
    image.save(output, format="PNG")
    return Response(output.getvalue(), media_type="image/png", headers=PDF_CACHE_HEADERS)


@router.get(
    "/assets/{asset_id}/qr.svg",
    summary="Get an asset QR code as SVG",
    description="Encodes the public frontend asset detail URL using QR error correction level M.",
    tags=["Assets"],
    response_class=Response,
    responses={
        **ERROR_RESPONSES,
        200: {
            "description": "SVG QR image",
            "content": {"image/svg+xml": {"schema": {"type": "string"}}},
        },
    },
)
def get_asset_qr_svg(asset_id: int, session: SessionDep, _user: CurrentUser) -> Response:
    from qrcode.image.svg import SvgPathImage

    asset = get_asset(session, asset_id)
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=4)
    qr.add_data(_asset_qr_url(asset.id))
    qr.make(fit=True)
    output = io.BytesIO()
    qr.make_image(image_factory=SvgPathImage).save(output)
    return Response(output.getvalue(), media_type="image/svg+xml", headers=PDF_CACHE_HEADERS)


@router.get(
    "/assets/{asset_id}/label.pdf",
    summary="Download a printable asset label",
    description="Creates a 62 × 29 mm PDF label containing the asset URL QR code, monospace asset code, and truncated asset name.",
    tags=["Assets"],
    response_class=Response,
    responses={
        **ERROR_RESPONSES,
        200: {
            "description": "Printable PDF label",
            "content": {"application/pdf": {"schema": {"type": "string", "format": "binary"}}},
        },
    },
)
def get_asset_label(asset_id: int, session: SessionDep, _user: CurrentUser) -> Response:
    asset = get_asset(session, asset_id)
    output = io.BytesIO()
    pdf = canvas.Canvas(output, pagesize=(62 * mm, 29 * mm), pageCompression=1)
    _draw_label(pdf, asset, 0, 0, 62 * mm, 29 * mm)
    pdf.showPage()
    pdf.save()
    return Response(output.getvalue(), media_type="application/pdf", headers=PDF_CACHE_HEADERS)


@router.get(
    "/assets/qr-sheet.pdf",
    summary="Download an A4 sheet of asset labels",
    description="Creates an A4 PDF with labels for the requested comma-separated asset IDs. The sheet uses 62 × 29 mm label cells and QR error correction level M.",
    tags=["Assets"],
    response_class=Response,
    responses={
        **ERROR_RESPONSES,
        200: {
            "description": "A4 printable PDF sheet",
            "content": {"application/pdf": {"schema": {"type": "string", "format": "binary"}}},
        },
    },
)
def get_asset_qr_sheet(ids: str, session: SessionDep, _user: CurrentUser) -> Response:
    try:
        asset_ids = [int(value.strip()) for value in ids.split(",") if value.strip()]
    except ValueError:
        raise ValidationFailed("Asset IDs must be comma-separated positive integers") from None
    if not asset_ids or len(asset_ids) > 100 or any(value < 1 for value in asset_ids):
        raise ValidationFailed("Provide between 1 and 100 positive asset IDs")
    if len(set(asset_ids)) != len(asset_ids):
        raise ValidationFailed("Asset IDs must not contain duplicates")
    assets = {
        asset.id: asset
        for asset in session.scalars(select(Asset).where(Asset.id.in_(asset_ids))).all()
    }
    missing = [asset_id for asset_id in asset_ids if asset_id not in assets]
    if missing:
        raise NotFoundError(f"Asset {missing[0]} was not found", code="asset_not_found")
    output = io.BytesIO()
    pdf = canvas.Canvas(output, pagesize=A4, pageCompression=1)
    page_width, page_height = A4
    label_width, label_height = 62 * mm, 29 * mm
    gap_x, gap_y = 2 * mm, 2 * mm
    margin_x, margin_y = 8 * mm, 10 * mm
    columns = 3
    capacity = columns * 9
    for index, asset_id in enumerate(asset_ids):
        if index and index % capacity == 0:
            pdf.showPage()
        page_index = index % capacity
        row, column = divmod(page_index, columns)
        x = margin_x + column * (label_width + gap_x)
        y = page_height - margin_y - (row + 1) * label_height - row * gap_y
        _draw_label(pdf, assets[asset_id], x, y, label_width, label_height)
    pdf.showPage()
    pdf.save()
    return Response(output.getvalue(), media_type="application/pdf", headers=PDF_CACHE_HEADERS)


@router.get(
    "/budgets",
    summary="List monthly technology budgets",
    description="Lists explicit monthly budgets, or the default budget for the current month when no explicit rows exist.",
    tags=["Budgets"],
    response_model=SingleResponse[list[BudgetRecord]],
    responses=ERROR_RESPONSES,
)
def get_budgets(session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    return envelope(bonus_services.list_budgets(session, settings.default_monthly_budget))


@router.get(
    "/budgets/default",
    summary="Get the default monthly technology budget",
    description="Returns `app_settings.default_monthly_budget`, falling back to `DEFAULT_MONTHLY_BUDGET` when no value has been saved.",
    tags=["Budgets"],
    response_model=SingleResponse[DefaultBudgetRecord],
    responses=ERROR_RESPONSES,
)
def get_default_budget(session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    return envelope(bonus_services.default_budget_record(session, settings.default_monthly_budget))


@router.put(
    "/budgets/default",
    summary="Update the default monthly technology budget",
    description="**Admin only.** Updates the fallback budget used by months without an explicit budget row.",
    tags=["Budgets"],
    response_model=SingleResponse[DefaultBudgetRecord],
    responses=ERROR_RESPONSES,
)
def put_default_budget(
    payload: DefaultBudgetUpdate, session: SessionDep, _user: Admin
) -> dict[str, Any]:
    return envelope(bonus_services.update_default_budget(session, payload.amount))


@router.put(
    "/budgets/{month}",
    summary="Set a monthly technology budget",
    description="**Admin only.** Creates or updates the explicit budget for a calendar month. Path `month` must use `YYYY-MM` and `amount` must be non-negative INR.",
    tags=["Budgets"],
    response_model=SingleResponse[BudgetRecord],
    responses=ERROR_RESPONSES,
)
def put_month_budget(
    month: str,
    payload: MonthlyBudgetUpdate,
    session: SessionDep,
    _user: Admin,
) -> dict[str, Any]:
    record = bonus_services.upsert_budget(session, month, payload.amount)
    return envelope({"month": record.month, "amount": f"{record.amount:.2f}", "source": "explicit"})


@router.get(
    "/budgets/current",
    summary="Get the current month budget",
    description="Returns the current IST month budget, using `app_settings.default_monthly_budget` or `DEFAULT_MONTHLY_BUDGET` when no explicit month row exists.",
    tags=["Budgets"],
    response_model=SingleResponse[BudgetRecord],
    responses=ERROR_RESPONSES,
)
def get_current_budget(session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    month = today_ist().replace(day=1)
    amount, source = bonus_services.budget_amount_for_month(
        session, month, settings.default_monthly_budget
    )
    return envelope({"month": month, "amount": f"{amount:.2f}", "source": source})


@router.get(
    "/budgets/comparison",
    summary="Compare current run-rate with monthly budgets",
    description="For each requested month, compares that month's budget with the **current** active subscription monthly-equivalent run-rate. This is a run-rate comparison, not historical billing.",
    tags=["Budgets"],
    response_model=SingleResponse[BudgetComparisonData],
    responses=ERROR_RESPONSES,
)
def get_budget_comparison(
    session: SessionDep,
    _user: CurrentUser,
    months: Annotated[int, Query(ge=1, le=60)] = 12,
) -> dict[str, Any]:
    values = bonus_services.budget_comparison(session, months, settings.default_monthly_budget)
    return envelope(
        {
            "months": values,
            "caption": "Current active subscription run-rate is repeated for each month; this is not historical billing.",
        }
    )


@router.get(
    "/recommendations",
    summary="Get cost optimization recommendations",
    description="Returns ranked deterministic rules based on active subscriptions, stale available assets, and current budget. Savings are estimates, and each subscription contributes at most one savings rule.",
    tags=["Dashboard"],
    response_model=RecommendationResponse,
    responses=ERROR_RESPONSES,
)
def get_cost_recommendations(session: SessionDep, _user: CurrentUser) -> dict[str, Any]:
    result = bonus_services.recommendations(session, settings.default_monthly_budget)
    caption = str(result.pop("caption"))
    return envelope(result, {"caption": caption})


@router.get(
    "/reminders/settings",
    summary="Get renewal reminder settings",
    description="**Admin only.** Returns the enabled flag, renewal lead days, and digest recipients. Defaults come from environment configuration until persisted in `app_settings`.",
    tags=["Reminders"],
    response_model=SingleResponse[ReminderSettings],
    responses=ERROR_RESPONSES,
)
def get_reminder_settings(session: SessionDep, _user: Admin) -> dict[str, Any]:
    return envelope(reminder_services.read_settings(session))


@router.put(
    "/reminders/settings",
    summary="Update renewal reminder settings",
    description="**Admin only.** Updates scheduled renewal digest settings. Lead days are `1..365` and recipient addresses are normalized before storage.",
    tags=["Reminders"],
    response_model=SingleResponse[ReminderSettings],
    responses=ERROR_RESPONSES,
)
def put_reminder_settings(
    payload: ReminderSettingsUpdate, session: SessionDep, _user: Admin
) -> dict[str, Any]:
    return envelope(
        reminder_services.update_settings(
            session,
            enabled=payload.reminder_enabled,
            lead_days=payload.reminder_lead_days,
            recipients=[str(item) for item in payload.reminder_recipients],
        )
    )


@router.post(
    "/reminders/test",
    summary="Send a reminder test email",
    description="**Manager/Admin.** Sends a test message to the signed-in user's current account email address.",
    tags=["Reminders"],
    response_model=SingleResponse[TestReminderResult],
    responses=ERROR_RESPONSES,
)
def post_reminder_test(session: SessionDep, _user: Manager) -> dict[str, Any]:
    reminder_services.send_test_email(_user.email)
    return envelope({"sent": True, "recipient": _user.email})


@router.post(
    "/reminders/run",
    summary="Run the renewal reminder digest job",
    description="**Admin only**, or callable by scheduled cron with `X-Cron-Secret` matching `CRON_SECRET`. The job is idempotent, groups due subscriptions into one digest per recipient, and serializes concurrent runs with a PostgreSQL advisory lock.",
    tags=["Reminders"],
    response_model=SingleResponse[ReminderRunResult],
    responses=ERROR_RESPONSES,
)
def post_reminder_run(
    session: SessionDep,
    authorization: Annotated[Any, Depends(bearer)],
    cron_secret: Annotated[str | None, Header(alias="X-Cron-Secret")] = None,
) -> dict[str, Any]:
    valid_cron = False
    if settings.cron_secret and cron_secret is not None:
        valid_cron = hmac.compare_digest(cron_secret, settings.cron_secret)
    if not valid_cron:
        user = get_current_user(authorization, session)
        if user.role != UserRole.ADMIN:
            raise ForbiddenError(
                "Only admins or the configured cron job can run reminders", code="insufficient_role"
            )
    return envelope(reminder_services.run_reminders(session))


@router.get(
    "/reminders/log",
    summary="List renewal reminder deliveries",
    description="**Manager/Admin.** Returns a paginated view of sent, failed, and skipped reminder digests, including retry error details.",
    tags=["Reminders"],
    response_model=ListResponse[ReminderLogItem],
    responses=ERROR_RESPONSES,
)
def get_reminder_log(
    session: SessionDep,
    _user: Manager,
    status: ReminderStatus | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
) -> dict[str, Any]:
    records, meta = reminder_services.reminder_logs(
        session, page=page, page_size=page_size, status=status
    )
    return envelope(records, meta)
