import re
from datetime import date
from typing import Any, Literal

from email_validator import EmailNotValidError, validate_email
from pydantic import (
    ConfigDict,
    EmailStr,
    Field,
    StrictBool,
    ValidationInfo,
    field_validator,
    model_validator,
)

from app.bonus_schemas import BudgetComparisonItem
from app.core.enums import (
    AssetCategory,
    AssetStatus,
    AssignmentAction,
    BillingCycle,
    EmployeeStatus,
    SubscriptionCategory,
    SubscriptionStatus,
    UserRole,
)
from app.core.schema import ISODate, ISTDateTime, MoneyDecimal, SchemaBase
from app.core.time import today_ist


class EmployeeCreate(SchemaBase):
    model_config = ConfigDict(
        extra="forbid",
        from_attributes=True,
        json_schema_extra={
            "example": {
                "employee_id": "PA-1009",
                "employee_name": "Priya Nair",
                "email": "priya.nair@example.test",
                "department": "Engineering",
                "employment_status": "Active",
            }
        },
    )

    employee_id: str = Field(min_length=2, max_length=32)
    employee_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    department: str = Field(min_length=1, max_length=80)
    employment_status: EmployeeStatus = EmployeeStatus.ACTIVE

    @field_validator("employee_id", mode="before")
    @classmethod
    def trim_employee_id(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("employee_id")
    @classmethod
    def validate_employee_id(cls, value: str) -> str:
        if re.fullmatch(r"[A-Za-z0-9_-]{2,32}", value) is None:
            raise ValueError(
                "Employee ID must contain 2-32 letters, digits, hyphens or underscores"
            )
        return value

    @field_validator("employee_name")
    @classmethod
    def validate_employee_name(cls, value: str) -> str:
        if value != value.strip():
            raise ValueError("Employee name cannot have leading or trailing whitespace")
        return value

    @field_validator("email", mode="before")
    @classmethod
    def trim_email(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("department", mode="before")
    @classmethod
    def trim_department(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class EmployeeUpdate(SchemaBase):
    model_config = ConfigDict(
        extra="forbid",
        from_attributes=True,
        json_schema_extra={
            "example": {
                "department": "Platform Engineering",
                "employment_status": "Active",
            }
        },
    )

    employee_id: str | None = Field(default=None, min_length=2, max_length=32)
    employee_name: str | None = Field(default=None, min_length=2, max_length=120)
    email: EmailStr | None = None
    department: str | None = Field(default=None, min_length=1, max_length=80)
    employment_status: EmployeeStatus | None = None

    @field_validator("*", mode="before")
    @classmethod
    def reject_null_fields(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("Null values are not allowed")
        return value

    @field_validator("employee_id", mode="before")
    @classmethod
    def trim_employee_id(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("employee_id")
    @classmethod
    def validate_employee_id(cls, value: str | None) -> str | None:
        if value is not None and re.fullmatch(r"[A-Za-z0-9_-]{2,32}", value) is None:
            raise ValueError(
                "Employee ID must contain 2-32 letters, digits, hyphens or underscores"
            )
        return value

    @field_validator("employee_name")
    @classmethod
    def validate_employee_name(cls, value: str | None) -> str | None:
        if value is not None and value != value.strip():
            raise ValueError("Employee name cannot have leading or trailing whitespace")
        return value

    @field_validator("email", mode="before")
    @classmethod
    def trim_email(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("department", mode="before")
    @classmethod
    def trim_department(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class EmployeeRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "employee_id": "PA-1001",
                "employee_name": "Aarav Menon",
                "email": "aarav.menon@example.test",
                "department": "Engineering",
                "employment_status": "Active",
                "created_at": "2026-12-01T10:00:00+05:30",
                "updated_at": "2026-12-01T10:00:00+05:30",
                "assigned_asset_count": 2,
            }
        },
    )

    id: int
    employee_id: str
    employee_name: str
    email: str
    department: str
    employment_status: EmployeeStatus
    created_at: ISTDateTime
    updated_at: ISTDateTime
    assigned_asset_count: int


class EmployeeAssignedAsset(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "asset_code": "AST-001",
                "asset_name": "Engineering laptop",
                "asset_category": "Laptop",
                "assigned_since": "2026-11-26T10:30:00+05:30",
            }
        },
    )

    id: int
    asset_code: str
    asset_name: str
    asset_category: AssetCategory
    assigned_since: str | None


class EmployeeDetailCounts(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": {"assigned_assets": 2}},
    )

    assigned_assets: int


class EmployeeDetailRecord(EmployeeRecord):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "employee_id": "PA-1001",
                "employee_name": "Aarav Menon",
                "email": "aarav.menon@example.test",
                "department": "Engineering",
                "employment_status": "Active",
                "created_at": "2026-12-01T10:00:00+05:30",
                "updated_at": "2026-12-01T10:00:00+05:30",
                "assigned_asset_count": 1,
                "assigned_assets": [
                    {
                        "id": 1,
                        "asset_code": "AST-001",
                        "asset_name": "Engineering laptop",
                        "asset_category": "Laptop",
                        "assigned_since": "2026-11-26T10:30:00+05:30",
                    }
                ],
                "counts": {"assigned_assets": 1},
            }
        },
    )

    assigned_assets: list[EmployeeAssignedAsset]
    counts: EmployeeDetailCounts


