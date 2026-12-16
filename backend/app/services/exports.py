import csv
import io
from collections.abc import Iterator, Sequence
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import Date, func, select
from sqlalchemy.orm import Session, joinedload
from sqlalchemy.sql.elements import ColumnElement

from app.core.enums import AssetStatus, EmployeeStatus, SubscriptionStatus
from app.core.query import ilike_search, safe_sort_column
from app.core.time import today_ist
from app.formatting import asset_data, money_string, subscription_data
from app.models import Asset, AssetHistory, Employee, RenewalHistory, Subscription, User
from app.services.subscription_calc import (
    monthly_equivalent_sql_expression,
    utilization_sql_expression,
)


def _row_bytes(values: Sequence[Any]) -> bytes:
    output = io.StringIO(newline="")
    writer = csv.writer(output, dialect="excel", lineterminator="\r\n")
    safe_values = []
    for value in values:
        cell = "" if value is None else str(value.value if hasattr(value, "value") else value)
        if cell.startswith(("=", "+", "-", "@", "\t", "\r")):
            cell = "'" + cell
        safe_values.append(cell)
    writer.writerow(safe_values)
    return output.getvalue().encode("utf-8")


def stream_csv(headers: Sequence[str], rows: Iterator[Sequence[Any]]) -> Iterator[bytes]:
    yield b"\xef\xbb\xbf"
    yield _row_bytes(headers)
    for row in rows:
        yield _row_bytes(row)


def employee_rows(
    session: Session,
    *,
    q: str,
    department: str | None,
    status: EmployeeStatus | None,
    sort: str,
    order: str,
) -> Iterator[Sequence[Any]]:
    query = select(Employee)
    if q:
        query = query.where(
            ilike_search((Employee.employee_name, Employee.employee_id, Employee.email), q)
        )
    if department:
        query = query.where(func.lower(Employee.department) == department.strip().lower())
    if status:
        query = query.where(Employee.employment_status == status)
    column = safe_sort_column(
        sort,
        {
            "employee_name": Employee.employee_name,
            "employee_id": Employee.employee_id,
            "department": Employee.department,
            "created_at": Employee.created_at,
        },
    )
    query = query.order_by(column.desc() if order == "desc" else column.asc(), Employee.id.asc())
    for employee in session.scalars(query.execution_options(yield_per=100)):
        yield (
            employee.employee_id,
            employee.employee_name,
            employee.email,
            employee.department,
            employee.employment_status,
        )


