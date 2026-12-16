from datetime import date
from decimal import Decimal
from typing import Any

from sqlalchemy import Date, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from app.core.enums import AssetStatus
from app.core.errors import ValidationFailed
from app.core.money import to_money_str
from app.core.time import today_ist
from app.models import (
    AppSetting,
    Asset,
    AssetHistory,
    Employee,
    RenewalHistory,
    Subscription,
    TechnologyBudget,
    User,
)
from app.services.recommendations import build_recommendations
from app.services.subscription_calc import monthly_equivalent_sql_expression


def page_meta(total: int, page: int, page_size: int) -> dict[str, int]:
    return {
        "page": page,
        "page_size": page_size,
        "total": total,
        "total_pages": (total + page_size - 1) // page_size,
    }


def _check_date_range(from_date: date | None, to_date: date | None) -> None:
    if from_date and to_date and from_date > to_date:
        raise ValidationFailed(
            "Start date cannot be after end date",
            details=[{"field": "from_date", "message": "Start date must be before end date"}],
        )


def list_assignment_history(
    session: Session,
    *,
    employee_id: int | None,
    asset_id: int | None,
    action: str | None,
    from_date: date | None,
    to_date: date | None,
    page: int,
    page_size: int,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    _check_date_range(from_date, to_date)
    query = (
        select(AssetHistory, Asset, Employee, User)
        .join(Asset, Asset.id == AssetHistory.asset_id)
        .outerjoin(Employee, Employee.id == AssetHistory.employee_id)
        .outerjoin(User, User.id == AssetHistory.performed_by_user_id)
    )
    date_column: ColumnElement[date] = func.timezone("Asia/Kolkata", AssetHistory.occurred_at).cast(
        Date
    )
    conditions: list[Any] = []
    if employee_id is not None:
        conditions.append(AssetHistory.employee_id == employee_id)
    if asset_id is not None:
        conditions.append(AssetHistory.asset_id == asset_id)
    if action:
        conditions.append(AssetHistory.action == action)
    if from_date:
        conditions.append(date_column >= from_date)
    if to_date:
        conditions.append(date_column <= to_date)
    filtered = query.where(*conditions)
    total = int(
        session.scalar(select(func.count()).select_from(filtered.order_by(None).subquery())) or 0
    )
    rows = session.execute(
        filtered.order_by(AssetHistory.occurred_at.desc(), AssetHistory.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return (
        [
            {
                "id": history.id,
                "asset_id": history.asset_id,
                "asset_code": asset.asset_code,
                "asset_name": asset.asset_name,
                "employee_id": history.employee_id,
                "employee_name": employee.employee_name if employee else None,
                "action": history.action.value,
                "performed_by_user_id": history.performed_by_user_id,
                "performed_by_email": user.email if user else None,
                "note": history.note,
                "occurred_at": history.occurred_at,
            }
            for history, asset, employee, user in rows
        ],
        page_meta(total, page, page_size),
    )


def list_renewal_history(
    session: Session,
    *,
    subscription_id: int | None,
    from_date: date | None,
    to_date: date | None,
    page: int,
    page_size: int,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    _check_date_range(from_date, to_date)
    query = select(RenewalHistory, Subscription).join(
        Subscription, Subscription.id == RenewalHistory.subscription_id
    )
    date_column: ColumnElement[date] = func.timezone(
        "Asia/Kolkata", RenewalHistory.renewed_at
    ).cast(Date)
    conditions: list[Any] = []
    if subscription_id is not None:
        conditions.append(RenewalHistory.subscription_id == subscription_id)
    if from_date:
        conditions.append(date_column >= from_date)
    if to_date:
        conditions.append(date_column <= to_date)
    filtered = query.where(*conditions)
    total = int(
        session.scalar(select(func.count()).select_from(filtered.order_by(None).subquery())) or 0
    )
    rows = session.execute(
        filtered.order_by(RenewalHistory.renewed_at.desc(), RenewalHistory.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return (
        [
            {
                "id": history.id,
                "subscription_id": history.subscription_id,
                "subscription_name": subscription.subscription_name,
                "service_provider": subscription.service_provider,
                "previous_renewal_date": history.previous_renewal_date,
                "next_renewal_date": history.new_renewal_date,
                "billing_cycle": history.billing_cycle.value,
                "cost_at_renewal": f"{history.cost_at_renewal:.2f}",
                "performed_by_user_id": history.performed_by_user_id,
                "renewed_at": history.renewed_at,
            }
            for history, subscription in rows
        ],
        page_meta(total, page, page_size),
    )


def _read_default_budget(session: Session, configured: str) -> Decimal:
    setting = session.get(AppSetting, "default_monthly_budget")
    return Decimal(setting.value) if setting else Decimal(configured)


def default_budget_record(session: Session, configured: str) -> dict[str, str]:
    setting = session.get(AppSetting, "default_monthly_budget")
    return {
        "amount": to_money_str(Decimal(setting.value if setting else configured)),
        "source": "setting" if setting else "environment",
    }


def update_default_budget(session: Session, amount: Decimal) -> dict[str, str]:
    with session.begin():
        setting = session.get(AppSetting, "default_monthly_budget", with_for_update=True)
        if setting is None:
            setting = AppSetting(key="default_monthly_budget", value=to_money_str(amount))
            session.add(setting)
        else:
            setting.value = to_money_str(amount)
    return {"amount": setting.value, "source": "setting"}


def budget_amount_for_month(session: Session, month: date, configured: str) -> tuple[Decimal, str]:
    first = month.replace(day=1)
    record = session.scalar(select(TechnologyBudget).where(TechnologyBudget.month == first))
    if record:
        return Decimal(record.amount), "explicit"
    return _read_default_budget(session, configured), "default"


def list_budgets(session: Session, configured: str) -> list[dict[str, Any]]:
    records = session.scalars(
        select(TechnologyBudget).order_by(TechnologyBudget.month.desc())
    ).all()
    output = [
        {"month": record.month, "amount": to_money_str(record.amount), "source": "explicit"}
        for record in records
    ]
    if not records:
        current = today_ist().replace(day=1)
        amount, _source = budget_amount_for_month(session, current, configured)
        output.append({"month": current, "amount": to_money_str(amount), "source": "default"})
    return output


def upsert_budget(session: Session, month_text: str, amount: Decimal) -> TechnologyBudget:
    try:
        if len(month_text) != 7:
            raise ValueError
        month = date.fromisoformat(f"{month_text}-01")
    except ValueError:
        raise ValidationFailed(
            "Budget month must use YYYY-MM format",
            details=[{"field": "month", "message": "Enter a month as YYYY-MM"}],
        ) from None
    statement = (
        pg_insert(TechnologyBudget)
        .values(month=month, amount=amount)
        .on_conflict_do_update(index_elements=[TechnologyBudget.month], set_={"amount": amount})
        .returning(TechnologyBudget)
    )
    with session.begin():
        record = session.scalars(statement).one()
    return record


def budget_comparison(session: Session, months: int, configured: str) -> list[dict[str, Any]]:
    today = today_ist()
    current_month = today.replace(day=1)
    start_month_number = current_month.year * 12 + current_month.month - months + 1
    start_month = date((start_month_number - 1) // 12, (start_month_number - 1) % 12 + 1, 1)
    explicit = {
        record.month: Decimal(record.amount)
        for record in session.scalars(
            select(TechnologyBudget).where(
                TechnologyBudget.month >= start_month,
                TechnologyBudget.month <= current_month,
            )
        )
    }
    monthly_expression = monthly_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    run_rate = Decimal(
        session.scalar(
            select(func.coalesce(func.sum(monthly_expression), Decimal(0))).where(
                Subscription.subscription_status == "Active"
            )
        )
        or 0
    )
    fallback = _read_default_budget(session, configured)
    result: list[dict[str, Any]] = []
    for offset in range(months - 1, -1, -1):
        index = current_month.year * 12 + current_month.month - 1 - offset
        month = date(index // 12, index % 12 + 1, 1)
        budget = explicit.get(month, fallback)
        if budget == 0:
            percent = 0.0 if run_rate == 0 else 100.0
        else:
            percent = float(run_rate * Decimal(100) / budget)
        state = (
            "Within budget" if percent <= 90 else "Near limit" if percent <= 100 else "Over budget"
        )
        result.append(
            {
                "month": month,
                "budget": to_money_str(budget),
                "committed_monthly_equivalent": to_money_str(run_rate),
                "variance": to_money_str(run_rate - budget),
                "used_percent": round(percent, 2),
                "source": "explicit" if month in explicit else "default",
                "state": state,
            }
        )
    return result


def recommendations(session: Session, configured_budget: str) -> dict[str, Any]:
    subscriptions = list(session.scalars(select(Subscription).order_by(Subscription.id)).all())
    assets = list(
        session.scalars(
            select(Asset).where(Asset.asset_status == AssetStatus.AVAILABLE).order_by(Asset.id)
        ).all()
    )
    latest_rows = session.execute(
        select(AssetHistory.asset_id, func.max(AssetHistory.occurred_at))
        .where(AssetHistory.action == "unassigned")
        .group_by(AssetHistory.asset_id)
    ).all()
    latest_unassignment = {asset_id: occurred_at for asset_id, occurred_at in latest_rows}
    monthly_expression = monthly_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    monthly_run_rate = Decimal(
        session.scalar(
            select(func.coalesce(func.sum(monthly_expression), Decimal(0))).where(
                Subscription.subscription_status == "Active"
            )
        )
        or 0
    )
    current = today_ist().replace(day=1)
    budget, _source = budget_amount_for_month(session, current, configured_budget)
    return build_recommendations(
        subscriptions,
        assets,
        latest_unassignment,
        today=today_ist(),
        budget=budget,
        monthly_run_rate=monthly_run_rate,
    )