class AssetCreate(SchemaBase):
    model_config = ConfigDict(
        extra="forbid",
        from_attributes=True,
        json_schema_extra={
            "example": {
                "asset_code": "AST-015",
                "asset_name": "Design workstation",
                "asset_category": "Laptop",
                "brand": "Apple",
                "model": "MacBook Pro 14",
                "serial_number": "MBP14-2026-015",
                "purchase_date": "2026-10-01",
                "purchase_price": "185000.00",
                "warranty_expiry_date": "2029-10-01",
                "notes": "Allocated for UI/UX engineering.",
            }
        },
    )

    asset_code: str = Field(min_length=1, max_length=32)
    asset_name: str = Field(min_length=1, max_length=120)
    asset_category: AssetCategory
    brand: str = Field(min_length=1, max_length=80)
    model: str = Field(min_length=1, max_length=100)
    serial_number: str = Field(min_length=1, max_length=100)
    purchase_date: date
    purchase_price: MoneyDecimal = Field(gt=0, max_digits=12, decimal_places=2)
    warranty_expiry_date: date
    notes: str = ""

    @field_validator("asset_code", "asset_name", "brand", "model", "serial_number", mode="before")
    @classmethod
    def trim_required_text(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("purchase_date")
    @classmethod
    def reject_future_purchase_date(cls, value: date) -> date:
        if value > today_ist():
            raise ValueError("Purchase date cannot be in the future")
        return value

    @field_validator("warranty_expiry_date")
    @classmethod
    def validate_warranty(cls, value: date, info: ValidationInfo) -> date:
        purchase_date = info.data.get("purchase_date")
        if isinstance(purchase_date, date) and value < purchase_date:
            raise ValueError("Warranty expiry date cannot be earlier than the purchase date")
        return value


class AssetUpdate(SchemaBase):
    model_config = ConfigDict(
        extra="forbid",
        from_attributes=True,
        json_schema_extra={
            "example": {
                "asset_status": "Under Maintenance",
                "notes": "Battery replacement scheduled.",
            }
        },
    )

    asset_code: str | None = Field(default=None, min_length=1, max_length=32)
    asset_name: str | None = Field(default=None, min_length=1, max_length=120)
    asset_category: AssetCategory | None = None
    brand: str | None = Field(default=None, min_length=1, max_length=80)
    model: str | None = Field(default=None, min_length=1, max_length=100)
    serial_number: str | None = Field(default=None, min_length=1, max_length=100)
    purchase_date: date | None = None
    purchase_price: MoneyDecimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    warranty_expiry_date: date | None = None
    asset_status: AssetStatus | None = None
    notes: str | None = None

    @field_validator("*", mode="before")
    @classmethod
    def reject_null_values(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("Null values are not allowed")
        return value

    @field_validator("asset_code", "asset_name", "brand", "model", "serial_number", mode="before")
    @classmethod
    def trim_text(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("purchase_date")
    @classmethod
    def reject_future_purchase_date(cls, value: date | None) -> date | None:
        if value is not None and value > today_ist():
            raise ValueError("Purchase date cannot be in the future")
        return value


class AssignmentRequest(SchemaBase):
    model_config = ConfigDict(
        extra="forbid",
        from_attributes=True,
        json_schema_extra={
            "example": {
                "employee_id": 1,
                "note": "Issued to engineering onboarding kit.",
            }
        },
    )

    employee_id: int = Field(gt=0)
    note: str = ""


class AssetActionNote(SchemaBase):
    model_config = ConfigDict(
        extra="forbid",
        from_attributes=True,
        json_schema_extra={"example": {"note": "Returned to central IT store."}},
    )

    note: str = ""


class AssignedEmployeeSummary(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "employee_id": "PA-1001",
                "employee_name": "Aarav Menon",
            }
        },
    )

    id: int
    employee_id: str
    employee_name: str


class AssetHistoryRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "action": "assigned",
                "employee_id": 1,
                "performed_by_user_id": 1,
                "note": "Seeded active assignment",
                "occurred_at": "2026-11-26T10:30:00+05:30",
            }
        },
    )

    id: int
    action: AssignmentAction
    employee_id: int | None
    performed_by_user_id: int | None
    note: str
    occurred_at: ISTDateTime