def asset_rows(
    session: Session,
    *,
    q: str,
    category: Any,
    status: AssetStatus | None,
    assigned_employee_id: str | None,
    warranty_expiring_within_days: int | None,
    sort: str,
    order: str,
) -> Iterator[Sequence[Any]]:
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
    column = safe_sort_column(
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
    query = query.order_by(column.desc() if order == "desc" else column.asc(), Asset.id.asc())
    for asset in session.scalars(query.execution_options(yield_per=100)):
        data = asset_data(asset)
        yield (
            data["asset_code"],
            data["asset_name"],
            data["asset_category"],
            data["brand"],
            data["model"],
            data["serial_number"],
            data["purchase_date"],
            data["purchase_price"],
            data["warranty_expiry_date"],
            data["asset_status"],
            asset.assigned_employee.employee_name if asset.assigned_employee else "",
        )


def subscription_rows(
    session: Session,
    *,
    q: str,
    category: Any,
    status: SubscriptionStatus | None,
    billing_cycle: Any,
    provider: str | None,
    low_utilization: bool | None,
    renewing_within_days: int | None,
    auto_renewal: bool | None,
    sort: str,
    order: str,
) -> Iterator[Sequence[Any]]:
    query = select(Subscription)
    if q:
        query = query.where(
            ilike_search((Subscription.subscription_name, Subscription.service_provider), q)
        )
    if category:
        query = query.where(Subscription.subscription_category == category)
    if status:
        query = query.where(Subscription.subscription_status == status)
    if billing_cycle:
        query = query.where(Subscription.billing_cycle == billing_cycle)
    if provider is not None:
        query = query.where(func.lower(Subscription.service_provider) == provider.strip().lower())
    if low_utilization is True:
        query = query.where(Subscription.used_licenses * 2 < Subscription.total_licenses)
    elif low_utilization is False:
        query = query.where(Subscription.used_licenses * 2 >= Subscription.total_licenses)
    if renewing_within_days is not None:
        today = today_ist()
        query = query.where(
            Subscription.subscription_status == SubscriptionStatus.ACTIVE,
            Subscription.next_renewal_date >= today,
            Subscription.next_renewal_date <= today + timedelta(days=renewing_within_days),
        )
    if auto_renewal is not None:
        query = query.where(Subscription.auto_renewal == auto_renewal)
    monthly_equivalent = monthly_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    sort_columns = {
        "subscription_name": Subscription.subscription_name,
        "service_provider": Subscription.service_provider,
        "subscription_cost": Subscription.subscription_cost,
        "monthly_equivalent": monthly_equivalent,
        "next_renewal_date": Subscription.next_renewal_date,
        "utilization": utilization_sql_expression(
            Subscription.total_licenses, Subscription.used_licenses
        ),
        "created_at": Subscription.created_at,
    }
    column = safe_sort_column(sort, sort_columns)
    query = query.order_by(
        column.desc() if order == "desc" else column.asc(), Subscription.id.asc()
    )
    for subscription in session.scalars(query.execution_options(yield_per=100)):
        data = subscription_data(subscription)
        yield (
            data["subscription_name"],
            data["service_provider"],
            data["subscription_category"],
            data["subscription_cost"],
            data["billing_cycle"],
            data["subscription_start_date"],
            data["next_renewal_date"],
            data["total_licenses"],
            data["used_licenses"],
            data["license_utilization_percent"],
            data["monthly_equivalent_cost"],
            data["annual_equivalent_cost"],
            data["subscription_status"],
            data["auto_renewal"],
        )


def _date_range_conditions(column: Any, from_date: date | None, to_date: date | None) -> list[Any]:
    conditions = []
    local_date: ColumnElement[date] = func.timezone("Asia/Kolkata", column).cast(Date)
    if from_date:
        conditions.append(local_date >= from_date)
    if to_date:
        conditions.append(local_date <= to_date)
    return conditions


def assignment_history_rows(
    session: Session,
    *,
    employee_id: int | None,
    asset_id: int | None,
    action: str | None,
    from_date: date | None,
    to_date: date | None,
) -> Iterator[Sequence[Any]]:
    query = (
        select(AssetHistory, Asset, Employee, User)
        .join(Asset, Asset.id == AssetHistory.asset_id)
        .outerjoin(Employee, Employee.id == AssetHistory.employee_id)
        .outerjoin(User, User.id == AssetHistory.performed_by_user_id)
    )
    conditions = _date_range_conditions(AssetHistory.occurred_at, from_date, to_date)
    if employee_id:
        conditions.append(AssetHistory.employee_id == employee_id)
    if asset_id:
        conditions.append(AssetHistory.asset_id == asset_id)
    if action:
        conditions.append(AssetHistory.action == action)
    query = query.where(*conditions).order_by(
        AssetHistory.occurred_at.desc(), AssetHistory.id.desc()
    )
    for history, asset, employee, user in session.execute(query.execution_options(yield_per=100)):
        yield (
            history.id,
            history.asset_id,
            asset.asset_code,
            asset.asset_name,
            history.employee_id,
            employee.employee_name if employee else "",
            history.action,
            history.performed_by_user_id,
            user.email if user else "",
            history.note,
            history.occurred_at,
        )


def renewal_history_rows(
    session: Session,
    *,
    subscription_id: int | None,
    from_date: date | None,
    to_date: date | None,
) -> Iterator[Sequence[Any]]:
    query = select(RenewalHistory, Subscription).join(
        Subscription, Subscription.id == RenewalHistory.subscription_id
    )
    conditions = _date_range_conditions(RenewalHistory.renewed_at, from_date, to_date)
    if subscription_id:
        conditions.append(RenewalHistory.subscription_id == subscription_id)
    query = query.where(*conditions).order_by(
        RenewalHistory.renewed_at.desc(), RenewalHistory.id.desc()
    )
    for history, subscription in session.execute(query.execution_options(yield_per=100)):
        yield (
            history.id,
            history.subscription_id,
            subscription.subscription_name,
            subscription.service_provider,
            history.previous_renewal_date,
            history.new_renewal_date,
            history.billing_cycle,
            money_string(Decimal(history.cost_at_renewal)),
            history.performed_by_user_id,
            history.renewed_at,
        )
