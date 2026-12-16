from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from fastapi.testclient import TestClient
from pytest import MonkeyPatch

from app.core.config import settings


def create_subscription(
    client: TestClient,
    headers: dict[str, str],
    *,
    name: str,
    renewal_date: date,
    status: str = "Active",
    provider: str = "Provider",
    cost: str = "10000.00",
    cycle: str = "Monthly",
    total_licenses: int = 20,
    used_licenses: int = 10,
) -> dict[str, Any]:
    response = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "subscription_name": name,
            "service_provider": provider,
            "subscription_category": "Productivity Software",
            "subscription_cost": cost,
            "billing_cycle": cycle,
            "subscription_start_date": "2025-01-01",
            "next_renewal_date": renewal_date.isoformat(),
            "total_licenses": total_licenses,
            "used_licenses": used_licenses,
            "subscription_status": status,
            "auto_renewal": True,
            "notes": "",
        },
    )
    assert response.status_code == 201, response.json()
    return response.json()["data"]


def create_asset(
    client: TestClient,
    headers: dict[str, str],
    *,
    code: str,
    warranty_date: date,
    purchase_price: str,
) -> dict[str, Any]:
    response = client.post(
        "/api/assets",
        headers=headers,
        json={
            "asset_code": code,
            "asset_name": f"Asset {code}",
            "asset_category": "Laptop",
            "brand": "Example",
            "model": "Model 1",
            "serial_number": f"SER-{code}",
            "purchase_date": "2025-01-01",
            "purchase_price": purchase_price,
            "warranty_expiry_date": warranty_date.isoformat(),
            "notes": "",
        },
    )
    assert response.status_code == 201, response.json()
    return response.json()["data"]


def test_empty_dashboard_has_zero_values_and_stable_shapes(
    client: TestClient, admin_headers: dict[str, str], monkeypatch: MonkeyPatch
) -> None:

    viewer_token = client.post(
        "/api/auth/login",
        json={"email": "viewer@example.com", "password": "viewer-secret"},
    ).json()["data"]["access_token"]
    viewer_headers = {"Authorization": f"Bearer {viewer_token}"}
    monkeypatch.setenv("APP_FAKE_TODAY", "2026-01-15")
    monkeypatch.setattr(settings, "app_fake_today", "2026-01-15")
    summary = client.get("/api/dashboard/summary", headers=admin_headers).json()["data"]
    assert set(summary) == {
        "total_assets",
        "assigned_assets",
        "available_assets",
        "assets_under_maintenance",
        "retired_assets",
        "total_asset_purchase_value",
        "purchase_value_excluding_retired",
        "active_subscriptions",
        "monthly_subscription_expense",
        "annual_subscription_expense",
        "subscriptions_renewing_within_30_days",
        "overdue_subscription_renewals",
        "assets_warranty_expiring_within_30_days",
        "total_unused_licenses",
        "monthly_unused_license_cost",
        "low_utilization_subscriptions",
        "generated_at",
        "as_of_date",
        "budget_month_amount",
        "budget_remaining",
        "budget_used_percent",
    }
    for key in (
        "total_assets",
        "assigned_assets",
        "available_assets",
        "assets_under_maintenance",
        "retired_assets",
        "active_subscriptions",
        "subscriptions_renewing_within_30_days",
        "overdue_subscription_renewals",
        "assets_warranty_expiring_within_30_days",
        "total_unused_licenses",
        "low_utilization_subscriptions",
    ):
        assert summary[key] == 0
    for key in (
        "total_asset_purchase_value",
        "purchase_value_excluding_retired",
        "monthly_subscription_expense",
        "annual_subscription_expense",
        "monthly_unused_license_cost",
    ):
        assert summary[key] == "0.00"
    assert summary["as_of_date"] == "2026-01-15"
    assert summary["generated_at"] == "2026-01-15T00:00:00+05:30"
    assert summary["budget_month_amount"] == settings.default_monthly_budget
    assert summary["budget_remaining"] == settings.default_monthly_budget
    assert summary["budget_used_percent"] == 0.0

    expenses = client.get("/api/dashboard/expenses", headers=admin_headers).json()["data"]
    assert set(expenses) == {
        "by_category",
        "by_provider",
        "license_utilization",
        "assets_by_category",
        "assets_by_status",
        "monthly_vs_budget",
    }
    assert expenses["by_category"] == []
    assert expenses["by_provider"] == []
    assert expenses["license_utilization"] == []
    assert len(expenses["monthly_vs_budget"]) == 12
    assert all(
        row["budget"] == settings.default_monthly_budget for row in expenses["monthly_vs_budget"]
    )
    assert all(row["count"] == 0 for row in expenses["assets_by_category"])
    assert all(row["count"] == 0 for row in expenses["assets_by_status"])
    assert {row["label"] for row in expenses["assets_by_category"]} == {
        "Laptop",
        "Desktop",
        "Mobile Phone",
        "Monitor",
        "Networking Equipment",
        "Accessories",
        "Other",
    }
    assert {row["label"] for row in expenses["assets_by_status"]} == {
        "Available",
        "Assigned",
        "Under Maintenance",
        "Retired",
    }

    renewals = client.get("/api/dashboard/upcoming-renewals", headers=admin_headers).json()["data"]
    warranties = client.get("/api/dashboard/warranty-expiries", headers=admin_headers).json()[
        "data"
    ]
    assert renewals["upcoming"] == renewals["overdue"] == []
    assert warranties["upcoming"] == warranties["overdue"] == []

    budget_response = client.patch(
        "/api/budget",
        headers=admin_headers,
        json={"monthly_amount": "125000.50"},
    )
    assert budget_response.status_code == 200
    budgeted_summary = client.get("/api/dashboard/summary", headers=admin_headers).json()["data"]
    assert budgeted_summary["budget_month_amount"] == "125000.50"
    assert budgeted_summary["budget_remaining"] == "125000.50"
    assert budgeted_summary["budget_used_percent"] == 0.0
    zero_budget_response = client.patch(
        "/api/budget",
        headers=admin_headers,
        json={"monthly_amount": "0.00"},
    )
    assert zero_budget_response.status_code == 200
    zero_budget_summary = client.get("/api/dashboard/summary", headers=admin_headers).json()["data"]
    assert zero_budget_summary["budget_month_amount"] == "0.00"
    assert zero_budget_summary["budget_remaining"] == "0.00"
    assert zero_budget_summary["budget_used_percent"] == 0.0

    for path in (
        "/api/dashboard/summary",
        "/api/dashboard/expenses",
        "/api/dashboard/upcoming-renewals",
        "/api/dashboard/warranty-expiries",
    ):
        assert client.get(path, headers=viewer_headers).status_code == 200


