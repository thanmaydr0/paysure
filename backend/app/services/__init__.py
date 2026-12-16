import csv
import io
import smtplib
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from email.message import EmailMessage
from typing import Any, TypeVar

from fastapi import HTTPException
from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.dates import add_billing_cycle
from app.core.enums import (
    AssetCategory,
    AssetStatus,
    BillingCycle,
    SubscriptionCategory,
    SubscriptionStatus,
)
from app.core.errors import ConflictError, NotFoundError
from app.core.query import ilike_search, safe_sort_column
from app.core.time import today_ist
from app.formatting import asset_data, employee_data, money_string, subscription_data
from app.models import (
    AppSetting,
    Asset,
    AssetHistory,
    Employee,
    ReminderLog,
    RenewalHistory,
    Subscription,
    TechnologyBudget,
)
from app.schemas import (
    AssetCreate,
    AssetUpdate,
    EmployeeCreate,
    EmployeeUpdate,
    SubscriptionCreate,
    SubscriptionUpdate,
)
from app.services.dashboard import dashboard_expenses as dashboard_expenses
from app.services.dashboard import dashboard_summary as dashboard_summary
from app.services.dashboard import upcoming_renewals as upcoming_renewals
from app.services.dashboard import warranty_expiries as warranty_expiries
from app.services.subscription_calc import (
    annual_equivalent_sql_expression,
    estimated_unused_monthly_cost,
    is_low_utilization,
    monthly_equivalent_sql_expression,
    unused_license_count,
    unused_monthly_cost_sql_expression,
    utilization_sql_expression,
)

CENT = Decimal("0.01")


def error(status: int, code: str, message: str, field: str | None = None) -> HTTPException:
    details = [{"field": field, "message": message}] if field else []
    return HTTPException(
        status_code=status, detail={"code": code, "message": message, "details": details}
    )


T = TypeVar("T")


def _page(
    session: Session, query: Select[tuple[T]], page: int, page_size: int
) -> tuple[list[T], dict[str, int]]:
    total = session.scalar(select(func.count()).select_from(query.subquery())) or 0
    items = list(session.scalars(query.offset((page - 1) * page_size).limit(page_size)).all())
    return items, {
        "page": page,
        "page_size": page_size,
        "total": total,
        "total_pages": (total + page_size - 1) // page_size,
    }


def _sort(query: Select[Any], sort: str, order: str, allowed: dict[str, Any]) -> Select[Any]:
    column = allowed.get(sort)
    if column is None:
        raise error(422, "invalid_sort", "The requested sort field is not supported", "sort")
    return query.order_by(column.desc() if order == "desc" else column.asc())


def list_employees(
    session: Session,
    page: int,
    page_size: int,
    q: str,
    department: str | None,
    status: str | None,
    sort: str,
    order: str,
) -> tuple[list[Employee], dict[str, int]]:
    conditions = []
    if q:
        conditions.append(
            ilike_search((Employee.employee_name, Employee.employee_id, Employee.email), q)
        )
    if department:
        conditions.append(func.lower(Employee.department) == department.strip().lower())
    if status:
        conditions.append(Employee.employment_status == status)
    query = select(Employee).options(joinedload(Employee.assets)).where(*conditions)
    sort_column = safe_sort_column(
        sort,
        {
            "employee_name": Employee.employee_name,
            "employee_id": Employee.employee_id,
            "department": Employee.department,
            "created_at": Employee.created_at,
        },
    )
    query = query.order_by(
        sort_column.desc() if order == "desc" else sort_column.asc(), Employee.id.asc()
    )
    total = session.scalar(select(func.count(Employee.id)).where(*conditions)) or 0
    items = list(
        session.scalars(query.offset((page - 1) * page_size).limit(page_size)).unique().all()
    )
    return items, {
        "page": page,
        "page_size": page_size,
        "total": total,
        "total_pages": (total + page_size - 1) // page_size,
    }


def get_employee(session: Session, employee_id: int) -> Employee:
    employee = session.scalar(
        select(Employee).options(joinedload(Employee.assets)).where(Employee.id == employee_id)
    )
    if employee is None:
        raise NotFoundError(f"Employee {employee_id} was not found", code="employee_not_found")
    return employee


