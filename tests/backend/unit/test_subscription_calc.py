from datetime import date
from decimal import Decimal

import pytest

from app.services.subscription_calc import (
    annual_equivalent_cost,
    days_until_renewal,
    estimated_unused_monthly_cost,
    is_low_utilization,
    license_utilization_percent,
    monthly_equivalent_cost,
    renewal_state,
    unused_license_count,
)


@pytest.mark.parametrize(
    ("cycle", "cost", "monthly", "annual"),
    [
        ("Monthly", "10000.00", "10000.00", "120000.00"),
        ("Quarterly", "30000.00", "10000.00", "120000.00"),
        ("Half-Yearly", "60000.00", "10000.00", "120000.00"),
        ("Yearly", "120000.00", "10000.00", "120000.00"),
    ],
)
def test_cycle_equivalents(cycle: str, cost: str, monthly: str, annual: str) -> None:
    assert monthly_equivalent_cost(Decimal(cost), cycle) == Decimal(monthly)
    assert annual_equivalent_cost(Decimal(cost), cycle) == Decimal(annual)


def test_license_utilization_examples_and_strict_threshold() -> None:
    assert unused_license_count(20, 12) == 8
    assert license_utilization_percent(20, 12) == Decimal("60.0")
    assert license_utilization_percent(2, 1) == Decimal("50.0")
    assert not is_low_utilization(2, 1)
    assert license_utilization_percent(1000, 499) == Decimal("49.9")
    assert is_low_utilization(1000, 499)
    assert license_utilization_percent(20, 0) == Decimal("0.0")
    assert is_low_utilization(20, 0)


def test_estimated_unused_monthly_cost_rounds_once_and_excludes_inactive() -> None:
    assert estimated_unused_monthly_cost(
        Decimal("10000.00"), "Monthly", 20, 12, "Active"
    ) == Decimal("4000.00")
    assert estimated_unused_monthly_cost(
        Decimal("10000.00"), "Monthly", 20, 12, "Cancelled"
    ) == Decimal("0.00")


def test_renewal_days_and_states() -> None:
    today = date(2027, 1, 15)
    assert days_until_renewal(date(2027, 1, 14), today) == -1
    assert renewal_state("Active", date(2027, 1, 14), today) == "Overdue"
    assert renewal_state("Active", today, today) == "Due soon"
    assert renewal_state("Active", date(2027, 2, 14), today) == "Due soon"
    assert renewal_state("Active", date(2027, 2, 15), today) == "Upcoming"
    assert renewal_state("Expired", date(2027, 1, 14), today) == "Not applicable"