_SUBSCRIPTION_RECORD_EXAMPLE: dict[str, Any] = {
    "id": 1,
    "subscription_name": "Google Workspace",
    "service_provider": "Google",
    "subscription_category": "Productivity Software",
    "subscription_cost": "10000.00",
    "monthly_equivalent_cost": "10000.00",
    "annual_equivalent_cost": "120000.00",
    "excluded_from_totals": False,
    "billing_cycle": "Monthly",
    "subscription_start_date": "2025-09-22",
    "next_renewal_date": "2026-12-19",
    "total_licenses": 20,
    "used_licenses": 18,
    "unused_licenses": 2,
    "license_utilization_percent": 90.0,
    "low_utilization": False,
    "estimated_unused_license_monthly_cost": "1000.00",
    "days_until_renewal": 3,
    "renewal_state": "Due soon",
    "subscription_status": "Active",
    "auto_renewal": True,
    "notes": "Corporate email and Drive suite.",
    "created_at": "2026-12-01T10:00:00+05:30",
    "updated_at": "2026-12-01T10:00:00+05:30",
}

_RENEWAL_HISTORY_EXAMPLE: dict[str, Any] = {
    "id": 1,
    "previous_renewal_date": "2026-11-19",
    "next_renewal_date": "2026-12-19",
    "billing_cycle": "Monthly",
    "cost_at_renewal": "10000.00",
    "performed_by_user_id": 1,
    "renewed_at": "2026-11-19T09:15:00+05:30",
}

_ASSET_RECORD_EXAMPLE: dict[str, Any] = {
    "id": 1,
    "asset_code": "AST-001",
    "asset_name": "Engineering laptop",
    "asset_category": "Laptop",
    "brand": "Lenovo",
    "model": "ThinkPad T14",
    "serial_number": "T14-A1",
    "purchase_date": "2025-04-25",
    "purchase_price": "1600.00",
    "warranty_expiry_date": "2026-12-20",
    "warranty_status": "Expiring soon",
    "asset_status": "Assigned",
    "assigned_employee_id": 1,
    "assigned_employee": {
        "id": 1,
        "employee_id": "PA-1001",
        "employee_name": "Aarav Menon",
    },
    "notes": "Issued for software development.",
    "created_at": "2026-12-01T10:00:00+05:30",
    "updated_at": "2026-12-01T10:00:00+05:30",
}

_CATEGORY_EXPENSE_EXAMPLE: dict[str, Any] = {
    "category": "Artificial Intelligence",
    "monthly_cost": "12000.00",
    "annual_cost": "144000.00",
    "subscription_count": 1,
}

_PROVIDER_EXPENSE_EXAMPLE: dict[str, Any] = {
    "provider": "Google",
    "monthly_cost": "10000.00",
    "annual_cost": "120000.00",
    "subscription_count": 1,
}

_LICENSE_UTILIZATION_EXAMPLE: dict[str, Any] = {
    "subscription_id": 1,
    "name": "Google Workspace",
    "provider": "Google",
    "total": 20,
    "used": 18,
    "unused": 2,
    "utilization_percent": 90.0,
    "low": False,
}

_ASSET_DISTRIBUTION_EXAMPLE: dict[str, Any] = {
    "label": "Laptop",
    "count": 4,
    "purchase_value": "5350.00",
}