def get_employee_assigned_since(session: Session, employee_id: int) -> dict[int, Any]:
    rows = session.execute(
        select(AssetHistory.asset_id, func.max(AssetHistory.occurred_at))
        .join(Asset, Asset.id == AssetHistory.asset_id)
        .where(
            Asset.assigned_employee_id == employee_id,
            AssetHistory.employee_id == employee_id,
            AssetHistory.action == "assigned",
        )
        .group_by(AssetHistory.asset_id)
    ).all()
    return {asset_id: assigned_since for asset_id, assigned_since in rows}


def list_employee_departments(session: Session) -> list[str]:
    return list(
        session.scalars(select(Employee.department).distinct().order_by(Employee.department)).all()
    )


def _check_employee_uniqueness(
    session: Session,
    *,
    field: str,
    value: str,
    exclude_employee_id: int | None = None,
) -> None:
    column = Employee.employee_id if field == "employee_id" else Employee.email
    query = select(Employee.id).where(func.lower(column) == value.lower())
    if exclude_employee_id is not None:
        query = query.where(Employee.id != exclude_employee_id)
    if session.scalar(query) is not None:
        if field == "employee_id":
            message = "An employee with this employee ID already exists"
        else:
            message = "An employee with this email already exists"
        raise ConflictError(
            message,
            code="uniqueness_conflict",
            details=[{"field": field, "message": message}],
        )


def create_employee(session: Session, data: EmployeeCreate) -> Employee:
    with session.begin():
        values = data.model_dump()
        values["email"] = str(values["email"]).strip()
        _check_employee_uniqueness(session, field="employee_id", value=values["employee_id"])
        _check_employee_uniqueness(session, field="email", value=values["email"])
        employee = Employee(**values)
        session.add(employee)
        session.flush()
    return get_employee(session, employee.id)


def update_employee(session: Session, employee_id: int, data: EmployeeUpdate) -> Employee:
    with session.begin():
        employee = session.scalar(
            select(Employee).where(Employee.id == employee_id).with_for_update()
        )
        if employee is None:
            raise NotFoundError(f"Employee {employee_id} was not found", code="employee_not_found")
        changes = data.model_dump(exclude_unset=True)
        for field in ("employee_id", "email"):
            value = changes.get(field)
            if value is not None:
                normalized = str(value).strip()
                changes[field] = normalized
                _check_employee_uniqueness(
                    session,
                    field=field,
                    value=normalized,
                    exclude_employee_id=employee_id,
                )
        if changes.get("employment_status") == "Inactive":
            assets = list(
                session.scalars(
                    select(Asset)
                    .where(Asset.assigned_employee_id == employee_id)
                    .order_by(Asset.asset_code)
                ).all()
            )
            if assets:
                identifiers = ", ".join(asset.asset_code for asset in assets)
                message = f"Employee cannot be made inactive while holding assets: {identifiers}"
                raise ConflictError(
                    message,
                    code="employee_has_assigned_assets",
                    details=[{"field": "employment_status", "message": message}],
                )
        for field, value in changes.items():
            setattr(employee, field, value)
    return get_employee(session, employee_id)


def list_assets(
    session: Session,
    page: int,
    page_size: int,
    q: str,
    category: str | None,
    status: str | None,
    assigned_employee_id: str | None,
    warranty_expiring_within_days: int | None,
    sort: str,
    order: str,
) -> tuple[list[Asset], dict[str, int]]:
    query = select(Asset).options(joinedload(Asset.assigned_employee))
    if q:
        query = query.where(
            ilike_search((Asset.asset_name, Asset.asset_code, Asset.serial_number), q)
        )
    if category:
        query = query.where(Asset.asset_category == category)
    if status:
        query = query.where(Asset.asset_status == status)
    if assigned_employee_id == "unassigned":
        query = query.where(Asset.assigned_employee_id.is_(None))
    elif assigned_employee_id is not None:
        query = query.where(Asset.assigned_employee_id == int(assigned_employee_id))
    if warranty_expiring_within_days is not None:
        today = today_ist()
        window_days = min(warranty_expiring_within_days, (date.max - today).days)
        query = query.where(
            Asset.warranty_expiry_date.between(today, today + timedelta(days=window_days))
        )
    sort_column = safe_sort_column(
        sort,
        {
            "purchase_price": Asset.purchase_price,
            "purchase_date": Asset.purchase_date,
            "asset_name": Asset.asset_name,
            "asset_code": Asset.asset_code,
            "warranty_expiry_date": Asset.warranty_expiry_date,
            "created_at": Asset.created_at,
        },
    )
    ordered = sort_column.desc() if order == "desc" else sort_column.asc()
    query = query.order_by(ordered, Asset.id.asc())
    total = session.scalar(select(func.count()).select_from(query.order_by(None).subquery())) or 0
    items = list(
        session.scalars(query.offset((page - 1) * page_size).limit(page_size)).unique().all()
    )
    return items, {
        "page": page,
        "page_size": page_size,
        "total": total,
        "total_pages": (total + page_size - 1) // page_size,
    }


