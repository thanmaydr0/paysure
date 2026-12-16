from datetime import date
from decimal import ROUND_HALF_UP, Decimal, localcontext
from typing import TypeAlias

from sqlalchemy import Numeric, case, cast, literal
from sqlalchemy.sql import SQLColumnExpression
from sqlalchemy.sql.elements import ColumnElement

from app.core.enums import BillingCycle, SubscriptionStatus

Percent: TypeAlias = Decimal
CENT = Decimal("0.01")
TENTH = Decimal("0.1")
DECIMAL_PRECISION = 28


def monthly_equivalent_cost(cost: Decimal, cycle: BillingCycle | str) -> Decimal:
    billing_cycle = BillingCycle(cycle)
    divisor = {
        BillingCycle.MONTHLY: 1,
        BillingCycle.QUARTERLY: 3,
        BillingCycle.HALF_YEARLY: 6,
        BillingCycle.YEARLY: 12,
    }[billing_cycle]
    with localcontext() as context:
        context.prec = DECIMAL_PRECISION
        return cost / Decimal(divisor)


def annual_equivalent_cost(cost: Decimal, cycle: BillingCycle | str) -> Decimal:
    billing_cycle = BillingCycle(cycle)
    multiplier = {
        BillingCycle.MONTHLY: 12,
        BillingCycle.QUARTERLY: 4,
        BillingCycle.HALF_YEARLY: 2,
        BillingCycle.YEARLY: 1,
    }[billing_cycle]
    with localcontext() as context:
        context.prec = DECIMAL_PRECISION
        return cost * Decimal(multiplier)


def unused_license_count(total_licenses: int, used_licenses: int) -> int:
    return total_licenses - used_licenses


def license_utilization_percent(total_licenses: int, used_licenses: int) -> Percent:
    with localcontext() as context:
        context.prec = DECIMAL_PRECISION
        return (Decimal(used_licenses) * Decimal(100) / Decimal(total_licenses)).quantize(
            TENTH, rounding=ROUND_HALF_UP
        )


def is_low_utilization(total_licenses: int, used_licenses: int) -> bool:
    return used_licenses * 2 < total_licenses


def estimated_unused_monthly_cost(
    cost: Decimal,
    cycle: BillingCycle | str,
    total_licenses: int,
    used_licenses: int,
    status: SubscriptionStatus | str,
) -> Decimal:
    amount = estimated_unused_monthly_cost_raw(cost, cycle, total_licenses, used_licenses, status)
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def estimated_unused_monthly_cost_raw(
    cost: Decimal,
    cycle: BillingCycle | str,
    total_licenses: int,
    used_licenses: int,
    status: SubscriptionStatus | str,
) -> Decimal:
    if SubscriptionStatus(status) != SubscriptionStatus.ACTIVE:
        return Decimal(0)
    with localcontext() as context:
        context.prec = DECIMAL_PRECISION
        return (
            monthly_equivalent_cost(cost, cycle)
            * Decimal(unused_license_count(total_licenses, used_licenses))
            / Decimal(total_licenses)
        )


def days_until_renewal(renewal_date: date, today: date) -> int:
    return (renewal_date - today).days


def renewal_state(status: SubscriptionStatus | str, renewal_date: date, today: date) -> str:
    if SubscriptionStatus(status) != SubscriptionStatus.ACTIVE:
        return "Not applicable"
    days = days_until_renewal(renewal_date, today)
    if days < 0:
        return "Overdue"
    if days <= 30:
        return "Due soon"
    return "Upcoming"


def monthly_equivalent_sql_expression(
    cost_column: SQLColumnExpression[Decimal],
    cycle_column: SQLColumnExpression[BillingCycle],
) -> ColumnElement[Decimal]:
    numeric_type = Numeric()
    cost = cast(cost_column, numeric_type)
    return case(
        (cycle_column == BillingCycle.MONTHLY, cost),
        (cycle_column == BillingCycle.QUARTERLY, cost / literal(Decimal(3), numeric_type)),
        (cycle_column == BillingCycle.HALF_YEARLY, cost / literal(Decimal(6), numeric_type)),
        (cycle_column == BillingCycle.YEARLY, cost / literal(Decimal(12), numeric_type)),
        else_=literal(Decimal(0), numeric_type),
    )


def annual_equivalent_sql_expression(
    cost_column: SQLColumnExpression[Decimal],
    cycle_column: SQLColumnExpression[BillingCycle],
) -> ColumnElement[Decimal]:
    numeric_type = Numeric()
    cost = cast(cost_column, numeric_type)
    return case(
        (cycle_column == BillingCycle.MONTHLY, cost * literal(Decimal(12), numeric_type)),
        (cycle_column == BillingCycle.QUARTERLY, cost * literal(Decimal(4), numeric_type)),
        (cycle_column == BillingCycle.HALF_YEARLY, cost * literal(Decimal(2), numeric_type)),
        (cycle_column == BillingCycle.YEARLY, cost),
        else_=literal(Decimal(0), numeric_type),
    )


def unused_monthly_cost_sql_expression(
    cost_column: SQLColumnExpression[Decimal],
    cycle_column: SQLColumnExpression[BillingCycle],
    total_column: SQLColumnExpression[int],
    used_column: SQLColumnExpression[int],
) -> ColumnElement[Decimal]:
    numeric_type = Numeric()
    unused = cast(total_column - used_column, numeric_type)
    total = cast(total_column, numeric_type)
    return monthly_equivalent_sql_expression(cost_column, cycle_column) * unused / total


def utilization_sql_expression(
    total_column: SQLColumnExpression[int], used_column: SQLColumnExpression[int]
) -> ColumnElement[Decimal]:
    numeric_type = Numeric()
    return (
        cast(used_column, numeric_type)
        * literal(Decimal(100), numeric_type)
        / cast(total_column, numeric_type)
    )