_BUDGET_COMPARISON_EXAMPLE: dict[str, Any] = {
    "month": "2026-12-01",
    "budget": "100000.00",
    "committed_monthly_equivalent": "54000.00",
    "variance": "-46000.00",
    "used_percent": 54.0,
    "source": "explicit",
    "state": "Within budget",
}

_UPCOMING_RENEWAL_EXAMPLE: dict[str, Any] = {
    "id": 1,
    "name": "Google Workspace",
    "provider": "Google",
    "cost": "10000.00",
    "billing_cycle": "Monthly",
    "monthly_equivalent": "10000.00",
    "next_renewal_date": "2026-12-19",
    "days_until": 3,
    "auto_renewal": True,
}


class AssetRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": _ASSET_RECORD_EXAMPLE},
    )

    id: int
    asset_code: str
    asset_name: str
    asset_category: AssetCategory
    brand: str
    model: str
    serial_number: str
    purchase_date: ISODate
    purchase_price: str
    warranty_expiry_date: ISODate
    warranty_status: Literal["Expired", "Expiring soon", "Valid"]
    asset_status: AssetStatus
    assigned_employee_id: int | None
    assigned_employee: AssignedEmployeeSummary | None
    notes: str
    created_at: ISTDateTime
    updated_at: ISTDateTime


class AssetDetailRecord(AssetRecord):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "asset_code": "AST-001",
                "asset_name": "Engineering laptop",
                "asset_category": "Laptop",
                "brand": "Lenovo",
                "model": "ThinkPad T14",
                "serial_number": "T14-A1",
                "purchase_date": "2025-04-25",
                "purchase_price": "1600.00",
                "warranty_expiry_date": "2026-12-20",
                "warranty_status": "Expiring soon",
                "asset_status": "Assigned",
                "assigned_employee_id": 1,
                "assigned_employee": {
                    "id": 1,
                    "employee_id": "PA-1001",
                    "employee_name": "Aarav Menon",
                },
                "notes": "Issued for software development.",
                "created_at": "2026-12-01T10:00:00+05:30",
                "updated_at": "2026-12-01T10:00:00+05:30",
                "history": [
                    {
                        "id": 1,
                        "action": "assigned",
                        "employee_id": 1,
                        "performed_by_user_id": 1,
                        "note": "Seeded active assignment",
                        "occurred_at": "2026-11-26T10:30:00+05:30",
                    }
                ],
            }
        },
    )

    history: list[AssetHistoryRecord]


class AssetMetaResponse(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "categories": [
                    "Laptop",
                    "Desktop",
                    "Mobile Phone",
                    "Monitor",
                    "Networking Equipment",
                    "Accessories",
                    "Other",
                ],
                "statuses": ["Available", "Assigned", "Under Maintenance", "Retired"],
            }
        },
    )

    categories: list[AssetCategory]
    statuses: list[AssetStatus]


class SubscriptionCreate(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "subscription_name": "Google Workspace",
                "service_provider": "Google",
                "subscription_category": "Productivity Software",
                "subscription_cost": "10000.00",
                "billing_cycle": "Monthly",
                "subscription_start_date": "2025-09-22",
                "next_renewal_date": "2026-12-19",
                "total_licenses": 20,
                "used_licenses": 18,
                "subscription_status": "Active",
                "auto_renewal": True,
                "notes": "Corporate email and Drive suite.",
            }
        },
    )

    subscription_name: str = Field(min_length=1, max_length=120)
    service_provider: str = Field(min_length=1, max_length=120)
    subscription_category: SubscriptionCategory
    subscription_cost: MoneyDecimal = Field(gt=0, max_digits=12, decimal_places=2)
    billing_cycle: BillingCycle
    subscription_start_date: date
    next_renewal_date: date
    total_licenses: int = Field(gt=0)
    used_licenses: int = Field(ge=0)
    subscription_status: SubscriptionStatus = SubscriptionStatus.ACTIVE
    auto_renewal: StrictBool = False
    notes: str = ""

    @model_validator(mode="after")
    def validate_dates_and_licenses(self) -> "SubscriptionCreate":
        if self.next_renewal_date < self.subscription_start_date:
            raise ValueError("Next renewal date cannot be earlier than the subscription start date")
        if self.used_licenses > self.total_licenses:
            raise ValueError("Used licenses cannot exceed purchased licenses")
        return self


