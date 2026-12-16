from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from app.core.enums import AssetStatus, BillingCycle, SubscriptionStatus
from app.core.money import to_money_str
from app.core.time import IST
from app.services.subscription_calc import monthly_equivalent_cost

ZERO = Decimal("0")


def build_recommendations(
    subscriptions: list[Any],
    assets: list[Any],
    latest_unassignment: dict[int, datetime],
    *,
    today: date,
    budget: Decimal,
    monthly_run_rate: Decimal,
) -> dict[str, Any]:
    """Build deterministic cost and data-quality suggestions from already loaded records."""
    items: list[dict[str, Any]] = []
    savings_by_subscription: dict[int, tuple[Decimal, dict[str, Any]]] = {}
    active = [
        item
        for item in subscriptions
        if SubscriptionStatus(item.subscription_status) == SubscriptionStatus.ACTIVE
    ]
    provider_groups: dict[str, list[Any]] = {}
    for item in active:
        provider_groups.setdefault(item.service_provider.strip().casefold(), []).append(item)

    def append(
        *,
        key: str,
        kind: str,
        severity: str,
        title: str,
        explanation: str,
        subscription_ids: list[int] | None = None,
        asset_ids: list[int] | None = None,
        saving: Decimal | None = None,
        action_hint: str,
    ) -> dict[str, Any]:
        item = {
            "id": key,
            "type": kind,
            "severity": severity,
            "title": title,
            "explanation": explanation,
            "subscription_ids": subscription_ids or [],
            "asset_ids": asset_ids or [],
            "estimated_monthly_saving": to_money_str(saving) if saving is not None else None,
            "action_hint": action_hint,
        }
        items.append(item)
        return item

    for subscription in active:
        monthly = monthly_equivalent_cost(
            Decimal(subscription.subscription_cost), BillingCycle(subscription.billing_cycle)
        )
        days_to_renewal = (subscription.next_renewal_date - today).days
        utilization = (
            Decimal(subscription.used_licenses) * 100 / Decimal(subscription.total_licenses)
        )
        sub_ids = [subscription.id]

        if days_to_renewal < 0:
            append(
                key=f"subscription-{subscription.id}-overdue-renewal",
                kind="overdue_renewal",
                severity="warning",
                title=f"Check the overdue renewal for {subscription.subscription_name}",
                explanation=(
                    f"The renewal date was {abs(days_to_renewal)} days ago "
                    f"({subscription.next_renewal_date.isoformat()})."
                ),
                subscription_ids=sub_ids,
                action_hint="Confirm the renewal date and update the subscription record.",
            )

        if subscription.auto_renewal and 0 <= days_to_renewal <= 14 and utilization < Decimal(50):
            append(
                key=f"subscription-{subscription.id}-auto-renew-review",
                kind="auto_renew_before_review",
                severity="high",
                title=f"Review {subscription.subscription_name} before it renews",
                explanation=(
                    f"Auto-renew is on, renewal is in {days_to_renewal} days, and "
                    f"{subscription.used_licenses} of {subscription.total_licenses} licenses "
                    f"are used ({utilization:.1f}%)."
                ),
                subscription_ids=sub_ids,
                action_hint="Review usage and license count before the renewal date.",
            )

        if (
            subscription.billing_cycle == BillingCycle.MONTHLY
            and monthly > Decimal("10000")
            and subscription.auto_renewal
        ):
            append(
                key=f"subscription-{subscription.id}-annual-billing",
                kind="billing_cycle_opportunity",
                severity="informational",
                title=f"Ask about annual billing for {subscription.subscription_name}",
                explanation=(
                    f"The monthly subscription costs {to_money_str(monthly)} and auto-renews. "
                    "No discount is assumed."
                ),
                subscription_ids=sub_ids,
                action_hint="Ask the provider whether annual billing is available.",
            )

        if utilization < Decimal(50):
            if subscription.used_licenses == 0:
                saving = monthly
                rule = append(
                    key=f"subscription-{subscription.id}-zero-usage",
                    kind="zero_usage",
                    severity="high",
                    title=f"Consider cancelling {subscription.subscription_name}",
                    explanation=(
                        f"0 of {subscription.total_licenses} licenses are used; the current "
                        f"monthly-equivalent cost is {to_money_str(monthly)}."
                    ),
                    subscription_ids=sub_ids,
                    saving=saving,
                    action_hint="Confirm there is no required workload, then cancel at renewal.",
                )
            else:
                suggested = (subscription.used_licenses * 11 + 9) // 10
                saving = (
                    monthly
                    * Decimal(subscription.total_licenses - suggested)
                    / Decimal(subscription.total_licenses)
                )
                rule = append(
                    key=f"subscription-{subscription.id}-low-utilization",
                    kind="low_utilization",
                    severity="medium",
                    title=f"Reduce licenses for {subscription.subscription_name}",
                    explanation=(
                        f"{subscription.used_licenses} of {subscription.total_licenses} licenses "
                        f"are used ({utilization:.1f}%). Keeping a 10% buffer suggests "
                        f"{suggested} licenses; estimated monthly saving is "
                        f"{to_money_str(saving)} from {to_money_str(monthly)} per month."
                    ),
                    subscription_ids=sub_ids,
                    saving=saving,
                    action_hint="Confirm with the team, then reduce the purchased license count.",
                )
            savings_by_subscription[subscription.id] = (saving, rule)

    for subscription in subscriptions:
        if (
            SubscriptionStatus(subscription.subscription_status) == SubscriptionStatus.EXPIRED
            and subscription.auto_renewal
        ):
            append(
                key=f"subscription-{subscription.id}-expired-auto-renew",
                kind="expired_with_auto_renew",
                severity="warning",
                title=f"Turn off auto-renew for {subscription.subscription_name}",
                explanation="The subscription is Expired while auto-renew is still enabled.",
                subscription_ids=[subscription.id],
                action_hint="Verify the vendor account and disable stale auto-renewal.",
            )

    for provider_key, group in provider_groups.items():
        if len(group) >= 2:
            names = ", ".join(sorted(item.subscription_name for item in group))
            append(
                key=f"provider-{provider_key}-consolidation",
                kind="overlapping_category",
                severity="informational",
                title=f"Review subscriptions from {group[0].service_provider}",
                explanation=(
                    f"This provider appears on {len(group)} active subscriptions: {names}. "
                    "No saving is estimated because overlap cannot be inferred from names alone."
                ),
                subscription_ids=sorted(item.id for item in group),
                action_hint="Check for duplicate coverage before consolidating contracts.",
            )

    for asset in assets:
        if AssetStatus(asset.asset_status) != AssetStatus.AVAILABLE:
            continue
        last_unassigned = latest_unassignment.get(asset.id)
        anchor_date = (
            last_unassigned.astimezone(IST).date()
            if last_unassigned
            else asset.created_at.astimezone(IST).date()
        )
        stale_days = (today - anchor_date).days
        if stale_days > 90:
            append(
                key=f"asset-{asset.id}-stale-available",
                kind="unassigned_stale_assets",
                severity="informational",
                title=f"Review available asset {asset.asset_code}",
                explanation=f"It has been Available for {stale_days} days.",
                asset_ids=[asset.id],
                action_hint="Redeploy it to a team or retire it if it is no longer useful.",
            )

    if monthly_run_rate > budget:
        append(
            key="current-month-budget-overrun",
            kind="budget_overrun",
            severity="high",
            title="Current subscription run-rate exceeds the budget",
            explanation=(
                f"The current monthly-equivalent run-rate is {to_money_str(monthly_run_rate)} "
                f"against a budget of {to_money_str(budget)}, over by "
                f"{to_money_str(monthly_run_rate - budget)}."
            ),
            action_hint="Review upcoming renewals and the current subscription portfolio.",
        )

    severity_order = {"high": 0, "warning": 1, "medium": 2, "informational": 3}
    items.sort(
        key=lambda item: (
            severity_order[item["severity"]],
            -Decimal(item["estimated_monthly_saving"] or "0.00"),
            item["type"],
            item["id"],
        )
    )
    total_monthly = sum((amount for amount, _ in savings_by_subscription.values()), ZERO)
    total_annual = (total_monthly * Decimal(12)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return {
        "items": items,
        "summary": {
            "estimated_monthly_saving": to_money_str(total_monthly),
            "estimated_annual_saving": to_money_str(total_annual),
            "subscriptions_with_savings": len(savings_by_subscription),
            "caption": (
                "Savings are estimates. Each subscription contributes at most one saving rule; "
                "the highest saving is counted to avoid double-counting."
            ),
        },
        "caption": "All recommendation figures are estimates based on current records.",
    }