def get_asset(session: Session, asset_id: int, lock: bool = False) -> Asset:
    query = select(Asset).options(joinedload(Asset.assigned_employee)).where(Asset.id == asset_id)
    if lock:
        query = query.with_for_update()
    asset = session.scalar(query)
    if asset is None:
        raise error(404, "asset_not_found", f"Asset {asset_id} was not found")
    return asset


def create_asset(session: Session, data: AssetCreate) -> Asset:
    with session.begin():
        asset = Asset(
            **data.model_dump(),
            asset_status=AssetStatus.AVAILABLE,
            assigned_employee_id=None,
        )
        session.add(asset)
        session.flush()
    return get_asset(session, asset.id)


def update_asset(
    session: Session, asset_id: int, data: AssetUpdate, performed_by_user_id: int
) -> Asset:
    with session.begin():
        asset = session.scalar(select(Asset).where(Asset.id == asset_id).with_for_update())
        if asset is None:
            raise error(404, "asset_not_found", f"Asset {asset_id} was not found")
        changes = data.model_dump(exclude_unset=True)
        target_status = changes.get("asset_status")
        if target_status == AssetStatus.ASSIGNED:
            raise error(
                409,
                "use_assign_endpoint",
                "Use the assign action to set an asset as Assigned",
                "asset_status",
            )
        purchase_date = changes.get("purchase_date", asset.purchase_date)
        warranty_expiry_date = changes.get("warranty_expiry_date", asset.warranty_expiry_date)
        if purchase_date > today_ist():
            raise error(
                422,
                "invalid_purchase_date",
                "Purchase date cannot be in the future",
                "purchase_date",
            )
        if warranty_expiry_date < purchase_date:
            raise error(
                422,
                "invalid_warranty_date",
                "Warranty expiry date cannot be earlier than the purchase date",
                "warranty_expiry_date",
            )
        if asset.assigned_employee_id is not None and target_status in {
            AssetStatus.AVAILABLE,
            AssetStatus.UNDER_MAINTENANCE,
            AssetStatus.RETIRED,
        }:
            old_employee = asset.assigned_employee_id
            asset.assigned_employee_id = None
            asset.asset_status = target_status
            session.add(
                AssetHistory(
                    asset_id=asset.id,
                    action="unassigned",
                    employee_id=old_employee,
                    note="Automatically unassigned during status change",
                    performed_by_user_id=performed_by_user_id,
                )
            )
            changes.pop("asset_status", None)
        for field, value in changes.items():
            setattr(asset, field, value)
    return get_asset(session, asset_id)


def assign_asset(
    session: Session,
    asset_id: int,
    employee_id: int,
    note: str,
    performed_by_user_id: int,
) -> Asset:
    with session.begin():
        asset = session.scalar(select(Asset).where(Asset.id == asset_id).with_for_update())
        if asset is None:
            raise error(404, "asset_not_found", f"Asset {asset_id} was not found")
        if asset.asset_status == AssetStatus.UNDER_MAINTENANCE:
            raise error(
                409,
                "asset_unavailable",
                "Asset is Under Maintenance and cannot be assigned",
                "asset_status",
            )
        if asset.asset_status == AssetStatus.RETIRED:
            raise error(
                409, "asset_unavailable", "Asset is Retired and cannot be assigned", "asset_status"
            )
        if asset.asset_status == AssetStatus.ASSIGNED or asset.assigned_employee_id is not None:
            assigned_employee = session.get(Employee, asset.assigned_employee_id)
            assigned_name = assigned_employee.employee_name if assigned_employee else "an employee"
            raise error(
                409,
                "asset_unavailable",
                f"Asset is already assigned to {assigned_name}",
                "asset_status",
            )
        employee = session.scalar(
            select(Employee).where(Employee.id == employee_id).with_for_update()
        )
        if employee is None:
            raise error(404, "employee_not_found", f"Employee {employee_id} was not found")
        if employee.employment_status != "Active":
            raise error(
                409,
                "employee_inactive",
                "Inactive employees cannot receive assets",
                "employee_id",
            )
        asset.assigned_employee_id = employee_id
        asset.asset_status = AssetStatus.ASSIGNED
        session.add(
            AssetHistory(
                asset_id=asset.id,
                action="assigned",
                employee_id=employee_id,
                performed_by_user_id=performed_by_user_id,
                note=note.strip() or f"Assigned to employee {employee_id}",
            )
        )
    return get_asset(session, asset_id)