class SubscriptionUpdate(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "used_licenses": 19,
                "auto_renewal": True,
            }
        },
    )

    subscription_name: str | None = Field(default=None, min_length=1, max_length=120)
    service_provider: str | None = Field(default=None, min_length=1, max_length=120)
    subscription_category: SubscriptionCategory | None = None
    subscription_cost: MoneyDecimal | None = Field(
        default=None, gt=0, max_digits=12, decimal_places=2
    )
    billing_cycle: BillingCycle | None = None
    subscription_start_date: date | None = None
    next_renewal_date: date | None = None
    total_licenses: int | None = Field(default=None, gt=0)
    used_licenses: int | None = Field(default=None, ge=0)
    subscription_status: SubscriptionStatus | None = None
    auto_renewal: StrictBool | None = None
    notes: str | None = None

    @model_validator(mode="before")
    @classmethod
    def reject_null_patch_fields(cls, value: Any) -> Any:
        if isinstance(value, dict):
            null_fields = [field for field, item in value.items() if item is None]
            if null_fields:
                raise ValueError(f"{', '.join(null_fields)} cannot be null")
        return value


class RenewalHistoryRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": _RENEWAL_HISTORY_EXAMPLE},
    )

    id: int
    previous_renewal_date: ISODate
    next_renewal_date: ISODate
    billing_cycle: BillingCycle
    cost_at_renewal: str
    performed_by_user_id: int | None
    renewed_at: ISTDateTime


class SubscriptionRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": _SUBSCRIPTION_RECORD_EXAMPLE},
    )

    id: int
    subscription_name: str
    service_provider: str
    subscription_category: SubscriptionCategory
    subscription_cost: str
    monthly_equivalent_cost: str
    annual_equivalent_cost: str
    excluded_from_totals: bool
    billing_cycle: BillingCycle
    subscription_start_date: ISODate
    next_renewal_date: ISODate
    total_licenses: int
    used_licenses: int
    unused_licenses: int
    license_utilization_percent: float
    low_utilization: bool
    estimated_unused_license_monthly_cost: str
    days_until_renewal: int
    renewal_state: Literal["Overdue", "Due soon", "Upcoming", "Not applicable"]
    subscription_status: SubscriptionStatus
    auto_renewal: bool
    notes: str
    created_at: ISTDateTime
    updated_at: ISTDateTime


class SubscriptionDetailRecord(SubscriptionRecord):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                **_SUBSCRIPTION_RECORD_EXAMPLE,
                "renewal_history": [_RENEWAL_HISTORY_EXAMPLE],
            }
        },
    )

    renewal_history: list[RenewalHistoryRecord]


class SubscriptionRenewalResult(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "subscription": _SUBSCRIPTION_RECORD_EXAMPLE,
                "history": _RENEWAL_HISTORY_EXAMPLE,
            }
        },
    )

    subscription: SubscriptionRecord
    history: RenewalHistoryRecord


class SubscriptionMetaResponse(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "categories": ["Productivity Software", "Developer Tools", "Cloud Infrastructure"],
                "cycles": ["Monthly", "Quarterly", "Half-Yearly", "Yearly"],
                "statuses": ["Active", "Expired", "Cancelled"],
                "providers": ["Example Cloud", "GitHub", "Google"],
            }
        },
    )

    categories: list[SubscriptionCategory]
    cycles: list[BillingCycle]
    statuses: list[SubscriptionStatus]
    providers: list[str]


class SubscriptionTotalsRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "active_count": 8,
                "monthly_total": "54000.00",
                "annual_total": "648000.00",
            }
        },
    )

    active_count: int
    monthly_total: str
    annual_total: str


class DashboardSummaryRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "total_assets": 14,
                "assigned_assets": 6,
                "available_assets": 5,
                "assets_under_maintenance": 2,
                "retired_assets": 1,
                "total_asset_purchase_value": "12770.00",
                "purchase_value_excluding_retired": "12470.00",
                "active_subscriptions": 8,
                "monthly_subscription_expense": "54000.00",
                "annual_subscription_expense": "648000.00",
                "subscriptions_renewing_within_30_days": 4,
                "overdue_subscription_renewals": 1,
                "assets_warranty_expiring_within_30_days": 3,
                "total_unused_licenses": 68,
                "monthly_unused_license_cost": "24666.67",
                "low_utilization_subscriptions": 5,
                "generated_at": "2026-12-16T14:00:00+05:30",
                "as_of_date": "2026-12-16",
                "budget_month_amount": "100000.00",
                "budget_remaining": "46000.00",
                "budget_used_percent": 54.0,
            }
        },
    )

    total_assets: int
    assigned_assets: int
    available_assets: int
    assets_under_maintenance: int
    retired_assets: int
    total_asset_purchase_value: str
    purchase_value_excluding_retired: str
    active_subscriptions: int
    monthly_subscription_expense: str
    annual_subscription_expense: str
    subscriptions_renewing_within_30_days: int
    overdue_subscription_renewals: int
    assets_warranty_expiring_within_30_days: int
    total_unused_licenses: int
    monthly_unused_license_cost: str
    low_utilization_subscriptions: int
    generated_at: str
    as_of_date: str
    budget_month_amount: str | None
    budget_remaining: str | None
    budget_used_percent: float | None


class CategoryExpensePoint(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": _CATEGORY_EXPENSE_EXAMPLE},
    )

    category: str
    monthly_cost: str
    annual_cost: str
    subscription_count: int


class ProviderExpensePoint(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": _PROVIDER_EXPENSE_EXAMPLE},
    )

    provider: str
    monthly_cost: str
    annual_cost: str
    subscription_count: int


class LicenseUtilizationPoint(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": _LICENSE_UTILIZATION_EXAMPLE},
    )

    subscription_id: int
    name: str
    provider: str
    total: int
    used: int
    unused: int
    utilization_percent: float
    low: bool


class AssetDistributionPoint(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": _ASSET_DISTRIBUTION_EXAMPLE},
    )

    label: str
    count: int
    purchase_value: str


class DashboardExpensesRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "by_category": [_CATEGORY_EXPENSE_EXAMPLE],
                "by_provider": [_PROVIDER_EXPENSE_EXAMPLE],
                "license_utilization": [_LICENSE_UTILIZATION_EXAMPLE],
                "assets_by_category": [_ASSET_DISTRIBUTION_EXAMPLE],
                "assets_by_status": [
                    {"label": "Assigned", "count": 6, "purchase_value": "6370.00"}
                ],
                "monthly_vs_budget": [_BUDGET_COMPARISON_EXAMPLE],
            }
        },
    )

    by_category: list[CategoryExpensePoint]
    by_provider: list[ProviderExpensePoint]
    license_utilization: list[LicenseUtilizationPoint]
    assets_by_category: list[AssetDistributionPoint]
    assets_by_status: list[AssetDistributionPoint]
    monthly_vs_budget: list[BudgetComparisonItem]


class UpcomingRenewalItem(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": _UPCOMING_RENEWAL_EXAMPLE},
    )

    id: int
    name: str
    provider: str
    cost: str
    billing_cycle: BillingCycle
    monthly_equivalent: str
    next_renewal_date: str
    days_until: int
    auto_renewal: bool


class UpcomingRenewalsRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "overdue": [],
                "upcoming": [_UPCOMING_RENEWAL_EXAMPLE],
                "window_end": "2027-01-15",
            }
        },
    )

    overdue: list[UpcomingRenewalItem]
    upcoming: list[UpcomingRenewalItem]
    window_end: str


class WarrantyExpiryItem(AssetRecord):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                **_ASSET_RECORD_EXAMPLE,
                "days_until": 4,
            }
        },
    )

    days_until: int


class WarrantyExpiriesRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "overdue": [],
                "upcoming": [{**_ASSET_RECORD_EXAMPLE, "days_until": 4}],
                "window_end": "2027-01-15",
            }
        },
    )

    overdue: list[WarrantyExpiryItem]
    upcoming: list[WarrantyExpiryItem]
    window_end: str


class LegacyRecommendationItem(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "type": "low_utilization",
                "subscription_id": 6,
                "subscription_name": "Endpoint Security",
                "message": "20 of 20 licenses are unused; review the license count.",
                "estimated_monthly_unused_cost": "3000.00",
            }
        },
    )

    type: str
    subscription_id: int
    subscription_name: str
    message: str
    estimated_monthly_unused_cost: str


