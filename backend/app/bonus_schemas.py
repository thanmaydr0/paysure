from datetime import date, datetime
from typing import Literal

from pydantic import ConfigDict, EmailStr, Field, model_validator

from app.core.schema import (
    ApiError,
    ApiErrorDetail,
    ApiErrorResponse,
    MoneyDecimal,
    SchemaBase,
)

__all__ = [
    "ApiError",
    "ApiErrorDetail",
    "ApiErrorResponse",
    "AssetHistoryItem",
    "BudgetComparisonData",
    "BudgetComparisonItem",
    "BudgetRecord",
    "DefaultBudgetRecord",
    "DefaultBudgetUpdate",
    "MonthlyBudgetUpdate",
    "RecommendationItem",
    "RecommendationMeta",
    "RecommendationResponse",
    "RecommendationResult",
    "RecommendationSummary",
    "ReminderLogItem",
    "ReminderRunResult",
    "ReminderSettings",
    "ReminderSettingsUpdate",
    "RenewalHistoryItem",
    "TestReminderResult",
]


class AssetHistoryItem(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 12,
                "asset_id": 1,
                "asset_code": "AST-001",
                "asset_name": "Engineering laptop",
                "employee_id": 1,
                "employee_name": "Aarav Menon",
                "action": "assigned",
                "performed_by_user_id": 1,
                "performed_by_email": "admin@example.test",
                "note": "Issued for software development.",
                "occurred_at": "2026-11-26T10:30:00+05:30",
            }
        },
    )

    id: int
    asset_id: int
    asset_code: str
    asset_name: str
    employee_id: int | None
    employee_name: str | None
    action: Literal["assigned", "unassigned"]
    performed_by_user_id: int | None
    performed_by_email: str | None
    note: str
    occurred_at: datetime


class RenewalHistoryItem(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 4,
                "subscription_id": 1,
                "subscription_name": "Google Workspace",
                "service_provider": "Google",
                "previous_renewal_date": "2026-11-19",
                "next_renewal_date": "2026-12-19",
                "billing_cycle": "Monthly",
                "cost_at_renewal": "10000.00",
                "performed_by_user_id": 1,
                "renewed_at": "2026-11-19T11:00:00+05:30",
            }
        },
    )

    id: int
    subscription_id: int
    subscription_name: str
    service_provider: str
    previous_renewal_date: date
    next_renewal_date: date
    billing_cycle: str
    cost_at_renewal: str
    performed_by_user_id: int | None
    renewed_at: datetime


class BudgetRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {"month": "2026-12-01", "amount": "100000.00", "source": "explicit"}
        },
    )

    month: date
    amount: str
    source: Literal["explicit", "default"]


class DefaultBudgetRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": {"amount": "100000.00", "source": "setting"}},
    )

    amount: str
    source: Literal["setting", "environment"]


class BudgetComparisonItem(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "month": "2026-12-01",
                "budget": "100000.00",
                "committed_monthly_equivalent": "54000.00",
                "variance": "-46000.00",
                "used_percent": 54.0,
                "source": "explicit",
                "state": "Within budget",
            }
        },
    )

    month: date
    budget: str
    committed_monthly_equivalent: str
    variance: str
    used_percent: float
    source: Literal["explicit", "default"]
    state: Literal["Within budget", "Near limit", "Over budget"]


class BudgetComparisonData(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "months": [
                    {
                        "month": "2026-12-01",
                        "budget": "100000.00",
                        "committed_monthly_equivalent": "54000.00",
                        "variance": "-46000.00",
                        "used_percent": 54.0,
                        "source": "explicit",
                        "state": "Within budget",
                    }
                ],
                "caption": "Current active subscription run-rate is repeated for each month; this is not historical billing.",
            }
        },
    )

    months: list[BudgetComparisonItem]
    caption: str


class RecommendationItem(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": "subscription-6-zero-usage",
                "type": "zero_usage",
                "severity": "high",
                "title": "Endpoint Security has zero used licenses",
                "explanation": "All 20 licenses are unused. Current monthly-equivalent cost is ₹3,000.00.",
                "subscription_ids": [6],
                "asset_ids": [],
                "estimated_monthly_saving": "3000.00",
                "action_hint": "Confirm whether the subscription is still required or reassign seats.",
            }
        },
    )

    id: str
    type: str
    severity: Literal["high", "warning", "medium", "informational"]
    title: str
    explanation: str
    subscription_ids: list[int] = Field(default_factory=list)
    asset_ids: list[int] = Field(default_factory=list)
    estimated_monthly_saving: str | None
    action_hint: str