def unassign_asset(session: Session, asset_id: int, note: str, performed_by_user_id: int) -> Asset:
    with session.begin():
        asset = session.scalar(select(Asset).where(Asset.id == asset_id).with_for_update())
        if asset is None:
            raise error(404, "asset_not_found", f"Asset {asset_id} was not found")
        if asset.asset_status != AssetStatus.ASSIGNED or asset.assigned_employee_id is None:
            raise error(
                409, "asset_not_assigned", "Asset is not currently assigned", "asset_status"
            )
        employee_id = asset.assigned_employee_id
        asset.assigned_employee_id = None
        asset.asset_status = AssetStatus.AVAILABLE
        session.add(
            AssetHistory(
                asset_id=asset.id,
                action="unassigned",
                employee_id=employee_id,
                performed_by_user_id=performed_by_user_id,
                note=note.strip() or f"Unassigned from employee {employee_id}",
            )
        )
    return get_asset(session, asset_id)


def _subscription_filter_conditions(
    q: str,
    category: str | None,
    status: str | None,
    billing_cycle: str | None,
    provider: str | None,
    low_utilization: bool | None,
    renewing_within_days: int | None,
    auto_renewal: bool | None,
) -> list[Any]:
    conditions: list[Any] = []
    if q:
        like = f"%{q}%"
        conditions.append(
            or_(
                Subscription.subscription_name.ilike(like),
                Subscription.service_provider.ilike(like),
            )
        )
    if category:
        conditions.append(Subscription.subscription_category == category)
    if status:
        conditions.append(Subscription.subscription_status == status)
    if billing_cycle:
        conditions.append(Subscription.billing_cycle == billing_cycle)
    if provider is not None:
        conditions.append(func.lower(Subscription.service_provider) == provider.strip().lower())
    low_usage_clause = Subscription.used_licenses * 2 < Subscription.total_licenses
    if low_utilization is True:
        conditions.append(low_usage_clause)
    elif low_utilization is False:
        conditions.append(~low_usage_clause)
    if renewing_within_days is not None:
        today = today_ist()
        conditions.extend(
            (
                Subscription.subscription_status == SubscriptionStatus.ACTIVE,
                Subscription.next_renewal_date >= today,
                Subscription.next_renewal_date <= today + timedelta(days=renewing_within_days),
            )
        )
    if auto_renewal is not None:
        conditions.append(Subscription.auto_renewal == auto_renewal)
    return conditions


def list_subscriptions(
    session: Session,
    page: int,
    page_size: int,
    q: str,
    category: str | None,
    status: str | None,
    billing_cycle: str | None,
    provider: str | None,
    low_utilization: bool | None,
    renewing_within_days: int | None,
    auto_renewal: bool | None,
    sort: str,
    order: str,
) -> tuple[list[Subscription], dict[str, int]]:
    conditions = _subscription_filter_conditions(
        q,
        category,
        status,
        billing_cycle,
        provider,
        low_utilization,
        renewing_within_days,
        auto_renewal,
    )
    query = select(Subscription).where(*conditions)
    query = _sort(
        query,
        sort,
        order,
        {
            "subscription_name": Subscription.subscription_name,
            "service_provider": Subscription.service_provider,
            "subscription_cost": Subscription.subscription_cost,
            "monthly_equivalent": monthly_equivalent_sql_expression(
                Subscription.subscription_cost, Subscription.billing_cycle
            ),
            "next_renewal_date": Subscription.next_renewal_date,
            "utilization": utilization_sql_expression(
                Subscription.total_licenses, Subscription.used_licenses
            ),
            "created_at": Subscription.created_at,
        },
    )
    return _page(session, query.order_by(Subscription.id), page, page_size)


def get_subscription(session: Session, subscription_id: int) -> Subscription:
    subscription = session.get(Subscription, subscription_id)
    if subscription is None:
        raise error(404, "subscription_not_found", f"Subscription {subscription_id} was not found")
    return subscription


