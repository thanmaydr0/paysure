from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from sqlalchemy import Numeric, and_, case, func, literal, or_, select
from sqlalchemy.engine import Row
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.enums import AssetCategory, AssetStatus, SubscriptionStatus
from app.core.money import to_money_str
from app.core.time import now_ist, today_ist
from app.formatting import asset_data, money_string
from app.models import Asset, Subscription
from app.services.bonus import budget_amount_for_month, budget_comparison
from app.services.subscription_calc import (
    annual_equivalent_sql_expression,
    monthly_equivalent_sql_expression,
    unused_monthly_cost_sql_expression,
    utilization_sql_expression,
)

ZERO = Decimal(0)
CENT = Decimal("0.01")


def _summary_asset_values(today: date, window_end: date, session: Session) -> Row[Any]:
    purchase_value = func.coalesce(func.sum(Asset.purchase_price), ZERO)
    purchase_value_excluding_retired = func.coalesce(
        func.sum(
            case(
                (Asset.asset_status != AssetStatus.RETIRED, Asset.purchase_price),
                else_=literal(ZERO, Numeric(12, 2)),
            )
        ),
        ZERO,
    )
    return session.execute(
        select(
            func.count(Asset.id),
            func.count(Asset.id).filter(Asset.asset_status == AssetStatus.ASSIGNED),
            func.count(Asset.id).filter(Asset.asset_status == AssetStatus.AVAILABLE),
            func.count(Asset.id).filter(Asset.asset_status == AssetStatus.UNDER_MAINTENANCE),
            func.count(Asset.id).filter(Asset.asset_status == AssetStatus.RETIRED),
            purchase_value,
            purchase_value_excluding_retired,
            func.count(Asset.id).filter(
                and_(
                    Asset.asset_status != AssetStatus.RETIRED,
                    Asset.warranty_expiry_date >= today,
                    Asset.warranty_expiry_date <= window_end,
                )
            ),
        )
    ).one()


def _summary_subscription_values(today: date, window_end: date, session: Session) -> Row[Any]:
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
    due_window = and_(
        Subscription.next_renewal_date >= today,
        Subscription.next_renewal_date <= window_end,
    )
    return session.execute(
        select(
            func.count(Subscription.id),
            func.coalesce(func.sum(monthly), ZERO),
            func.coalesce(func.sum(annual), ZERO),
            func.coalesce(func.sum(Subscription.total_licenses - Subscription.used_licenses), 0),
            func.coalesce(func.sum(unused_cost), ZERO),
            func.count(Subscription.id).filter(due_window),
            func.count(Subscription.id).filter(Subscription.next_renewal_date < today),
            func.count(Subscription.id).filter(
                Subscription.used_licenses * 2 < Subscription.total_licenses
            ),
        ).where(Subscription.subscription_status == SubscriptionStatus.ACTIVE)
    ).one()


def dashboard_summary(session: Session) -> dict[str, Any]:
    today = today_ist()
    window_end = today + timedelta(days=30)
    assets = _summary_asset_values(today, window_end, session)
    subscriptions = _summary_subscription_values(today, window_end, session)
    month = today.replace(day=1)
    budget_amount, _budget_source = budget_amount_for_month(
        session, month, settings.default_monthly_budget
    )

    monthly_total = Decimal(subscriptions[1])
    annual_total = Decimal(subscriptions[2])
    unused_license_cost = Decimal(subscriptions[4])
    budget_remaining: str | None = None
    budget_used_percent: float | None = None
    budget_remaining = to_money_str(budget_amount - monthly_total)
    if budget_amount > ZERO:
        budget_used_percent = float(
            (monthly_total * Decimal(100) / budget_amount).quantize(CENT, rounding=ROUND_HALF_UP)
        )
    else:
        budget_used_percent = 100.0 if monthly_total > ZERO else 0.0

    return {
        "total_assets": int(assets[0]),
        "assigned_assets": int(assets[1]),
        "available_assets": int(assets[2]),
        "assets_under_maintenance": int(assets[3]),
        "retired_assets": int(assets[4]),
        "total_asset_purchase_value": to_money_str(Decimal(assets[5])),
        "purchase_value_excluding_retired": to_money_str(Decimal(assets[6])),
        "active_subscriptions": int(subscriptions[0]),
        "monthly_subscription_expense": to_money_str(monthly_total),
        "annual_subscription_expense": to_money_str(annual_total),
        "subscriptions_renewing_within_30_days": int(subscriptions[5]),
        "overdue_subscription_renewals": int(subscriptions[6]),
        "assets_warranty_expiring_within_30_days": int(assets[7]),
        "total_unused_licenses": int(subscriptions[3]),
        "monthly_unused_license_cost": to_money_str(unused_license_cost),
        "low_utilization_subscriptions": int(subscriptions[7]),
        "generated_at": now_ist().isoformat(),
        "as_of_date": today.isoformat(),
        "budget_month_amount": to_money_str(budget_amount),
        "budget_remaining": budget_remaining,
        "budget_used_percent": budget_used_percent,
    }


