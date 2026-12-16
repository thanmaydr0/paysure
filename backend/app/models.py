from datetime import date, datetime
from decimal import Decimal
from enum import Enum

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    FetchedValue,
    ForeignKey,
    Identity,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy import Enum as SAEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.enums import (
    AssetCategory,
    AssetStatus,
    AssignmentAction,
    BillingCycle,
    EmployeeStatus,
    ReminderStatus,
    SubscriptionCategory,
    SubscriptionStatus,
    UserRole,
)
from app.db import Base


def enum_column(enum_class: type[Enum], length: int) -> SAEnum:
    return SAEnum(
        enum_class,
        native_enum=False,
        create_constraint=False,
        validate_strings=True,
        values_callable=lambda values: [str(value.value) for value in values],
        length=length,
    )


class Employee(Base):
    __tablename__ = "employees"
    __table_args__ = (
        CheckConstraint(
            "employment_status IN ('Active', 'Inactive')",
            name="employees_employment_status_check",
        ),
        Index("uq_employees_employee_id_lower", text("lower(employee_id)"), unique=True),
        Index("uq_employees_email_lower", text("lower(email)"), unique=True),
        Index("ix_employees_department", "department"),
        Index("ix_employees_employment_status", "employment_status"),
        Index(
            "ix_employees_name_trgm",
            "employee_name",
            postgresql_using="gin",
            postgresql_ops={"employee_name": "extensions.gin_trgm_ops"},
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    employee_id: Mapped[str] = mapped_column(String(32))
    employee_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254))
    department: Mapped[str] = mapped_column(String(80))
    employment_status: Mapped[EmployeeStatus] = mapped_column(
        enum_column(EmployeeStatus, 16), default=EmployeeStatus.ACTIVE, server_default="Active"
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), server_onupdate=FetchedValue()
    )
    assets: Mapped[list["Asset"]] = relationship(back_populates="assigned_employee")