def get_subscription_with_history(
    session: Session, subscription_id: int
) -> tuple[Subscription, list[RenewalHistory]]:
    subscription = get_subscription(session, subscription_id)
    history = list(
        session.scalars(
            select(RenewalHistory)
            .where(RenewalHistory.subscription_id == subscription_id)
            .order_by(RenewalHistory.renewed_at.desc(), RenewalHistory.id.desc())
            .limit(20)
        ).all()
    )
    return subscription, history


def create_subscription(session: Session, data: SubscriptionCreate) -> Subscription:
    with session.begin():
        subscription = Subscription(**data.model_dump())
        session.add(subscription)
        session.flush()
    return get_subscription(session, subscription.id)


def update_subscription(
    session: Session, subscription_id: int, data: SubscriptionUpdate
) -> Subscription:
    with session.begin():
        subscription = session.scalar(
            select(Subscription).where(Subscription.id == subscription_id).with_for_update()
        )
        if subscription is None:
            raise error(
                404, "subscription_not_found", f"Subscription {subscription_id} was not found"
            )
        changes = data.model_dump(exclude_unset=True)
        values = {
            **{
                column: getattr(subscription, column)
                for column in (
                    "total_licenses",
                    "used_licenses",
                    "subscription_start_date",
                    "next_renewal_date",
                )
            },
            **changes,
        }
        if values["used_licenses"] > values["total_licenses"]:
            raise error(
                422,
                "invalid_license_usage",
                "Used licenses cannot exceed purchased licenses",
                "used_licenses",
            )
        if values["next_renewal_date"] < values["subscription_start_date"]:
            raise error(
                422,
                "invalid_renewal_date",
                "Next renewal date cannot be earlier than the subscription start date",
                "next_renewal_date",
            )
        for field, value in changes.items():
            setattr(subscription, field, value)
    return get_subscription(session, subscription_id)


def renew_subscription(
    session: Session,
    subscription_id: int,
    performed_by_user_id: int,
    idempotency_key: str | None = None,
) -> tuple[Subscription, RenewalHistory]:
    with session.begin():
        subscription = session.scalar(
            select(Subscription).where(Subscription.id == subscription_id).with_for_update()
        )
        if subscription is None:
            raise error(
                404, "subscription_not_found", f"Subscription {subscription_id} was not found"
            )
        existing_history = None
        if idempotency_key is not None:
            existing_history = session.scalar(
                select(RenewalHistory).where(RenewalHistory.idempotency_key == idempotency_key)
            )
            if existing_history is not None:
                if existing_history.subscription_id != subscription_id:
                    raise error(
                        409,
                        "idempotency_key_conflict",
                        "This idempotency key was already used for a different subscription",
                    )
                return subscription, existing_history
        if subscription.subscription_status != "Active":
            raise error(409, "subscription_not_active", "Only active subscriptions can be renewed")
        previous = subscription.next_renewal_date
        next_date = add_billing_cycle(previous, subscription.billing_cycle)
        subscription.next_renewal_date = next_date
        history = RenewalHistory(
            subscription_id=subscription.id,
            previous_renewal_date=previous,
            new_renewal_date=next_date,
            billing_cycle=subscription.billing_cycle,
            cost_at_renewal=subscription.subscription_cost,
            performed_by_user_id=performed_by_user_id,
            idempotency_key=idempotency_key,
        )
        session.add(history)
        session.flush()
    return get_subscription(session, subscription_id), history


def subscription_metadata(session: Session) -> dict[str, list[str]]:
    providers = list(
        session.scalars(
            select(Subscription.service_provider).distinct().order_by(Subscription.service_provider)
        ).all()
    )
    return {
        "categories": [category.value for category in SubscriptionCategory],
        "cycles": [cycle.value for cycle in BillingCycle],
        "statuses": [status.value for status in SubscriptionStatus],
        "providers": providers,
    }


