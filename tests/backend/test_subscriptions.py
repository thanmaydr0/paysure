from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from pytest import MonkeyPatch


def create_subscription(
    client: TestClient,
    headers: dict[str, str],
    **overrides: object,
) -> dict[str, object]:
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
    response = client.post(
        "/api/subscriptions",
        json=payload,
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["data"]


def test_subscription_create_validation_and_boolean_contract(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    payload = {
        "subscription_name": "Workspace",
        "service_provider": "Example",
        "subscription_category": "Productivity Software",
        "subscription_cost": "10000.00",
        "billing_cycle": "Monthly",
        "subscription_start_date": "2025-01-01",
        "next_renewal_date": "2025-01-31",
        "total_licenses": 20,
        "used_licenses": 10,
        "auto_renewal": False,
        "notes": "",
    }
    payload["auto_renewal"] = False
    response = client.post("/api/subscriptions", json=payload, headers=admin_headers)
    assert response.status_code == 201
    assert response.json()["data"]["subscription_status"] == "Active"
    assert response.json()["data"]["auto_renewal"] is False

    for overrides in (
        {"subscription_cost": "0.00"},
        {"subscription_cost": "-1.00"},
        {"total_licenses": 0},
        {"used_licenses": -1},
        {"total_licenses": 2, "used_licenses": 3},
        {"subscription_start_date": "2025-02-01", "next_renewal_date": "2025-01-31"},
        {"billing_cycle": "Biweekly"},
        {"subscription_category": "Unknown"},
        {"subscription_status": "Paused"},
        {"auto_renewal": "yes"},
    ):
        result = client.post(
            "/api/subscriptions",
            json={**payload, "subscription_status": "Active", **overrides},
            headers=admin_headers,
        )
        assert result.status_code == 422, (overrides, result.text)
        assert result.json()["error"]["details"]

    true_value = client.post(
        "/api/subscriptions",
        json={**payload, "subscription_status": "Active", "auto_renewal": True},
        headers=admin_headers,
    )
    assert true_value.status_code == 201
    false_value = client.post(
        "/api/subscriptions",
        json={**payload, "subscription_status": "Active", "auto_renewal": False},
        headers=admin_headers,
    )
    assert false_value.status_code == 201


def test_subscription_patch_revalidates_stored_values_and_preserves_history(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    item = create_subscription(client, admin_headers, total_licenses=20, used_licenses=12)
    subscription_id = item["id"]

    lower_total = client.patch(
        f"/api/subscriptions/{subscription_id}",
        json={"total_licenses": 10},
        headers=admin_headers,
    )
    assert lower_total.status_code == 422
    assert (
        "Used licenses cannot exceed purchased licenses" in lower_total.json()["error"]["message"]
    )

    earlier_renewal = client.patch(
        f"/api/subscriptions/{subscription_id}",
        json={"next_renewal_date": "2024-12-31"},
        headers=admin_headers,
    )
    assert earlier_renewal.status_code == 422
    assert "cannot be earlier" in earlier_renewal.json()["error"]["message"]

    renewal = client.post(
        f"/api/subscriptions/{subscription_id}/renew",
        headers=admin_headers,
    )
    assert renewal.status_code == 200
    changed_cost = client.patch(
        f"/api/subscriptions/{subscription_id}",
        json={"subscription_cost": "12000.00"},
        headers=admin_headers,
    )
    assert changed_cost.status_code == 200
    assert changed_cost.json()["data"]["subscription_cost"] == "12000.00"
    history = client.get(
        f"/api/subscriptions/{subscription_id}/history", headers=admin_headers
    ).json()["data"]
    assert history[0]["cost_at_renewal"] == "10000.00"


def test_renewal_cycles_overdue_dates_and_idempotency(
    client: TestClient,
    admin_headers: dict[str, str],
    monkeypatch: MonkeyPatch,
) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "app_fake_today", "2027-01-15")
    expected_dates = {
        "Monthly": "2027-02-15",
        "Quarterly": "2027-04-15",
        "Half-Yearly": "2027-07-15",
        "Yearly": "2028-01-15",
    }
    for cycle, next_date in expected_dates.items():
        item = create_subscription(
            client,
            admin_headers,
            subscription_name=f"{cycle} cycle",
            billing_cycle=cycle,
            subscription_start_date="2027-01-15",
            next_renewal_date="2027-01-15",
        )
        response = client.post(
            f"/api/subscriptions/{item['id']}/renew",
            headers={**admin_headers, "Idempotency-Key": f"renew-{cycle}"},
        )
        assert response.status_code == 200, response.text
        assert response.json()["data"]["subscription"]["next_renewal_date"] == next_date
        assert response.json()["data"]["history"]["previous_renewal_date"] == "2027-01-15"

    overdue = create_subscription(
        client,
        admin_headers,
        subscription_name="Overdue renewal",
        next_renewal_date="2026-12-31",
    )
    key = "repeat-overdue-renewal"
    first = client.post(
        f"/api/subscriptions/{overdue['id']}/renew",
        headers={**admin_headers, "Idempotency-Key": key},
    )
    repeated = client.post(
        f"/api/subscriptions/{overdue['id']}/renew",
        headers={**admin_headers, "Idempotency-Key": key},
    )
    assert first.status_code == repeated.status_code == 200
    assert first.json()["data"] == repeated.json()["data"]
    assert first.json()["data"]["subscription"]["next_renewal_date"] == "2027-01-31"
    assert (
        len(
            client.get(f"/api/subscriptions/{overdue['id']}/history", headers=admin_headers).json()[
                "data"
            ]
        )
        == 1
    )


def test_non_active_subscriptions_cannot_be_renewed(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    for status in ("Cancelled", "Expired"):
        item = create_subscription(
            client,
            admin_headers,
            subscription_name=f"{status} plan",
            subscription_status=status,
        )
        response = client.post(f"/api/subscriptions/{item['id']}/renew", headers=admin_headers)
        assert response.status_code == 409
        assert response.json()["error"]["message"] == "Only active subscriptions can be renewed"


def test_simultaneous_subscription_renewals_with_same_key_create_one_history(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    item = create_subscription(
        client,
        admin_headers,
        subscription_name="Concurrent renewal",
        next_renewal_date="2026-12-15",
    )
    request_headers = {**admin_headers, "Idempotency-Key": "concurrent-renewal-key"}

    def renew() -> dict[str, object]:
        response = client.post(
            f"/api/subscriptions/{item['id']}/renew",
            headers=request_headers,
        )
        return {"status": response.status_code, "body": response.json()}

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda _index: renew(), range(2)))

    assert [result["status"] for result in results] == [200, 200]
    assert results[0]["body"]["data"] == results[1]["body"]["data"]
    history_response = client.get(
        f"/api/subscriptions/{item['id']}/history",
        headers=admin_headers,
    )
    assert history_response.status_code == 200
    assert len(history_response.json()["data"]) == 1
    assert history_response.json()["data"][0]["next_renewal_date"] == "2027-01-15"


def test_computed_fields_filters_and_metadata(
    client: TestClient,
    admin_headers: dict[str, str],
    monkeypatch: MonkeyPatch,
) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "app_fake_today", "2027-01-15")
    standard = create_subscription(
        client,
        admin_headers,
        subscription_name="Cloud monthly",
        service_provider="Example Cloud",
        subscription_category="Cloud Infrastructure",
        subscription_cost="10000.00",
        total_licenses=20,
        used_licenses=12,
        next_renewal_date="2027-02-14",
        auto_renewal=True,
    )
    assert standard["unused_licenses"] == 8
    assert standard["license_utilization_percent"] == 60.0
    assert standard["estimated_unused_license_monthly_cost"] == "4000.00"
    assert standard["low_utilization"] is False
    assert standard["monthly_equivalent_cost"] == "10000.00"
    assert standard["annual_equivalent_cost"] == "120000.00"
    assert standard["days_until_renewal"] == 30
    assert standard["renewal_state"] == "Due soon"

    half = create_subscription(
        client,
        admin_headers,
        subscription_name="Exactly half",
        total_licenses=2,
        used_licenses=1,
    )
    assert half["license_utilization_percent"] == 50.0
    assert half["low_utilization"] is False
    below = create_subscription(
        client,
        admin_headers,
        subscription_name="Below half",
        total_licenses=1000,
        used_licenses=499,
    )
    assert below["license_utilization_percent"] == 49.9
    assert below["low_utilization"] is True
    zero_used = create_subscription(
        client,
        admin_headers,
        subscription_name="No usage",
        total_licenses=20,
        used_licenses=0,
    )
    assert zero_used["license_utilization_percent"] == 0.0
    assert zero_used["low_utilization"] is True

    inactive = create_subscription(
        client,
        admin_headers,
        subscription_name="Cancelled seats",
        subscription_status="Cancelled",
        total_licenses=20,
        used_licenses=12,
    )
    assert inactive["monthly_equivalent_cost"] == "10000.00"
    assert inactive["annual_equivalent_cost"] == "120000.00"
    assert inactive["excluded_from_totals"] is True
    assert inactive["estimated_unused_license_monthly_cost"] == "0.00"
    assert inactive["renewal_state"] == "Not applicable"

    def names(query: str) -> list[str]:
        response = client.get(f"/api/subscriptions?{query}", headers=admin_headers)
        assert response.status_code == 200, response.text
        return [record["subscription_name"] for record in response.json()["data"]]

    assert names("provider=example%20cLoUd") == ["Cloud monthly"]
    assert names("category=Cloud%20Infrastructure") == ["Cloud monthly"]
    assert names("billing_cycle=Monthly&status=Active&auto_renewal=true") == [
        "Below half",
        "Cloud monthly",
        "Exactly half",
        "No usage",
    ]
    assert names("low_utilization=true") == ["Below half", "No usage"]
    assert names("low_utilization=false") == [
        "Cancelled seats",
        "Cloud monthly",
        "Exactly half",
    ]
    assert names("renewing_within_days=30") == ["Cloud monthly"]
    assert names("q=Cloud") == ["Cloud monthly"]

    meta = client.get("/api/subscriptions/meta", headers=admin_headers).json()["data"]
    assert meta["categories"] and "Yearly" in meta["cycles"]
    assert meta["statuses"] == ["Active", "Expired", "Cancelled"]
    assert meta["providers"] == ["Example", "Example Cloud"]


def test_sql_sorts_computed_subscription_fields_before_pagination(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    create_subscription(
        client,
        admin_headers,
        subscription_name="Monthly highest",
        subscription_cost="3000.00",
        billing_cycle="Monthly",
        total_licenses=2,
        used_licenses=2,
    )
    create_subscription(
        client,
        admin_headers,
        subscription_name="Quarterly middle",
        subscription_cost="6000.00",
        billing_cycle="Quarterly",
        total_licenses=2,
        used_licenses=1,
    )
    create_subscription(
        client,
        admin_headers,
        subscription_name="Yearly lowest",
        subscription_cost="12000.00",
        billing_cycle="Yearly",
        total_licenses=2,
        used_licenses=0,
    )
    monthly = client.get(
        "/api/subscriptions?sort=monthly_equivalent&order=asc&page_size=1",
        headers=admin_headers,
    ).json()["data"]
    assert [item["subscription_name"] for item in monthly] == ["Yearly lowest"]
    utilization = client.get(
        "/api/subscriptions?sort=utilization&order=asc&page_size=1",
        headers=admin_headers,
    ).json()["data"]
    assert [item["subscription_name"] for item in utilization] == ["Yearly lowest"]


def test_detail_contains_latest_twenty_history_rows_and_role_permissions(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    item = create_subscription(client, admin_headers, subscription_start_date="2020-01-01")
    for index in range(22):
        result = client.post(
            f"/api/subscriptions/{item['id']}/renew",
            headers={**admin_headers, "Idempotency-Key": f"history-{index}"},
        )
        assert result.status_code == 200

    detail = client.get(f"/api/subscriptions/{item['id']}", headers=admin_headers).json()["data"]
    assert len(detail["renewal_history"]) == 20
    assert (
        detail["renewal_history"][0]["next_renewal_date"]
        > detail["renewal_history"][-1]["next_renewal_date"]
    )

    viewer_token = client.post(
        "/api/auth/login",
        json={"email": "viewer@example.com", "password": "viewer-secret"},
    ).json()["data"]["access_token"]
    viewer_headers = {"Authorization": f"Bearer {viewer_token}"}
    assert client.get("/api/subscriptions", headers=viewer_headers).status_code == 200
    assert client.get("/api/subscriptions/meta", headers=viewer_headers).status_code == 200
    assert client.get(f"/api/subscriptions/{item['id']}", headers=viewer_headers).status_code == 200
    assert (
        client.patch(
            f"/api/subscriptions/{item['id']}",
            json={"notes": "viewer cannot write"},
            headers=viewer_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(f"/api/subscriptions/{item['id']}/renew", headers=viewer_headers).status_code
        == 403
    )
    assert client.get("/api/subscriptions/totals", headers=viewer_headers).status_code == 200


def test_subscription_totals_endpoint_uses_active_full_precision_sums(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    create_subscription(
        client,
        admin_headers,
        subscription_name="Quarterly Active A",
        subscription_cost="10000.00",
        billing_cycle="Quarterly",
        subscription_category="Developer Tools",
        subscription_status="Active",
        total_licenses=10,
        used_licenses=8,
    )
    create_subscription(
        client,
        admin_headers,
        subscription_name="Quarterly Active B",
        subscription_cost="10000.00",
        billing_cycle="Quarterly",
        subscription_category="Developer Tools",
        subscription_status="Active",
        total_licenses=10,
        used_licenses=2,
    )
    create_subscription(
        client,
        admin_headers,
        subscription_name="Yearly Cancelled",
        subscription_cost="120000.00",
        billing_cycle="Yearly",
        subscription_category="Developer Tools",
        subscription_status="Cancelled",
        total_licenses=10,
        used_licenses=5,
    )

    all_totals = client.get("/api/subscriptions/totals", headers=admin_headers)
    assert all_totals.status_code == 200
    assert all_totals.json()["data"] == {
        "active_count": 2,
        "monthly_total": "6666.67",
        "annual_total": "80000.00",
    }

    low_totals = client.get("/api/subscriptions/totals?low_utilization=true", headers=admin_headers)
    assert low_totals.status_code == 200
    assert low_totals.json()["data"] == {
        "active_count": 1,
        "monthly_total": "3333.33",
        "annual_total": "40000.00",
    }

    cancelled_totals = client.get(
        "/api/subscriptions/totals?status=Cancelled", headers=admin_headers
    )
    assert cancelled_totals.status_code == 200
    assert cancelled_totals.json()["data"] == {
        "active_count": 0,
        "monthly_total": "0.00",
        "annual_total": "0.00",
    }