def _rounded_series(
    rows: list[dict[str, Any]], monthly_total: Decimal, annual_total: Decimal, label_key: str
) -> list[dict[str, Any]]:
    for amount_key, target in (
        ("monthly_cost", to_money_str(monthly_total)),
        ("annual_cost", to_money_str(annual_total)),
    ):
        if rows:
            current_total = sum((Decimal(str(row[amount_key])) for row in rows), ZERO)
            adjustment = Decimal(target) - current_total
            if adjustment:
                rows[0][amount_key] = to_money_str(Decimal(str(rows[0][amount_key])) + adjustment)
    rows.sort(key=lambda row: (-Decimal(str(row["monthly_cost"])), str(row[label_key])))
    return rows


def _provider_series(session: Session) -> list[dict[str, Any]]:
    monthly = monthly_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    annual = annual_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    provider_totals = (
        select(
            Subscription.service_provider.label("provider"),
            func.sum(monthly).label("monthly_cost"),
            func.sum(annual).label("annual_cost"),
            func.count(Subscription.id).label("subscription_count"),
        )
        .where(Subscription.subscription_status == SubscriptionStatus.ACTIVE)
        .group_by(Subscription.service_provider)
        .cte("provider_totals")
    )
    provider_rank = (
        func.row_number()
        .over(
            order_by=(
                provider_totals.c.monthly_cost.desc(),
                provider_totals.c.provider.asc(),
            )
        )
        .label("provider_rank")
    )
    provider_count = func.count().over().label("provider_count")
    ranked = select(provider_totals, provider_rank, provider_count).cte("ranked_providers")
    provider_label = case(
        (ranked.c.provider_count <= 8, ranked.c.provider),
        (ranked.c.provider_rank <= 7, ranked.c.provider),
        else_=literal("Other"),
    ).label("provider")
    result = session.execute(
        select(
            provider_label,
            func.sum(ranked.c.monthly_cost).label("monthly_cost"),
            func.sum(ranked.c.annual_cost).label("annual_cost"),
            func.sum(ranked.c.subscription_count).label("subscription_count"),
        )
        .group_by(provider_label)
        .order_by(
            case((provider_label == "Other", 1), else_=0),
            func.sum(ranked.c.monthly_cost).desc(),
            provider_label.asc(),
        )
    ).all()
    return [
        {
            "provider": row[0],
            "monthly_cost": to_money_str(Decimal(row[1])),
            "annual_cost": to_money_str(Decimal(row[2])),
            "subscription_count": int(row[3]),
        }
        for row in result
    ]


def _asset_distribution_by_category(session: Session) -> list[dict[str, Any]]:
    result = session.execute(
        select(
            Asset.asset_category,
            func.count(Asset.id),
            func.coalesce(func.sum(Asset.purchase_price), ZERO),
        ).group_by(Asset.asset_category)
    ).all()
    category_totals = {row[0].value: (int(row[1]), Decimal(row[2])) for row in result}
    return [
        {
            "label": category.value,
            "count": category_totals.get(category.value, (0, ZERO))[0],
            "purchase_value": to_money_str(category_totals.get(category.value, (0, ZERO))[1]),
        }
        for category in AssetCategory
    ]


def _asset_distribution_by_status(session: Session) -> list[dict[str, Any]]:
    result = session.execute(
        select(
            Asset.asset_status,
            func.count(Asset.id),
            func.coalesce(func.sum(Asset.purchase_price), ZERO),
        ).group_by(Asset.asset_status)
    ).all()
    status_totals = {row[0].value: (int(row[1]), Decimal(row[2])) for row in result}
    return [
        {
            "label": status.value,
            "count": status_totals.get(status.value, (0, ZERO))[0],
            "purchase_value": to_money_str(status_totals.get(status.value, (0, ZERO))[1]),
        }
        for status in AssetStatus
    ]