class LegacyBudgetRecord(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": {"monthly_amount": "100000.00"}},
    )

    monthly_amount: str


class ReminderDispatchLegacyResult(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": {"sent": 2}},
    )

    sent: int


class LoginRequest(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "email": "admin@example.test",
                "password": "demo-only-change-me",
            }
        },
    )

    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1)

    @field_validator("email")
    @classmethod
    def validate_login_email(cls, value: str) -> str:
        try:
            return validate_email(
                value, check_deliverability=False, test_environment=True
            ).normalized
        except EmailNotValidError as exc:
            raise ValueError("Enter a valid email address") from exc


class BudgetUpdate(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": {"monthly_amount": "125000.00"}},
    )

    monthly_amount: MoneyDecimal = Field(ge=0, max_digits=12, decimal_places=2)


class AuthUser(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "email": "admin@example.test",
                "full_name": "Demo Administrator",
                "role": "admin",
            }
        },
    )

    id: int
    email: str
    full_name: str
    role: UserRole


class AdminUser(AuthUser):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "email": "admin@example.test",
                "full_name": "Demo Administrator",
                "role": "admin",
                "is_active": True,
                "created_at": "2026-12-01T10:00:00+05:30",
                "last_login_at": "2026-12-16T09:00:00+05:30",
            }
        },
    )

    is_active: bool
    created_at: ISTDateTime
    last_login_at: ISTDateTime | None


class LoginResult(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "access_token": "<bearer-access-token>",
                "token_type": "bearer",
                "expires_in": 3600,
                "user": {
                    "id": 1,
                    "email": "admin@example.test",
                    "full_name": "Demo Administrator",
                    "role": "admin",
                },
            }
        },
    )

    access_token: str
    token_type: Literal["bearer"]
    expires_in: int
    user: AuthUser


class ChangePasswordRequest(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "current_password": "demo-only-change-me",
                "new_password": "New-Strong-Password-2026!",
            }
        },
    )

    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=10, max_length=256)


class UserCreateRequest(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "email": "ops-manager@example.test",
                "full_name": "Operations Manager",
                "role": "manager",
                "password": "Temp-Password-2026!",
            }
        },
    )

    email: str = Field(min_length=3, max_length=254)
    full_name: str = Field(default="", max_length=120)
    role: UserRole = UserRole.VIEWER
    password: str = Field(min_length=10, max_length=256)

    @model_validator(mode="before")
    @classmethod
    def accept_name_alias(cls, value: Any) -> Any:
        if isinstance(value, dict) and "name" in value and "full_name" not in value:
            value = {**value, "full_name": value["name"]}
        return value

    @field_validator("email")
    @classmethod
    def normalize_user_email(cls, value: str) -> str:
        try:
            return validate_email(
                value, check_deliverability=False, test_environment=True
            ).normalized
        except EmailNotValidError as exc:
            raise ValueError("Enter a valid email address") from exc

    @field_validator("full_name")
    @classmethod
    def trim_name(cls, value: str) -> str:
        return value.strip()


class UserPatchRequest(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "full_name": "Operations Lead",
                "role": "manager",
                "is_active": True,
            }
        },
    )

    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    role: UserRole | None = None
    is_active: bool | None = None
    new_password: str | None = Field(default=None, min_length=10, max_length=256)

    @model_validator(mode="before")
    @classmethod
    def accept_patch_aliases(cls, value: Any) -> Any:
        if not isinstance(value, dict):
            return value
        translated = dict(value)
        aliases = {
            "name": "full_name",
            "active": "is_active",
            "reset_password": "new_password",
            "password": "new_password",
        }
        for alias, field in aliases.items():
            if alias in translated:
                alias_value = translated.pop(alias)
                translated.setdefault(field, alias_value)
        return translated

    @field_validator("full_name")
    @classmethod
    def trim_optional_name(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @model_validator(mode="after")
    def validate_patch(self) -> "UserPatchRequest":
        if not self.model_fields_set:
            raise ValueError("At least one user field must be supplied")
        for field in ("full_name", "role", "is_active", "new_password"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        if self.full_name == "":
            raise ValueError("Full name cannot be blank")
        return self


class ORMModel(SchemaBase):
    pass