def test_dashboard_boundaries_status_exclusions_and_retired_purchase_value(
    client: TestClient, admin_headers: dict[str, str], monkeypatch: MonkeyPatch
) -> None:

    monkeypatch.setenv("APP_FAKE_TODAY", "2026-01-15")
    monkeypatch.setattr(settings, "app_fake_today", "2026-01-15")
    today = date(2026, 1, 15)
    for name, offset in (
        ("Overdue", -1),
        ("Due today", 0),
        ("Due day 30", 30),
        ("Due day 31", 31),
    ):
        create_subscription(
            client,
            admin_headers,
            name=name,
            renewal_date=today + timedelta(days=offset),
            used_licenses=9 if name == "Due day 31" else 10,
        )
    create_subscription(
        client,
        admin_headers,
        name="Cancelled today",
        renewal_date=today,
        status="Cancelled",
    )
    create_subscription(
        client,
        admin_headers,
        name="Expired overdue",
        renewal_date=today - timedelta(days=1),
        status="Expired",
    )

    employee = client.post(
        "/api/employees",
        headers=admin_headers,
        json={
            "employee_id": "DASH-1",
            "employee_name": "Asha Rao",
            "email": "dashboard@example.com",
            "department": "Engineering",
            "employment_status": "Active",
        },
    ).json()["data"]
    asset_today = create_asset(
        client,
        admin_headers,
        code="DASH-TODAY",
        warranty_date=today,
        purchase_price="100.00",
    )
    client.post(
        f"/api/assets/{asset_today['id']}/assign",
        headers=admin_headers,
        json={"employee_id": employee["id"]},
    )
    create_asset(
        client,
        admin_headers,
        code="DASH-30",
        warranty_date=today + timedelta(days=30),
        purchase_price="200.00",
    )
    create_asset(
        client,
        admin_headers,
        code="DASH-31",
        warranty_date=today + timedelta(days=31),
        purchase_price="300.00",
    )
    create_asset(
        client,
        admin_headers,
        code="DASH-OVERDUE",
        warranty_date=today - timedelta(days=1),
        purchase_price="400.00",
    )
    retired = create_asset(
        client,
        admin_headers,
        code="DASH-RETIRED",
        warranty_date=today + timedelta(days=5),
        purchase_price="500.00",
    )
    client.patch(
        f"/api/assets/{retired['id']}",
        headers=admin_headers,
        json={"asset_status": "Retired"},
    )

    summary = client.get("/api/dashboard/summary", headers=admin_headers).json()["data"]
    assert summary["total_assets"] == 5
    assert summary["assigned_assets"] == 1
    assert summary["available_assets"] == 3
    assert summary["assets_under_maintenance"] == 0
    assert summary["active_subscriptions"] == 4
    assert summary["subscriptions_renewing_within_30_days"] == 2
    assert summary["overdue_subscription_renewals"] == 1
    assert summary["low_utilization_subscriptions"] == 1
    assert summary["assets_warranty_expiring_within_30_days"] == 2
    assert summary["total_asset_purchase_value"] == "1500.00"
    assert summary["purchase_value_excluding_retired"] == "1000.00"
    assert summary["retired_assets"] == 1

    renewals = client.get("/api/dashboard/upcoming-renewals?days=30", headers=admin_headers).json()[
        "data"
    ]
    assert [item["name"] for item in renewals["overdue"]] == ["Overdue"]
    assert {item["name"] for item in renewals["upcoming"]} == {
        "Due today",
        "Due day 30",
    }
    assert renewals["upcoming"][0]["days_until"] == 0
    assert all(
        item["name"] not in {"Cancelled today", "Expired overdue"}
        for group in (renewals["overdue"], renewals["upcoming"])
        for item in group
    )
    today_only = client.get(
        "/api/dashboard/upcoming-renewals?days=0", headers=admin_headers
    ).json()["data"]
    assert [item["name"] for item in today_only["upcoming"]] == ["Due today"]
    day_31 = client.get("/api/dashboard/upcoming-renewals?days=31", headers=admin_headers).json()[
        "data"
    ]
    assert {item["name"] for item in day_31["upcoming"]} == {
        "Due today",
        "Due day 30",
        "Due day 31",
    }
    assert (
        client.get("/api/dashboard/upcoming-renewals?days=366", headers=admin_headers).status_code
        == 422
    )

    warranty_data = client.get(
        "/api/dashboard/warranty-expiries?days=30", headers=admin_headers
    ).json()["data"]
    assert [item["asset_code"] for item in warranty_data["overdue"]] == ["DASH-OVERDUE"]
    assert {item["asset_code"] for item in warranty_data["upcoming"]} == {
        "DASH-TODAY",
        "DASH-30",
    }
    assert warranty_data["upcoming"][0]["assigned_employee"]["id"] == employee["id"]
    assert all(item["asset_code"] != "DASH-RETIRED" for item in warranty_data["upcoming"])

    expenses = client.get("/api/dashboard/expenses", headers=admin_headers).json()["data"]
    assert sum(item["subscription_count"] for item in expenses["by_category"]) == 4
    assert sum(item["subscription_count"] for item in expenses["by_provider"]) == 4
    assert len(expenses["license_utilization"]) == 4
    assert {item["name"] for item in expenses["license_utilization"]} == {
        "Overdue",
        "Due today",
        "Due day 30",
        "Due day 31",
    }
    for series in (expenses["by_category"], expenses["by_provider"]):
        assert sum(Decimal(item["monthly_cost"]) for item in series) == Decimal(
            summary["monthly_subscription_expense"]
        )
        assert sum(Decimal(item["annual_cost"]) for item in series) == Decimal(
            summary["annual_subscription_expense"]
        )
        assert [Decimal(item["monthly_cost"]) for item in series] == sorted(
            (Decimal(item["monthly_cost"]) for item in series), reverse=True
        )
    for series in (expenses["assets_by_category"], expenses["assets_by_status"]):
        assert sum(item["count"] for item in series) == summary["total_assets"]
        assert sum(Decimal(item["purchase_value"]) for item in series) == Decimal(
            summary["total_asset_purchase_value"]
        )
    assert next(item for item in expenses["license_utilization"] if item["name"] == "Due day 31")[
        "low"
    ]


