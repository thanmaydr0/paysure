from datetime import date

import pytest

from app.core.dates import add_billing_cycle
from app.core.enums import BillingCycle


@pytest.mark.parametrize(
    ("cycle", "expected"),
    [
        (BillingCycle.MONTHLY, date(2027, 2, 15)),
        (BillingCycle.QUARTERLY, date(2027, 4, 15)),
        (BillingCycle.HALF_YEARLY, date(2027, 7, 15)),
        (BillingCycle.YEARLY, date(2028, 1, 15)),
    ],
)
def test_add_all_billing_cycles(cycle: BillingCycle, expected: date) -> None:
    assert add_billing_cycle(date(2027, 1, 15), cycle) == expected


@pytest.mark.parametrize(
    ("start", "cycle", "expected"),
    [
        (date(2027, 1, 31), BillingCycle.MONTHLY, date(2027, 2, 28)),
        (date(2027, 8, 31), BillingCycle.QUARTERLY, date(2027, 11, 30)),
        (date(2028, 2, 29), BillingCycle.YEARLY, date(2029, 2, 28)),
        (date(2027, 12, 15), BillingCycle.MONTHLY, date(2028, 1, 15)),
        (date(2028, 2, 29), BillingCycle.MONTHLY, date(2028, 3, 29)),
        (date(2024, 2, 29), BillingCycle.YEARLY, date(2025, 2, 28)),
    ],
)
def test_month_end_leap_year_and_year_rollover(
    start: date, cycle: BillingCycle, expected: date
) -> None:
    assert add_billing_cycle(start, cycle) == expected
