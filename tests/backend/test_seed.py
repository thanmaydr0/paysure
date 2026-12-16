import random
import re
from datetime import date
from decimal import Decimal
from pathlib import Path

from psycopg import Connection
from pytest import MonkeyPatch
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import verify_password
from app.core.enums import BillingCycle, SubscriptionCategory, SubscriptionStatus
from app.core.money import to_money_str
from app.models import Subscription, User
from app.services import (
    _subscription_cost_totals,
    dashboard_expenses,
    dashboard_summary,
)
from app.services.subscription_calc import (
    annual_equivalent_cost,
    estimated_unused_monthly_cost_raw,
    monthly_equivalent_cost,
    unused_license_count,
)
from scripts.seed import DEMO_USERS, upsert_demo_users


def test_demo_user_seed_upserts_all_roles(db_session: Session) -> None:
    with db_session.begin():
        upsert_demo_users(db_session, "demo-password")
    with db_session.begin():
        upsert_demo_users(db_session, "demo-password")

    users = list(db_session.scalars(select(User).order_by(User.email)).all())
    assert len(users) == len(DEMO_USERS) == 3
    assert {user.role for user in users} == {"admin", "manager", "viewer"}
    assert {user.email for user in users} == {row[0] for row in DEMO_USERS}
    assert all(verify_password("demo-password", user.password_hash) for user in users)


def test_dashboard_sql_aggregates_match_python_sum_on_demo_seed(
    db_session: Session,
    postgres_connection: Connection,
    postgres_schema: str,
) -> None:
    root = Path(__file__).resolve().parents[2]
    seed_source = (root / "db" / "seed.sql").read_text(encoding="utf-8")
    isolated_seed = re.sub(r"\bpublic\.", f'"{postgres_schema}".', seed_source)
    postgres_connection.execute(isolated_seed, prepare=False)

    subscriptions = list(db_session.scalars(select(Subscription)).all())
    active = [
        subscription
        for subscription in subscriptions
        if subscription.subscription_status == "Active"
    ]
    python_monthly = sum(
        (monthly_equivalent_cost(item.subscription_cost, item.billing_cycle) for item in active),
        Decimal(0),
    )
    python_annual = sum(
        (annual_equivalent_cost(item.subscription_cost, item.billing_cycle) for item in active),
        Decimal(0),
    )
    python_unused_cost = sum(
        (
            estimated_unused_monthly_cost_raw(
                item.subscription_cost,
                item.billing_cycle,
                item.total_licenses,
                item.used_licenses,
                item.subscription_status,
            )
            for item in active
        ),
        Decimal(0),
    )
    sql_totals = _subscription_cost_totals(db_session)
    assert sql_totals[0] == len(active)
    assert sql_totals[1].quantize(Decimal("0.01")) == python_monthly.quantize(Decimal("0.01"))
    assert sql_totals[2].quantize(Decimal("0.01")) == python_annual.quantize(Decimal("0.01"))
    assert sql_totals[3] == sum(
        unused_license_count(item.total_licenses, item.used_licenses) for item in active
    )
    assert sql_totals[4].quantize(Decimal("0.01")) == python_unused_cost.quantize(Decimal("0.01"))

    summary = dashboard_summary(db_session)
    assert (
        summary["monthly_subscription_expense"] == f"{python_monthly.quantize(Decimal('0.01')):.2f}"
    )
    assert (
        summary["annual_subscription_expense"] == f"{python_annual.quantize(Decimal('0.01')):.2f}"
    )
    assert (
        summary["monthly_unused_license_cost"]
        == f"{python_unused_cost.quantize(Decimal('0.01')):.2f}"
    )

    expected_by_category: dict[str, Decimal] = {}
    expected_by_provider: dict[str, Decimal] = {}
    for item in active:
        value = monthly_equivalent_cost(item.subscription_cost, item.billing_cycle)
        expected_by_category[item.subscription_category] = (
            expected_by_category.get(item.subscription_category, Decimal(0)) + value
        )
        expected_by_provider[item.service_provider] = (
            expected_by_provider.get(item.service_provider, Decimal(0)) + value
        )
    expenses = dashboard_expenses(db_session)
    category_totals = {
        row["category"]: Decimal(row["monthly_cost"]) for row in expenses["by_category"]
    }
    provider_totals = {
        row["provider"]: Decimal(row["monthly_cost"]) for row in expenses["by_provider"]
    }
    assert category_totals == {
        key: value.quantize(Decimal("0.01")) for key, value in expected_by_category.items()
    }
    assert provider_totals == {
        key: value.quantize(Decimal("0.01")) for key, value in expected_by_provider.items()
    }
    for series in (expenses["by_category"], expenses["by_provider"]):
        assert sum((Decimal(row["monthly_cost"]) for row in series), Decimal(0)) == Decimal(
            summary["monthly_subscription_expense"]
        )
        assert sum((Decimal(row["annual_cost"]) for row in series), Decimal(0)) == Decimal(
            summary["annual_subscription_expense"]
        )