def subscription_totals(
    session: Session,
    q: str,
    category: str | None,
    status: str | None,
    billing_cycle: str | None,
    provider: str | None,
    low_utilization: bool | None,
    renewing_within_days: int | None,
    auto_renewal: bool | None,
) -> dict[str, Any]:
    conditions = _subscription_filter_conditions(
        q,
        category,
        status,
        billing_cycle,
        provider,
        low_utilization,
        renewing_within_days,
        auto_renewal,
    )
    conditions.append(Subscription.subscription_status == SubscriptionStatus.ACTIVE)
    monthly = monthly_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    annual = annual_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    result = session.execute(
        select(
            func.count(Subscription.id),
            func.coalesce(func.sum(monthly), Decimal(0)),
            func.coalesce(func.sum(annual), Decimal(0)),
        ).where(*conditions)
    ).one()
    return {
        "active_count": int(result[0]),
        "monthly_total": _round_total(Decimal(result[1])),
        "annual_total": _round_total(Decimal(result[2])),
    }


def _round_total(value: Decimal) -> str:
    return money_string(value.quantize(CENT, rounding=ROUND_HALF_UP))


def _subscription_cost_totals(session: Session) -> tuple[int, Decimal, Decimal, int, Decimal]:
    monthly = monthly_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    annual = annual_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    unused_cost = unused_monthly_cost_sql_expression(
        Subscription.subscription_cost,
        Subscription.billing_cycle,
        Subscription.total_licenses,
        Subscription.used_licenses,
    )
    active_filter = Subscription.subscription_status == SubscriptionStatus.ACTIVE
    result = session.execute(
        select(
            func.count(Subscription.id),
            func.coalesce(func.sum(monthly), Decimal(0)),
            func.coalesce(func.sum(annual), Decimal(0)),
            func.coalesce(func.sum(Subscription.total_licenses - Subscription.used_licenses), 0),
            func.coalesce(func.sum(unused_cost), Decimal(0)),
        ).where(active_filter)
    ).one()
    return (
        int(result[0]),
        Decimal(result[1]),
        Decimal(result[2]),
        int(result[3]),
        Decimal(result[4]),
    )


def recommendations(session: Session) -> list[dict[str, Any]]:
    active = list(
        session.scalars(
            select(Subscription).where(Subscription.subscription_status == "Active")
        ).all()
    )
    results: list[dict[str, Any]] = []
    for item in active:
        unused = unused_license_count(item.total_licenses, item.used_licenses)
        if is_low_utilization(item.total_licenses, item.used_licenses):
            monthly = estimated_unused_monthly_cost(
                item.subscription_cost,
                item.billing_cycle,
                item.total_licenses,
                item.used_licenses,
                item.subscription_status,
            )
            results.append(
                {
                    "type": "low_utilization",
                    "subscription_id": item.id,
                    "subscription_name": item.subscription_name,
                    "message": f"{unused} of {item.total_licenses} licenses are unused; review the license count.",
                    "estimated_monthly_unused_cost": _round_total(monthly),
                }
            )
    return results


def update_budget(session: Session, monthly_amount: Decimal) -> TechnologyBudget:
    current_month = today_ist().replace(day=1)
    with session.begin():
        budget = session.scalar(
            select(TechnologyBudget)
            .where(TechnologyBudget.month == current_month)
            .with_for_update()
        )
        if budget is None:
            budget = TechnologyBudget(month=current_month, amount=monthly_amount)
            session.add(budget)
        else:
            budget.amount = monthly_amount
    return budget


def export_csv(records: list[Any], headers: list[tuple[str, str]], serializer: Any) -> str:
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow([label for _, label in headers])
    for record in records:
        values = serializer(record)
        writer.writerow([values[key] for key, _ in headers])
    return output.getvalue()


def send_renewal_reminders(session: Session, recipient: str) -> dict[str, int]:
    if not settings.smtp_host or not settings.smtp_from:
        raise error(
            503,
            "email_not_configured",
            "Email reminders are unavailable until SMTP settings are configured",
        )
    today = today_ist()
    lead_days = max(settings.reminder_lead_days, default=30)
    window = today + timedelta(days=lead_days)
    items = list(
        session.scalars(
            select(Subscription).where(
                Subscription.subscription_status == "Active",
                Subscription.next_renewal_date >= today_ist(),
                Subscription.next_renewal_date <= window,
            )
        ).all()
    )
    sent = 0
    for item in items:
        already_sent = session.scalar(
            select(ReminderLog.id).where(
                ReminderLog.subscription_id == item.id,
                ReminderLog.renewal_date == item.next_renewal_date,
                ReminderLog.days_before == lead_days,
                ReminderLog.recipient == recipient,
                ReminderLog.status == "sent",
            )
        )
        if already_sent is not None:
            continue
        message = EmailMessage()
        message["Subject"] = f"Upcoming renewal: {item.subscription_name}"
        message["From"] = settings.smtp_from
        message["To"] = recipient
        message.set_content(
            f"{item.subscription_name} ({item.service_provider}) renews on {item.next_renewal_date.isoformat()}."
        )
        try:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                if settings.smtp_use_tls:
                    server.starttls()
                if settings.smtp_username:
                    server.login(settings.smtp_username, settings.smtp_password)
                server.send_message(message)
        except (OSError, smtplib.SMTPException) as exc:
            session.add(
                ReminderLog(
                    subscription_id=item.id,
                    renewal_date=item.next_renewal_date,
                    days_before=lead_days,
                    recipient=recipient,
                    status="failed",
                    error=type(exc).__name__,
                )
            )
            session.commit()
            continue
        session.add(
            ReminderLog(
                subscription_id=item.id,
                renewal_date=item.next_renewal_date,
                days_before=lead_days,
                recipient=recipient,
                status="sent",
            )
        )
        session.commit()
        sent += 1
    return {"sent": sent}