class Asset(Base):
    __tablename__ = "assets"
    __table_args__ = (
        CheckConstraint(
            "asset_category IN ('Laptop', 'Desktop', 'Mobile Phone', 'Monitor', "
            "'Networking Equipment', 'Accessories', 'Other')",
            name="assets_asset_category_check",
        ),
        CheckConstraint("purchase_price > 0", name="assets_purchase_price_check"),
        CheckConstraint("btrim(serial_number) <> ''", name="ck_assets_serial_number_nonempty"),
        CheckConstraint(
            "warranty_expiry_date >= purchase_date", name="ck_assets_warranty_after_purchase"
        ),
        CheckConstraint(
            "asset_status IN ('Available', 'Assigned', 'Under Maintenance', 'Retired')",
            name="assets_asset_status_check",
        ),
        CheckConstraint(
            "(asset_status = 'Assigned') = (assigned_employee_id IS NOT NULL)",
            name="ck_assets_assignment_status",
        ),
        Index("ix_assets_asset_category", "asset_category"),
        Index("ix_assets_asset_status", "asset_status"),
        Index("ix_assets_assigned_employee_id", "assigned_employee_id"),
        Index("ix_assets_purchase_date", "purchase_date"),
        Index("ix_assets_purchase_price", "purchase_price"),
        Index("ix_assets_warranty_expiry_date", "warranty_expiry_date"),
        Index("ix_assets_serial_number", "serial_number"),
        Index(
            "ix_assets_name_trgm",
            "asset_name",
            postgresql_using="gin",
            postgresql_ops={"asset_name": "extensions.gin_trgm_ops"},
        ),
        Index(
            "ix_assets_code_trgm",
            "asset_code",
            postgresql_using="gin",
            postgresql_ops={"asset_code": "extensions.gin_trgm_ops"},
        ),
        Index(
            "ix_assets_serial_trgm",
            "serial_number",
            postgresql_using="gin",
            postgresql_ops={"serial_number": "extensions.gin_trgm_ops"},
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    asset_code: Mapped[str] = mapped_column(String(32), unique=True)
    asset_name: Mapped[str] = mapped_column(String(120))
    asset_category: Mapped[AssetCategory] = mapped_column(enum_column(AssetCategory, 40))
    brand: Mapped[str] = mapped_column(String(80))
    model: Mapped[str] = mapped_column(String(100))
    serial_number: Mapped[str] = mapped_column(String(100), default="", server_default="")
    purchase_date: Mapped[date] = mapped_column(Date)
    purchase_price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    warranty_expiry_date: Mapped[date] = mapped_column(Date)
    asset_status: Mapped[AssetStatus] = mapped_column(
        enum_column(AssetStatus, 24), default=AssetStatus.AVAILABLE, server_default="Available"
    )
    assigned_employee_id: Mapped[int | None] = mapped_column(
        ForeignKey("employees.id", ondelete="RESTRICT"), nullable=True
    )
    notes: Mapped[str] = mapped_column(Text, default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), server_onupdate=FetchedValue()
    )
    assigned_employee: Mapped[Employee | None] = relationship(back_populates="assets")


class Subscription(Base):
    __tablename__ = "subscriptions"
    __table_args__ = (
        CheckConstraint(
            "subscription_category IN ('Productivity Software', 'Cloud Infrastructure', "
            "'Artificial Intelligence', 'Developer Tools', 'Security', 'Domain and Hosting', "
            "'Communication', 'Other')",
            name="subscriptions_subscription_category_check",
        ),
        CheckConstraint("subscription_cost > 0", name="subscriptions_subscription_cost_check"),
        CheckConstraint(
            "billing_cycle IN ('Monthly', 'Quarterly', 'Half-Yearly', 'Yearly')",
            name="subscriptions_billing_cycle_check",
        ),
        CheckConstraint("total_licenses > 0", name="subscriptions_total_licenses_check"),
        CheckConstraint("used_licenses >= 0", name="subscriptions_used_licenses_check"),
        CheckConstraint(
            "used_licenses <= total_licenses", name="ck_subscriptions_licenses_used_lte_total"
        ),
        CheckConstraint(
            "subscription_status IN ('Active', 'Expired', 'Cancelled')",
            name="subscriptions_subscription_status_check",
        ),
        CheckConstraint(
            "next_renewal_date >= subscription_start_date",
            name="ck_subscriptions_renewal_after_start",
        ),
        Index("ix_subscriptions_status", "subscription_status"),
        Index("ix_subscriptions_billing_cycle", "billing_cycle"),
        Index("ix_subscriptions_category", "subscription_category"),
        Index("ix_subscriptions_next_renewal_date", "next_renewal_date"),
        Index(
            "ix_subscriptions_name_trgm",
            "subscription_name",
            postgresql_using="gin",
            postgresql_ops={"subscription_name": "extensions.gin_trgm_ops"},
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    subscription_name: Mapped[str] = mapped_column(String(120))
    service_provider: Mapped[str] = mapped_column(String(120))
    subscription_category: Mapped[SubscriptionCategory] = mapped_column(
        enum_column(SubscriptionCategory, 40)
    )
    subscription_cost: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    billing_cycle: Mapped[BillingCycle] = mapped_column(enum_column(BillingCycle, 16))
    subscription_start_date: Mapped[date] = mapped_column(Date)
    next_renewal_date: Mapped[date] = mapped_column(Date)
    total_licenses: Mapped[int] = mapped_column(Integer)
    used_licenses: Mapped[int] = mapped_column(Integer)
    subscription_status: Mapped[SubscriptionStatus] = mapped_column(
        enum_column(SubscriptionStatus, 16),
        default=SubscriptionStatus.ACTIVE,
        server_default="Active",
    )
    auto_renewal: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    notes: Mapped[str] = mapped_column(Text, default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), server_onupdate=FetchedValue()
    )


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('admin', 'manager', 'viewer')", name="users_role_check"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    full_name: Mapped[str] = mapped_column(String(120), default="", server_default="")
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[UserRole] = mapped_column(
        enum_column(UserRole, 16), default=UserRole.VIEWER, server_default="viewer"
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), server_onupdate=FetchedValue()
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AssetHistory(Base):
    __tablename__ = "asset_assignment_history"
    __table_args__ = (
        CheckConstraint(
            "action IN ('assigned', 'unassigned')",
            name="asset_assignment_history_action_check",
        ),
        Index("ix_asset_assignment_history_asset_time", "asset_id", text("occurred_at DESC")),
        Index("ix_asset_assignment_history_employee_id", "employee_id"),
        Index("ix_asset_assignment_history_performer_id", "performed_by_user_id"),
        Index("ix_asset_assignment_history_occurred_at", "occurred_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    asset_id: Mapped[int] = mapped_column(ForeignKey("assets.id", ondelete="CASCADE"))
    employee_id: Mapped[int | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"), nullable=True
    )
    action: Mapped[AssignmentAction] = mapped_column(enum_column(AssignmentAction, 16))
    performed_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    note: Mapped[str] = mapped_column(Text, default="", server_default="")
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class RenewalHistory(Base):
    __tablename__ = "subscription_renewal_history"
    __table_args__ = (
        CheckConstraint(
            "billing_cycle IN ('Monthly', 'Quarterly', 'Half-Yearly', 'Yearly')",
            name="subscription_renewal_history_billing_cycle_check",
        ),
        CheckConstraint(
            "cost_at_renewal > 0", name="subscription_renewal_history_cost_at_renewal_check"
        ),
        Index(
            "ix_subscription_renewal_history_subscription_time",
            "subscription_id",
            text("renewed_at DESC"),
        ),
        Index("ix_subscription_renewal_history_performer_id", "performed_by_user_id"),
        Index("ix_subscription_renewal_history_renewed_at", "renewed_at"),
        UniqueConstraint("idempotency_key", name="uq_subscription_renewal_history_idempotency_key"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    subscription_id: Mapped[int] = mapped_column(ForeignKey("subscriptions.id", ondelete="CASCADE"))
    previous_renewal_date: Mapped[date] = mapped_column(Date)
    new_renewal_date: Mapped[date] = mapped_column(Date)
    billing_cycle: Mapped[BillingCycle] = mapped_column(enum_column(BillingCycle, 16))
    cost_at_renewal: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    performed_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    idempotency_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    renewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TechnologyBudget(Base):
    __tablename__ = "budgets"
    __table_args__ = (
        CheckConstraint("EXTRACT(DAY FROM month) = 1", name="budgets_month_check"),
        CheckConstraint("amount >= 0", name="budgets_amount_check"),
        Index("ix_budgets_month", "month"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    month: Mapped[date] = mapped_column(Date, unique=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), server_onupdate=FetchedValue()
    )


class ReminderLog(Base):
    __tablename__ = "reminder_log"
    __table_args__ = (
        CheckConstraint("days_before > 0", name="reminder_log_days_before_check"),
        CheckConstraint(
            "status IN ('sent', 'failed', 'skipped')", name="reminder_log_status_check"
        ),
        UniqueConstraint(
            "subscription_id",
            "renewal_date",
            "days_before",
            "recipient",
            name="uq_reminder_log_delivery",
        ),
        Index("ix_reminder_log_subscription_id", "subscription_id"),
        Index("ix_reminder_log_renewal_date", "renewal_date"),
        Index("ix_reminder_log_sent_at", "sent_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    subscription_id: Mapped[int] = mapped_column(ForeignKey("subscriptions.id", ondelete="CASCADE"))
    renewal_date: Mapped[date] = mapped_column(Date)
    days_before: Mapped[int] = mapped_column(Integer)
    recipient: Mapped[str] = mapped_column(Text)
    status: Mapped[ReminderStatus] = mapped_column(enum_column(ReminderStatus, 8))
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AppSetting(Base):
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), server_onupdate=FetchedValue()
    )