def test_dashboard_sql_aggregates_match_decimal_calculation_on_200_random_rows(
    db_session: Session,
) -> None:
    generator = random.Random(20261215)
    rows: list[Subscription] = []
    cycles = tuple(BillingCycle)
    statuses = tuple(SubscriptionStatus)
    categories = tuple(SubscriptionCategory)
    expected_monthly = Decimal(0)
    expected_annual = Decimal(0)
    expected_unused_monthly = Decimal(0)
    expected_count = 0
    expected_unused = 0

    for index in range(200):
        cycle = generator.choice(cycles)
        status = generator.choices(statuses, weights=(7, 2, 1), k=1)[0]
        monthly_cost = Decimal(generator.randint(1, 2_000_000)) / Decimal(100)
        divisor = {
            BillingCycle.MONTHLY: 1,
            BillingCycle.QUARTERLY: 3,
            BillingCycle.HALF_YEARLY: 6,
            BillingCycle.YEARLY: 12,
        }[cycle]
        cost = monthly_cost * Decimal(divisor)
        total_licenses = generator.randint(1, 250)
        used_licenses = generator.randint(0, total_licenses)
        row = Subscription(
            subscription_name=f"Random subscription {index:03d}",
            service_provider=f"Provider {generator.randint(1, 17):02d}",
            subscription_category=generator.choice(categories),
            subscription_cost=cost,
            billing_cycle=cycle,
            subscription_start_date=date(2025, 1, 1),
            next_renewal_date=date(2027, 1, 1),
            total_licenses=total_licenses,
            used_licenses=used_licenses,
            subscription_status=status,
            auto_renewal=bool(generator.getrandbits(1)),
        )
        rows.append(row)
        if status == SubscriptionStatus.ACTIVE:
            expected_count += 1
            expected_monthly += monthly_cost
            expected_annual += monthly_cost * Decimal(12)
            unused = total_licenses - used_licenses
            expected_unused += unused
            expected_unused_monthly += monthly_cost * Decimal(unused) / Decimal(total_licenses)

    db_session.add_all(rows)
    db_session.flush()

    sql_totals = _subscription_cost_totals(db_session)
    assert sql_totals[0] == expected_count
    assert to_money_str(Decimal(sql_totals[1])) == to_money_str(expected_monthly)
    assert to_money_str(Decimal(sql_totals[2])) == to_money_str(expected_annual)
    assert sql_totals[3] == expected_unused
    assert to_money_str(Decimal(sql_totals[4])) == to_money_str(expected_unused_monthly)

    summary = dashboard_summary(db_session)
    assert summary["monthly_subscription_expense"] == to_money_str(expected_monthly)
    assert summary["annual_subscription_expense"] == to_money_str(expected_annual)
    assert summary["monthly_unused_license_cost"] == to_money_str(expected_unused_monthly)

    expenses = dashboard_expenses(db_session)
    assert sum(row["subscription_count"] for row in expenses["by_category"]) == expected_count
    assert sum(row["subscription_count"] for row in expenses["by_provider"]) == expected_count
    for series in (expenses["by_category"], expenses["by_provider"]):
        assert sum((Decimal(row["monthly_cost"]) for row in series), Decimal(0)) == Decimal(
            to_money_str(expected_monthly)
        )
        assert sum((Decimal(row["annual_cost"]) for row in series), Decimal(0)) == Decimal(
            to_money_str(expected_annual)
        )


def test_seed_if_empty_respects_existing_users(monkeypatch: MonkeyPatch) -> None:
    from scripts import reminders_cron
    from scripts import seed as seed_module

    calls: list[bool] = []
    monkeypatch.setattr(
        seed_module,
        "seed",
        lambda *, include_schema=False: calls.append(include_schema),
    )

    monkeypatch.setattr(seed_module, "_database_seed_state", lambda: (False, False))
    assert seed_module.seed_if_empty() is True
    assert calls == [True]

    monkeypatch.setattr(seed_module, "_database_seed_state", lambda: (True, False))
    assert seed_module.seed_if_empty() is True
    assert calls == [True, False]

    monkeypatch.setattr(seed_module, "_database_seed_state", lambda: (True, True))
    assert seed_module.seed_if_empty() is False
    assert calls == [True, False]

    monkeypatch.setenv("REMINDER_CRON_HOUR", "8")
    monkeypatch.setenv("REMINDER_CRON_MINUTE", "30")
    assert reminders_cron._cron_field("REMINDER_CRON_HOUR", 9, 0, 23) == 8
    assert reminders_cron._cron_field("REMINDER_CRON_MINUTE", 0, 0, 59) == 30
