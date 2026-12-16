from enum import StrEnum


class StringEnum(StrEnum):
    """A string-backed enum suitable for API and database values."""


class EmployeeStatus(StringEnum):
    ACTIVE = "Active"
    INACTIVE = "Inactive"


class AssetCategory(StringEnum):
    LAPTOP = "Laptop"
    DESKTOP = "Desktop"
    MOBILE_PHONE = "Mobile Phone"
    MONITOR = "Monitor"
    NETWORKING_EQUIPMENT = "Networking Equipment"
    ACCESSORIES = "Accessories"
    OTHER = "Other"


class AssetStatus(StringEnum):
    AVAILABLE = "Available"
    ASSIGNED = "Assigned"
    UNDER_MAINTENANCE = "Under Maintenance"
    RETIRED = "Retired"


class SubscriptionCategory(StringEnum):
    PRODUCTIVITY_SOFTWARE = "Productivity Software"
    CLOUD_INFRASTRUCTURE = "Cloud Infrastructure"
    ARTIFICIAL_INTELLIGENCE = "Artificial Intelligence"
    DEVELOPER_TOOLS = "Developer Tools"
    SECURITY = "Security"
    DOMAIN_AND_HOSTING = "Domain and Hosting"
    COMMUNICATION = "Communication"
    OTHER = "Other"


class BillingCycle(StringEnum):
    MONTHLY = "Monthly"
    QUARTERLY = "Quarterly"
    HALF_YEARLY = "Half-Yearly"
    YEARLY = "Yearly"


class SubscriptionStatus(StringEnum):
    ACTIVE = "Active"
    EXPIRED = "Expired"
    CANCELLED = "Cancelled"


class UserRole(StringEnum):
    ADMIN = "admin"
    MANAGER = "manager"
    VIEWER = "viewer"


class AssignmentAction(StringEnum):
    ASSIGNED = "assigned"
    UNASSIGNED = "unassigned"


class ReminderStatus(StringEnum):
    SENT = "sent"
    FAILED = "failed"
    SKIPPED = "skipped"
