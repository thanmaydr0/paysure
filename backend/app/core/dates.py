from datetime import date

from dateutil.relativedelta import relativedelta

from app.core.enums import BillingCycle


def add_billing_cycle(renewal_date: date, cycle: BillingCycle | str) -> date:
    cycle_value = BillingCycle(cycle)
    increment = {
        BillingCycle.MONTHLY: relativedelta(months=1),
        BillingCycle.QUARTERLY: relativedelta(months=3),
        BillingCycle.HALF_YEARLY: relativedelta(months=6),
        BillingCycle.YEARLY: relativedelta(years=1),
    }[cycle_value]
    return renewal_date + increment