def list_employee_assets(session: Session, employee_id: int) -> list[Asset]:
    get_employee(session, employee_id)
    return list(
        session.scalars(
            select(Asset)
            .options(joinedload(Asset.assigned_employee))
            .where(Asset.assigned_employee_id == employee_id)
            .order_by(Asset.asset_code)
        )
        .unique()
        .all()
    )


def list_asset_history(session: Session, asset_id: int) -> list[AssetHistory]:
    get_asset(session, asset_id)
    return list(
        session.scalars(
            select(AssetHistory)
            .where(AssetHistory.asset_id == asset_id)
            .order_by(AssetHistory.occurred_at.desc(), AssetHistory.id.desc())
            .limit(20)
        ).all()
    )


def asset_metadata() -> dict[str, list[str]]:
    return {
        "categories": [category.value for category in AssetCategory],
        "statuses": [status.value for status in AssetStatus],
    }


def list_renewal_history(session: Session, subscription_id: int) -> list[RenewalHistory]:
    get_subscription(session, subscription_id)
    return list(
        session.scalars(
            select(RenewalHistory)
            .where(RenewalHistory.subscription_id == subscription_id)
            .order_by(RenewalHistory.renewed_at.desc())
        ).all()
    )


def get_budget(session: Session) -> Decimal:
    current_month = today_ist().replace(day=1)
    record = session.scalar(select(TechnologyBudget).where(TechnologyBudget.month == current_month))
    if record is not None:
        return record.amount
    fallback = session.get(AppSetting, "default_monthly_budget")
    return Decimal(fallback.value) if fallback else Decimal(settings.default_monthly_budget)


def employee_export(session: Session) -> str:
    records = list(session.scalars(select(Employee).order_by(Employee.employee_name)).all())
    headers = [
        ("employee_id", "Employee ID"),
        ("employee_name", "Name"),
        ("email", "Email"),
        ("department", "Department"),
        ("employment_status", "Status"),
    ]
    return export_csv(records, headers, employee_data)


def asset_export(session: Session) -> str:
    records = list(
        session.scalars(
            select(Asset).options(joinedload(Asset.assigned_employee)).order_by(Asset.asset_code)
        )
        .unique()
        .all()
    )
    headers = [
        ("asset_code", "Asset ID"),
        ("asset_name", "Name"),
        ("asset_category", "Category"),
        ("brand", "Brand"),
        ("purchase_price", "Purchase Price INR"),
        ("assigned_employee", "Assigned Employee"),
        ("warranty_expiry_date", "Warranty Expiry"),
        ("asset_status", "Status"),
    ]
    return export_csv(
        records,
        headers,
        lambda asset: {
            **asset_data(asset),
            "assigned_employee": (
                asset.assigned_employee.employee_name if asset.assigned_employee else ""
            ),
        },
    )


def subscription_export(session: Session) -> str:
    records = list(
        session.scalars(select(Subscription).order_by(Subscription.subscription_name)).all()
    )
    headers = [
        ("subscription_name", "Name"),
        ("service_provider", "Provider"),
        ("subscription_category", "Category"),
        ("subscription_cost", "Cost INR"),
        ("billing_cycle", "Billing Cycle"),
        ("next_renewal_date", "Next Renewal"),
        ("license_utilization_percent", "License Utilization %"),
        ("subscription_status", "Status"),
    ]
    return export_csv(records, headers, subscription_data)
