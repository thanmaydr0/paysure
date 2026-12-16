from datetime import date, timedelta
from email.message import EmailMessage
from typing import Self

from fastapi.testclient import TestClient
from pytest import MonkeyPatch


def employee_payload(employee_id: str = "PA-1001") -> dict[str, object]:
    return {
        "employee_id": employee_id,
        "employee_name": "Asha Rao",
        "email": f"{employee_id.lower()}@example.com",
        "department": "Engineering",
        "employment_status": "Active",
    }


def asset_payload(code: str = "AST-100") -> dict[str, object]:
    return {
        "asset_code": code,
        "asset_name": "Work laptop",
        "asset_category": "Laptop",
        "brand": "Lenovo",
        "model": "T14",
        "serial_number": f"SER-{code}",
        "purchase_date": "2025-01-01",
        "purchase_price": "1250.00",
        "warranty_expiry_date": "2027-01-01",
        "notes": "",
    }


def subscription_payload(**overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "subscription_name": "Workspace",
        "service_provider": "Example",
        "subscription_category": "Productivity Software",
        "subscription_cost": "10000.00",
        "billing_cycle": "Monthly",
        "subscription_start_date": "2025-01-01",
        "next_renewal_date": "2025-01-31",
        "total_licenses": 20,
        "used_licenses": 10,
        "subscription_status": "Active",
        "auto_renewal": True,
        "notes": "",
    }
    payload.update(overrides)
    return payload