def dashboard_expenses(session: Session) -> dict[str, Any]:
    monthly = monthly_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    annual = annual_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    active_filter = Subscription.subscription_status == SubscriptionStatus.ACTIVE
    category_rows = session.execute(
        select(
            Subscription.subscription_category,
            func.sum(monthly).label("monthly_cost"),
            func.sum(annual).label("annual_cost"),
            func.count(Subscription.id).label("subscription_count"),
        )
        .where(active_filter)
        .group_by(Subscription.subscription_category)
        .order_by(func.sum(monthly).desc(), Subscription.subscription_category.asc())
    ).all()
    category_series = [
        {
            "category": row[0].value,
            "monthly_cost": to_money_str(Decimal(row[1])),
            "annual_cost": to_money_str(Decimal(row[2])),
            "subscription_count": int(row[3]),
        }
        for row in category_rows
    ]
    total_monthly, total_annual = session.execute(
        select(func.coalesce(func.sum(monthly), ZERO), func.coalesce(func.sum(annual), ZERO)).where(
            active_filter
        )
    ).one()
    provider_series = _provider_series(session)
    license_rows = session.execute(
        select(
            Subscription.id,
            Subscription.subscription_name,
            Subscription.service_provider,
            Subscription.total_licenses,
            Subscription.used_licenses,
            Subscription.total_licenses - Subscription.used_licenses,
            utilization_sql_expression(Subscription.total_licenses, Subscription.used_licenses),
            (Subscription.used_licenses * 2 < Subscription.total_licenses),
        )
        .where(active_filter)
        .order_by(
            utilization_sql_expression(
                Subscription.total_licenses, Subscription.used_licenses
            ).desc(),
            Subscription.id.asc(),
        )
    ).all()
    license_utilization = [
        {
            "subscription_id": int(row[0]),
            "name": row[1],
            "provider": row[2],
            "total": int(row[3]),
            "used": int(row[4]),
            "unused": int(row[5]),
            "utilization_percent": float(row[6]),
            "low": bool(row[7]),
        }
        for row in license_rows
    ]
    return {
        "by_category": _rounded_series(
            category_series, Decimal(total_monthly), Decimal(total_annual), "category"
        ),
        "by_provider": _rounded_series(
            provider_series, Decimal(total_monthly), Decimal(total_annual), "provider"
        ),
        "license_utilization": license_utilization,
        "assets_by_category": _asset_distribution_by_category(session),
        "assets_by_status": _asset_distribution_by_status(session),
        "monthly_vs_budget": budget_comparison(session, 12, settings.default_monthly_budget),
    }


def _renewal_item(row: Any) -> dict[str, Any]:
    return {
        "id": int(row[0]),
        "name": row[1],
        "provider": row[2],
        "cost": money_string(Decimal(row[3])),
        "billing_cycle": row[4].value,
        "monthly_equivalent": money_string(Decimal(row[5])),
        "next_renewal_date": row[6].isoformat(),
        "days_until": int(row[7]),
        "auto_renewal": bool(row[8]),
    }


def upcoming_renewals(session: Session, days: int = 30) -> dict[str, Any]:
    today = today_ist()
    window_end = today + timedelta(days=days)
    monthly = monthly_equivalent_sql_expression(
        Subscription.subscription_cost, Subscription.billing_cycle
    )
    rows = session.execute(
        select(
            Subscription.id,
            Subscription.subscription_name,
            Subscription.service_provider,
            Subscription.subscription_cost,
            Subscription.billing_cycle,
            monthly,
            Subscription.next_renewal_date,
            Subscription.next_renewal_date - literal(today),
            Subscription.auto_renewal,
        )
        .where(
            Subscription.subscription_status == SubscriptionStatus.ACTIVE,
            or_(
                Subscription.next_renewal_date < today,
                and_(
                    Subscription.next_renewal_date >= today,
                    Subscription.next_renewal_date <= window_end,
                ),
            ),
        )
        .order_by(Subscription.next_renewal_date.asc(), Subscription.id.asc())
    ).all()
    overdue = [_renewal_item(row) for row in rows if row[7] < 0]
    upcoming = [_renewal_item(row) for row in rows if row[7] >= 0]
    return {"overdue": overdue, "upcoming": upcoming, "window_end": window_end.isoformat()}


def warranty_expiries(session: Session, days: int = 30) -> dict[str, Any]:
    today = today_ist()
    window_end = today + timedelta(days=days)
    assets = (
        session.scalars(
            select(Asset)
            .options(joinedload(Asset.assigned_employee))
            .where(
                Asset.asset_status != AssetStatus.RETIRED,
                or_(
                    Asset.warranty_expiry_date < today,
                    and_(
                        Asset.warranty_expiry_date >= today,
                        Asset.warranty_expiry_date <= window_end,
                    ),
                ),
            )
            .order_by(Asset.warranty_expiry_date.asc(), Asset.id.asc())
        )
        .unique()
        .all()
    )
    overdue: list[dict[str, Any]] = []
    upcoming: list[dict[str, Any]] = []
    for asset in assets:
        item = asset_data(asset)
        item["days_until"] = (asset.warranty_expiry_date - today).days
        (overdue if item["days_until"] < 0 else upcoming).append(item)
    return {"overdue": overdue, "upcoming": upcoming, "window_end": window_end.isoformat()}
