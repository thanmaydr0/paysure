from decimal import Decimal

from app.core.enums import BillingCycle
from app.core.money import quantize_money, to_money_str
from app.services.subscription_calc import (
    annual_equivalent_cost,
    monthly_equivalent_cost,
)


def test_assignment_worked_example_totals() -> None:
    subscriptions = [
        (Decimal("10000.00"), BillingCycle.MONTHLY),
        (Decimal("24000.00"), BillingCycle.YEARLY),
        (Decimal("30000.00"), BillingCycle.QUARTERLY),
    ]

    monthly_total = sum(
        (monthly_equivalent_cost(cost, cycle) for cost, cycle in subscriptions),
        Decimal(0),
    )
    annual_total = sum(
        (annual_equivalent_cost(cost, cycle) for cost, cycle in subscriptions),
        Decimal(0),
    )

    assert to_money_str(monthly_total) == "22000.00"
    assert to_money_str(annual_total) == "264000.00"


def test_equivalents_preserve_precision_until_final_rounding() -> None:
    monthly_values = [monthly_equivalent_cost(Decimal("100.00"), "Half-Yearly") for _ in range(6)]
    monthly_total = sum(monthly_values, Decimal(0))

    assert monthly_values[0] == Decimal("16.66666666666666666666666667")
    assert to_money_str(monthly_total) == "100.00"
    assert sum((quantize_money(value) for value in monthly_values), Decimal(0)) == Decimal("100.02")


def test_rounding_uses_half_up_at_money_boundary() -> None:
    assert quantize_money(Decimal(1000) / Decimal(3)) == Decimal("333.33")
    assert quantize_money(Decimal("1.005")) == Decimal("1.01")
    assert quantize_money(Decimal("1.004")) == Decimal("1.00")
    assert to_money_str(Decimal(100) / Decimal(6)) == "16.67"