def test_employee_crud_filters_and_invalid_ids(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    created = client.post("/api/employees", json=employee_payload(), headers=admin_headers)
    assert created.status_code == 201
    employee_id = created.json()["data"]["id"]
    assert created.json()["data"]["employee_id"] == "PA-1001"
    assert (
        client.get("/api/employees?department=Engineering", headers=admin_headers).json()["meta"][
            "total"
        ]
        == 1
    )
    assert (
        client.patch(
            f"/api/employees/{employee_id}",
            json={"department": "Product"},
            headers=admin_headers,
        ).json()["data"]["department"]
        == "Product"
    )
    missing = client.get("/api/employees/999", headers=admin_headers)
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "employee_not_found"
    invalid = client.get("/api/employees/not-an-id", headers=admin_headers)
    assert invalid.status_code == 422
    assert "error" in invalid.json()


def test_asset_assignment_status_changes_and_history(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    employee = client.post("/api/employees", json=employee_payload(), headers=admin_headers).json()[
        "data"
    ]
    asset_response = client.post("/api/assets", json=asset_payload(), headers=admin_headers)
    assert asset_response.status_code == 201
    asset_id = asset_response.json()["data"]["id"]
    assert asset_response.json()["data"]["asset_status"] == "Available"
    assigned = client.post(
        f"/api/assets/{asset_id}/assign",
        json={"employee_id": employee["id"]},
        headers=admin_headers,
    )
    assert assigned.status_code == 200
    assert assigned.json()["data"]["asset_status"] == "Assigned"
    already_assigned = client.post(
        f"/api/assets/{asset_id}/assign",
        json={"employee_id": employee["id"]},
        headers=admin_headers,
    )
    assert already_assigned.status_code == 409
    conflict = client.patch(
        f"/api/assets/{asset_id}",
        json={"asset_status": "Assigned"},
        headers=admin_headers,
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "use_assign_endpoint"
    forbidden_field = client.patch(
        f"/api/assets/{asset_id}",
        json={"assigned_employee_id": None},
        headers=admin_headers,
    )
    assert forbidden_field.status_code == 422
    changed = client.patch(
        f"/api/assets/{asset_id}",
        json={"asset_status": "Under Maintenance"},
        headers=admin_headers,
    )
    assert changed.json()["data"]["assigned_employee_id"] is None
    history = client.get(f"/api/assets/{asset_id}/history", headers=admin_headers).json()["data"]
    assert len(history) == 2
    assert history[0]["action"] == "unassigned"


def test_inactive_employee_cannot_keep_assets(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    employee = client.post("/api/employees", json=employee_payload(), headers=admin_headers).json()[
        "data"
    ]
    asset = client.post("/api/assets", json=asset_payload(), headers=admin_headers).json()["data"]
    client.post(
        f"/api/assets/{asset['id']}/assign",
        json={"employee_id": employee["id"]},
        headers=admin_headers,
    )
    response = client.patch(
        f"/api/employees/{employee['id']}",
        json={"employment_status": "Inactive"},
        headers=admin_headers,
    )
    assert response.status_code == 409
    assert "AST-100" in response.json()["error"]["message"]


def test_inactive_employee_cannot_receive_assignment(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    employee_data = {**employee_payload(), "employment_status": "Inactive"}
    employee = client.post("/api/employees", json=employee_data, headers=admin_headers).json()[
        "data"
    ]
    asset = client.post("/api/assets", json=asset_payload(), headers=admin_headers).json()["data"]
    response = client.post(
        f"/api/assets/{asset['id']}/assign",
        json={"employee_id": employee["id"]},
        headers=admin_headers,
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "employee_inactive"


def test_asset_validations_filters_and_qr(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    invalid = client.post(
        "/api/assets",
        json={**asset_payload(), "purchase_price": "0.00"},
        headers=admin_headers,
    )
    assert invalid.status_code == 422
    date_invalid = client.post(
        "/api/assets",
        json={**asset_payload(), "warranty_expiry_date": "2024-01-01"},
        headers=admin_headers,
    )
    assert date_invalid.status_code == 422
    asset = client.post("/api/assets", json=asset_payload(), headers=admin_headers).json()["data"]
    assert (
        client.get("/api/assets?q=SER-AST-100&category=Laptop", headers=admin_headers).json()[
            "meta"
        ]["total"]
        == 1
    )
    qr = client.get(f"/api/assets/{asset['id']}/qr.png", headers=admin_headers)
    assert qr.status_code == 200
    assert qr.headers["content-type"] == "image/png"


def test_subscription_renewal_and_cost_exclusions(
    client: TestClient, admin_headers: dict[str, str], monkeypatch: MonkeyPatch
) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "app_fake_today", "2026-01-15")
    created = client.post(
        "/api/subscriptions",
        json=subscription_payload(next_renewal_date="2026-01-31"),
        headers=admin_headers,
    )
    assert created.status_code == 201
    subscription_id = created.json()["data"]["id"]
    renewed = client.post(f"/api/subscriptions/{subscription_id}/renew", headers=admin_headers)
    assert renewed.json()["data"]["subscription"]["next_renewal_date"] == "2026-02-28"
    assert (
        len(
            client.get(
                f"/api/subscriptions/{subscription_id}/history", headers=admin_headers
            ).json()["data"]
        )
        == 1
    )
    client.post(
        "/api/subscriptions",
        json=subscription_payload(subscription_name="Cancelled", subscription_status="Cancelled"),
        headers=admin_headers,
    )
    client.post(
        "/api/subscriptions",
        json=subscription_payload(subscription_name="Expired", subscription_status="Expired"),
        headers=admin_headers,
    )
    summary = client.get("/api/dashboard/summary", headers=admin_headers).json()["data"]
    assert summary["active_subscriptions"] == 1
    assert summary["monthly_subscription_expense"] == "10000.00"
    assert summary["total_unused_licenses"] == 10
    assert summary["monthly_unused_license_cost"] == "5000.00"


def test_subscription_validation_and_rbac(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    invalid = client.post(
        "/api/subscriptions",
        json=subscription_payload(used_licenses=21),
        headers=admin_headers,
    )
    assert invalid.status_code == 422
    assert "error" in invalid.json()
    no_auth = client.get("/api/dashboard/summary")
    assert no_auth.status_code == 401
    viewer_token = client.post(
        "/api/auth/login",
        json={"email": "viewer@example.com", "password": "viewer-secret"},
    ).json()["data"]["access_token"]
    viewer_headers = {"Authorization": f"Bearer {viewer_token}"}
    assert client.get("/api/assets", headers=viewer_headers).status_code == 200
    assert (
        client.post("/api/assets", json=asset_payload(), headers=viewer_headers).status_code == 403
    )


def test_csv_exports(client: TestClient, admin_headers: dict[str, str]) -> None:
    client.post("/api/employees", json=employee_payload(), headers=admin_headers)
    client.post("/api/assets", json=asset_payload(), headers=admin_headers)
    client.post("/api/subscriptions", json=subscription_payload(), headers=admin_headers)
    for url in (
        "/api/export/employees.csv",
        "/api/export/assets.csv",
        "/api/export/subscriptions.csv",
    ):
        response = client.get(url, headers=admin_headers)
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/csv")


def test_duplicate_employee_values_return_conflict(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    assert (
        client.post("/api/employees", json=employee_payload(), headers=admin_headers).status_code
        == 201
    )
    duplicate = client.post("/api/employees", json=employee_payload(), headers=admin_headers)
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "uniqueness_conflict"


def test_malformed_json_uses_bad_request_envelope(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    response = client.post(
        "/api/employees",
        content="{not-json}",
        headers={**admin_headers, "Content-Type": "application/json"},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "malformed_request"


def test_monthly_cost_sums_full_precision_before_rounding(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    for index in range(6):
        response = client.post(
            "/api/subscriptions",
            json=subscription_payload(
                subscription_name=f"Tiny annual {index}",
                subscription_cost="0.05",
                billing_cycle="Yearly",
            ),
            headers=admin_headers,
        )
        assert response.status_code == 201
    summary = client.get("/api/dashboard/summary", headers=admin_headers).json()["data"]
    assert summary["monthly_subscription_expense"] == "0.03"
    assert summary["annual_subscription_expense"] == "0.30"


def test_license_recommendation_threshold_is_strictly_below_fifty_percent(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    client.post(
        "/api/subscriptions",
        json=subscription_payload(
            subscription_name="Exactly half used", total_licenses=2, used_licenses=1
        ),
        headers=admin_headers,
    )
    client.post(
        "/api/subscriptions",
        json=subscription_payload(
            subscription_name="Below half used", total_licenses=3, used_licenses=1
        ),
        headers=admin_headers,
    )
    client.post(
        "/api/subscriptions",
        json=subscription_payload(
            subscription_name="Cancelled empty seats",
            total_licenses=5,
            used_licenses=0,
            subscription_status="Cancelled",
        ),
        headers=admin_headers,
    )
    results = client.get("/api/dashboard/recommendations", headers=admin_headers).json()["data"]
    assert [item["subscription_name"] for item in results] == ["Below half used"]


def test_budget_administration_and_user_creation(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    budget = client.patch(
        "/api/budget", json={"monthly_amount": "125000.50"}, headers=admin_headers
    )
    assert budget.json()["data"]["monthly_amount"] == "125000.50"
    created = client.post(
        "/api/users",
        json={
            "email": "manager@example.com",
            "full_name": "Test Manager",
            "role": "manager",
            "password": "manager-password",
        },
        headers=admin_headers,
    )
    assert created.status_code == 201
    token = client.post(
        "/api/auth/login",
        json={"email": "manager@example.com", "password": "manager-password"},
    ).json()["data"]["access_token"]
    assert token


def test_renewal_email_dispatch_uses_smtp_and_logs_success(
    client: TestClient, admin_headers: dict[str, str], monkeypatch: MonkeyPatch
) -> None:
    from app import services
    from app.core.config import settings

    monkeypatch.setattr(settings, "app_fake_today", "2026-01-15")
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "smtp_from", "inventory@example.com")
    monkeypatch.setattr(settings, "smtp_use_tls", True)

    class FakeSMTP:
        def __init__(self, host: str, port: int, timeout: int) -> None:
            assert host == "smtp.example.com"
            assert port == 587
            assert timeout == 10

        def __enter__(self) -> Self:
            return self

        def __exit__(self, *_args: object) -> None:
            return None

        def starttls(self) -> None:
            return None

        def login(self, _username: str, _password: str) -> None:
            return None

        def send_message(self, message: EmailMessage) -> None:
            assert message["To"] == "ops@example.com"

    monkeypatch.setattr(services.smtplib, "SMTP", FakeSMTP)
    client.post(
        "/api/subscriptions",
        json=subscription_payload(next_renewal_date="2026-01-20"),
        headers=admin_headers,
    )
    response = client.post(
        "/api/dashboard/send-renewal-reminders?recipient=ops%40example.com",
        headers=admin_headers,
    )
    assert response.status_code == 200
    assert response.json()["data"]["sent"] == 1


def test_inclusive_ist_renewal_and_warranty_windows(
    client: TestClient, admin_headers: dict[str, str], monkeypatch: MonkeyPatch
) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "app_fake_today", "2026-01-15")
    for name, offset in (
        ("Due today", 0),
        ("Due day thirty", 30),
        ("Due day thirty one", 31),
        ("Overdue", -1),
    ):
        client.post(
            "/api/subscriptions",
            json=subscription_payload(
                subscription_name=name,
                next_renewal_date=(date(2026, 1, 15) + timedelta(days=offset)).isoformat(),
            ),
            headers=admin_headers,
        )
    today_asset = client.post(
        "/api/assets",
        json={**asset_payload("AST-TODAY"), "warranty_expiry_date": "2026-01-15"},
        headers=admin_headers,
    ).json()["data"]
    client.post(
        "/api/assets",
        json={**asset_payload("AST-DAY30"), "warranty_expiry_date": "2026-02-14"},
        headers=admin_headers,
    ).json()["data"]
    day_thirty_one = client.post(
        "/api/assets",
        json={**asset_payload("AST-DAY31"), "warranty_expiry_date": "2026-02-15"},
        headers=admin_headers,
    ).json()["data"]
    retired = client.post(
        "/api/assets",
        json={**asset_payload("AST-RETIRED"), "warranty_expiry_date": "2026-01-20"},
        headers=admin_headers,
    ).json()["data"]
    client.patch(
        f"/api/assets/{retired['id']}",
        json={"asset_status": "Retired"},
        headers=admin_headers,
    )
    overview = client.get("/api/dashboard/upcoming-renewals", headers=admin_headers).json()["data"]
    assert [item["name"] for item in overview["overdue"]] == ["Overdue"]
    assert {item["name"] for item in overview["upcoming"]} == {
        "Due today",
        "Due day thirty",
    }
    warranty_response = client.get(
        "/api/dashboard/warranty-expiries", headers=admin_headers
    ).json()["data"]
    assert {item["asset_code"] for item in warranty_response["upcoming"]} == {
        "AST-TODAY",
        "AST-DAY30",
    }
    assert day_thirty_one["asset_code"] == "AST-DAY31"
    assert today_asset["asset_code"] == "AST-TODAY"


def test_month_end_date_example() -> None:
    from dateutil.relativedelta import relativedelta

    assert date(2027, 1, 31) + relativedelta(months=1) == date(2027, 2, 28)