def test_assignment_three_subscription_example_and_other_provider_bucket(
    client: TestClient, admin_headers: dict[str, str], monkeypatch: MonkeyPatch
) -> None:

    monkeypatch.setenv("APP_FAKE_TODAY", "2026-01-15")
    monkeypatch.setattr(settings, "app_fake_today", "2026-01-15")
    renewal = date(2027, 1, 15)
    for name, provider, cost, cycle in (
        ("Workspace", "Google", "10000.00", "Monthly"),
        ("GitHub", "GitHub", "24000.00", "Yearly"),
        ("Cloud Hosting", "Cloud", "30000.00", "Quarterly"),
    ):
        create_subscription(
            client,
            admin_headers,
            name=name,
            provider=provider,
            cost=cost,
            cycle=cycle,
            renewal_date=renewal,
        )

    summary = client.get("/api/dashboard/summary", headers=admin_headers).json()["data"]
    expenses = client.get("/api/dashboard/expenses", headers=admin_headers).json()["data"]
    assert summary["monthly_subscription_expense"] == "22000.00"
    assert summary["annual_subscription_expense"] == "264000.00"
    for series in (expenses["by_category"], expenses["by_provider"]):
        assert sum(Decimal(item["monthly_cost"]) for item in series) == Decimal("22000.00")
        assert sum(Decimal(item["annual_cost"]) for item in series) == Decimal("264000.00")

    for index in range(10):
        create_subscription(
            client,
            admin_headers,
            name=f"Provider service {index}",
            provider=f"Provider {index:02d}",
            cost=f"{10000 + index * 100:.2f}",
            renewal_date=renewal,
        )
    providers = client.get("/api/dashboard/expenses", headers=admin_headers).json()["data"][
        "by_provider"
    ]
    assert len(providers) == 8
    assert sum(item["provider"] == "Other" for item in providers) == 1
    assert sum(item["subscription_count"] for item in providers) == 13