class RecommendationSummary(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "estimated_monthly_saving": "14200.00",
                "estimated_annual_saving": "170400.00",
                "subscriptions_with_savings": 4,
                "caption": "Estimates based on current license usage. Not guaranteed savings.",
            }
        },
    )

    estimated_monthly_saving: str
    estimated_annual_saving: str
    subscriptions_with_savings: int
    caption: str


class RecommendationResult(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "items": [
                    {
                        "id": "subscription-6-zero-usage",
                        "type": "zero_usage",
                        "severity": "high",
                        "title": "Endpoint Security has zero used licenses",
                        "explanation": "All 20 licenses are unused.",
                        "subscription_ids": [6],
                        "asset_ids": [],
                        "estimated_monthly_saving": "3000.00",
                        "action_hint": "Confirm whether the subscription is still required.",
                    }
                ],
                "summary": {
                    "estimated_monthly_saving": "14200.00",
                    "estimated_annual_saving": "170400.00",
                    "subscriptions_with_savings": 4,
                    "caption": "Estimates based on current license usage. Not guaranteed savings.",
                },
            }
        },
    )

    items: list[RecommendationItem]
    summary: RecommendationSummary


class RecommendationMeta(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "caption": "Estimates based on current license usage. Not guaranteed savings."
            }
        },
    )

    caption: str


class RecommendationResponse(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "data": {
                    "items": [],
                    "summary": {
                        "estimated_monthly_saving": "14200.00",
                        "estimated_annual_saving": "170400.00",
                        "subscriptions_with_savings": 4,
                        "caption": "Estimates based on current license usage. Not guaranteed savings.",
                    },
                },
                "meta": {
                    "caption": "Estimates based on current license usage. Not guaranteed savings."
                },
            }
        },
    )

    data: RecommendationResult
    meta: RecommendationMeta


class ReminderSettings(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "reminder_enabled": True,
                "reminder_lead_days": [30, 14, 7, 1],
                "reminder_recipients": ["technology-ops@example.test"],
            }
        },
    )

    reminder_enabled: bool
    reminder_lead_days: list[int]
    reminder_recipients: list[str]


class ReminderSettingsUpdate(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "reminder_enabled": True,
                "reminder_lead_days": [30, 14, 7, 1],
                "reminder_recipients": ["technology-ops@example.test"],
            }
        },
    )

    reminder_enabled: bool
    reminder_lead_days: list[int] = Field(min_length=1, max_length=30)
    reminder_recipients: list[EmailStr] = Field(min_length=1, max_length=100)


class MonthlyBudgetUpdate(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": {"amount": "120000.00"}},
    )

    amount: MoneyDecimal = Field(ge=0, max_digits=12, decimal_places=2)

    @model_validator(mode="before")
    @classmethod
    def accept_legacy_amount_name(cls, value: object) -> object:
        if isinstance(value, dict) and "monthly_amount" in value and "amount" not in value:
            return {**value, "amount": value["monthly_amount"]}
        return value


class DefaultBudgetUpdate(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": {"amount": "100000.00"}},
    )

    amount: MoneyDecimal = Field(ge=0, max_digits=12, decimal_places=2)


class ReminderRunResult(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {"status": "sent", "recipients": 1, "sent": 1, "failed": 0, "skipped": 0}
        },
    )

    status: Literal["sent", "failed", "disabled", "locked", "no_due_subscriptions"]
    recipients: int
    sent: int
    failed: int
    skipped: int


class ReminderLogItem(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "subscription_id": 1,
                "subscription_name": "Google Workspace",
                "recipient": "technology-ops@example.test",
                "renewal_date": "2026-12-19",
                "days_before": 3,
                "status": "sent",
                "error": None,
                "sent_at": "2026-12-16T09:00:00+05:30",
            }
        },
    )

    id: int
    subscription_id: int
    subscription_name: str
    recipient: str
    renewal_date: date
    days_before: int
    status: Literal["sent", "failed", "skipped"]
    error: str | None
    sent_at: datetime


class TestReminderResult(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": {"sent": True, "recipient": "admin@example.test"}},
    )

    sent: bool
    recipient: str
