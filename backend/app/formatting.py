from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from app.core.schema import serialize_datetime
from app.core.time import today_ist
from app.models import Asset, AssetHistory, Employee, RenewalHistory, Subscription

CENT = Decimal("0.01")


def money_string(value: Decimal) -> str:
    return str(value.quantize(CENT, rounding=ROUND_HALF_UP))


def employee_data(employee: Employee) -> dict[str, Any]:
    return {
        "id": employee.id,
        "employee_id": employee.employee_id,
        "employee_name": employee.employee_name,
        "email": employee.email,
        "department": employee.department,
        "employment_status": employee.employment_status,
        "created_at": employee.created_at,
        "updated_at": employee.updated_at,
        "assigned_asset_count": len(employee.assets),
    }


def employee_detail_data(employee: Employee, assigned_since: dict[int, Any]) -> dict[str, Any]:
    assets = sorted(employee.assets, key=lambda asset: asset.asset_code)
    count = len(assets)
    result = employee_data(employee)
    result["assigned_assets"] = [
        {
            "id": asset.id,
            "asset_code": asset.asset_code,
            "asset_name": asset.asset_name,
            "asset_category": asset.asset_category,
            "assigned_since": (
                serialize_datetime(assigned_since[asset.id])
                if assigned_since.get(asset.id) is not None
                else None
            ),
        }
        for asset in assets
    ]
    result["counts"] = {"assigned_assets": count}
    return result


def asset_data(asset: Asset) -> dict[str, Any]:
    today = today_ist()
    if asset.warranty_expiry_date < today:
        warranty_status = "Expired"
    elif asset.warranty_expiry_date <= today + timedelta(days=30):
        warranty_status = "Expiring soon"
    else:
        warranty_status = "Valid"
    return {
        "id": asset.id,
        "asset_code": asset.asset_code,
        "asset_name": asset.asset_name,
        "asset_category": asset.asset_category,
        "brand": asset.brand,
        "model": asset.model,
        "serial_number": asset.serial_number,
        "purchase_date": asset.purchase_date,
        "purchase_price": money_string(asset.purchase_price),
        "warranty_expiry_date": asset.warranty_expiry_date,
        "warranty_status": warranty_status,
        "asset_status": asset.asset_status,
        "assigned_employee_id": asset.assigned_employee_id,
        "assigned_employee": {
            "id": asset.assigned_employee.id,
            "employee_id": asset.assigned_employee.employee_id,
            "employee_name": asset.assigned_employee.employee_name,
        }
        if asset.assigned_employee
        else None,
        "notes": asset.notes,
        "created_at": asset.created_at,
        "updated_at": asset.updated_at,
    }


def asset_history_data(history: AssetHistory) -> dict[str, Any]:
    return {
        "id": history.id,
        "action": history.action,
        "employee_id": history.employee_id,
        "performed_by_user_id": history.performed_by_user_id,
        "note": history.note,
        "occurred_at": history.occurred_at,
    }


def subscription_data(subscription: Subscription, today: date | None = None) -> dict[str, Any]:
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

    today_value = today or today_ist()
    active = subscription.subscription_status == "Active"
    unused = unused_license_count(subscription.total_licenses, subscription.used_licenses)
    monthly = monthly_equivalent_cost(subscription.subscription_cost, subscription.billing_cycle)
    annual = annual_equivalent_cost(subscription.subscription_cost, subscription.billing_cycle)
    return {
        "id": subscription.id,
        "subscription_name": subscription.subscription_name,
        "service_provider": subscription.service_provider,
        "subscription_category": subscription.subscription_category,
        "subscription_cost": money_string(subscription.subscription_cost),
        "monthly_equivalent_cost": money_string(monthly),
        "annual_equivalent_cost": money_string(annual),
        "excluded_from_totals": not active,
        "billing_cycle": subscription.billing_cycle,
        "subscription_start_date": subscription.subscription_start_date,
        "next_renewal_date": subscription.next_renewal_date,
        "total_licenses": subscription.total_licenses,
        "used_licenses": subscription.used_licenses,
        "unused_licenses": unused,
        "license_utilization_percent": float(
            license_utilization_percent(subscription.total_licenses, subscription.used_licenses)
        ),
        "low_utilization": is_low_utilization(
            subscription.total_licenses, subscription.used_licenses
        ),
        "estimated_unused_license_monthly_cost": money_string(
            estimated_unused_monthly_cost(
                subscription.subscription_cost,
                subscription.billing_cycle,
                subscription.total_licenses,
                subscription.used_licenses,
                subscription.subscription_status,
            )
        ),
        "days_until_renewal": days_until_renewal(subscription.next_renewal_date, today_value),
        "renewal_state": renewal_state(
            subscription.subscription_status, subscription.next_renewal_date, today_value
        ),
        "subscription_status": subscription.subscription_status,
        "auto_renewal": subscription.auto_renewal,
        "notes": subscription.notes,
        "created_at": subscription.created_at,
        "updated_at": subscription.updated_at,
    }


def renewal_history_data(history: RenewalHistory) -> dict[str, Any]:
    return {
        "id": history.id,
        "previous_renewal_date": history.previous_renewal_date,
        "next_renewal_date": history.new_renewal_date,
        "billing_cycle": history.billing_cycle,
        "cost_at_renewal": money_string(history.cost_at_renewal),
        "performed_by_user_id": history.performed_by_user_id,
        "renewed_at": history.renewed_at,
    }
