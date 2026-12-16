from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pytest import MonkeyPatch
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Asset


def asset_payload(code: str = "AST-100", **overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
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
    payload.update(overrides)
    return payload


def employee_payload(code: str = "EMP-100", **overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "employee_id": code,
        "employee_name": f"Employee {code}",
        "email": f"{code.lower()}@example.com",
        "department": "Engineering",
        "employment_status": "Active",
    }
    payload.update(overrides)
    return payload


def create_asset(
    client: TestClient, headers: dict[str, str], code: str = "AST-100", **overrides: Any
) -> dict[str, Any]:
    response = client.post("/api/assets", json=asset_payload(code, **overrides), headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["data"]


def create_employee(
    client: TestClient, headers: dict[str, str], code: str = "EMP-100", **overrides: Any
) -> dict[str, Any]:
    response = client.post(
        "/api/employees", json=employee_payload(code, **overrides), headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()["data"]


@pytest.mark.parametrize(
    ("overrides", "field"),
    [
        ({"purchase_price": "0.00"}, "purchase_price"),
        ({"purchase_price": "-1.00"}, "purchase_price"),
        ({"purchase_price": "1.001"}, "purchase_price"),
        ({"purchase_price": "10000000000.00"}, "purchase_price"),
        ({"warranty_expiry_date": "2024-12-31"}, "warranty_expiry_date"),
        ({"purchase_date": "2999-01-01"}, "purchase_date"),
        ({"serial_number": "  "}, "serial_number"),
        ({"asset_category": "Furniture"}, "asset_category"),
    ],
)
def test_asset_create_validation(
    client: TestClient,
    admin_headers: dict[str, str],
    overrides: dict[str, Any],
    field: str,
) -> None:
    response = client.post("/api/assets", json=asset_payload(**overrides), headers=admin_headers)

    assert response.status_code == 422, response.text
    assert any(item["field"] == field for item in response.json()["error"]["details"])


def test_asset_create_defaults_to_available_and_rejects_assignment_fields(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    asset = create_asset(client, admin_headers)
    assert asset["asset_status"] == "Available"
    assert asset["assigned_employee_id"] is None

    for field, value in (("asset_status", "Retired"), ("assigned_employee_id", 1)):
        response = client.post(
            "/api/assets",
            json=asset_payload("AST-REJECTED", **{field: value}),
            headers=admin_headers,
        )
        assert response.status_code == 422, response.text
        assert any(item["field"] == field for item in response.json()["error"]["details"])

    max_price = create_asset(client, admin_headers, "AST-MAX-PRICE", purchase_price="9999999999.99")
    assert max_price["purchase_price"] == "9999999999.99"


def test_asset_serial_number_is_required(client: TestClient, admin_headers: dict[str, str]) -> None:
    payload = asset_payload()
    payload.pop("serial_number")

    response = client.post("/api/assets", json=payload, headers=admin_headers)

    assert response.status_code == 422
    assert response.json()["error"]["details"][0]["field"] == "serial_number"


def test_asset_duplicate_code_has_field_conflict(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    create_asset(client, admin_headers, "AST-DUP")

    duplicate = client.post("/api/assets", json=asset_payload("AST-DUP"), headers=admin_headers)

    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "uniqueness_conflict"
    assert duplicate.json()["error"]["details"] == [
        {
            "field": "asset_code",
            "message": "An asset with this asset code already exists",
        }
    ]


def test_database_assignment_check_rejects_inconsistent_asset_state(
    db_session: Session, asset_factory: Any
) -> None:
    asset: Asset = asset_factory()
    asset.asset_status = "Assigned"

    with pytest.raises(IntegrityError):
        db_session.flush()

    db_session.rollback()


def test_database_serial_number_check_rejects_blank_values(
    db_session: Session, asset_factory: Any
) -> None:
    asset: Asset = asset_factory()
    asset.serial_number = "  "

    with pytest.raises(IntegrityError):
        db_session.flush()

    db_session.rollback()


def test_asset_meta_and_detail_include_employee_warranty_and_history(
    client: TestClient, admin_headers: dict[str, str], monkeypatch: MonkeyPatch
) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "app_fake_today", "2026-01-15")
    employee = create_employee(client, admin_headers)
    asset = create_asset(
        client, admin_headers, warranty_expiry_date="2026-02-14", serial_number="S-100"
    )
    assignment = client.post(
        f"/api/assets/{asset['id']}/assign",
        json={"employee_id": employee["id"], "note": "Laptop issued"},
        headers=admin_headers,
    )
    assert assignment.status_code == 200, assignment.text

    metadata = client.get("/api/assets/meta", headers=admin_headers)
    assert metadata.status_code == 200
    assert metadata.json()["data"] == {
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
    detail = client.get(f"/api/assets/{asset['id']}", headers=admin_headers)
    record = detail.json()["data"]
    assert detail.status_code == 200
    assert record["warranty_status"] == "Expiring soon"
    assert record["assigned_employee"] == {
        "id": employee["id"],
        "employee_id": employee["employee_id"],
        "employee_name": employee["employee_name"],
    }
    assert record["history"][0]["action"] == "assigned"
    assert record["history"][0]["performed_by_user_id"] is not None
    assert record["history"][0]["note"] == "Laptop issued"


@pytest.mark.parametrize(
    ("warranty_date", "expected"),
    [
        ("2026-01-14", "Expired"),
        ("2026-02-14", "Expiring soon"),
        ("2026-02-15", "Valid"),
    ],
)
def test_warranty_status_uses_ist_day_window(
    client: TestClient,
    admin_headers: dict[str, str],
    monkeypatch: MonkeyPatch,
    warranty_date: str,
    expected: str,
) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "app_fake_today", "2026-01-15")
    asset = create_asset(client, admin_headers, warranty_expiry_date=warranty_date)

    response = client.get(f"/api/assets/{asset['id']}", headers=admin_headers)

    assert response.json()["data"]["warranty_status"] == expected


def test_assign_unassign_history_and_state_conflicts(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    employee = create_employee(client, admin_headers)
    asset = create_asset(client, admin_headers)
    unavailable = client.post(f"/api/assets/{asset['id']}/unassign", headers=admin_headers)
    assert unavailable.status_code == 409

    assigned = client.post(
        f"/api/assets/{asset['id']}/assign",
        json={"employee_id": employee["id"]},
        headers=admin_headers,
    )
    assert assigned.status_code == 200
    assert assigned.json()["data"]["asset_status"] == "Assigned"
    assert assigned.json()["data"]["assigned_employee_id"] == employee["id"]

    duplicate = client.post(
        f"/api/assets/{asset['id']}/assign",
        json={"employee_id": employee["id"]},
        headers=admin_headers,
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["message"] == (
        f"Asset is already assigned to {employee['employee_name']}"
    )

    unassigned = client.post(
        f"/api/assets/{asset['id']}/unassign",
        json={"note": "Returned to IT"},
        headers=admin_headers,
    )
    assert unassigned.status_code == 200
    assert unassigned.json()["data"]["asset_status"] == "Available"
    assert unassigned.json()["data"]["assigned_employee_id"] is None
    history = client.get(f"/api/assets/{asset['id']}/history", headers=admin_headers)
    assert [event["action"] for event in history.json()["data"]] == [
        "unassigned",
        "assigned",
    ]
    assert history.json()["data"][0]["note"] == "Returned to IT"
    assert all(event["performed_by_user_id"] is not None for event in history.json()["data"])


def test_inactive_and_nonexistent_employees_cannot_be_assigned(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    inactive = create_employee(client, admin_headers, employment_status="Inactive")
    asset = create_asset(client, admin_headers)

    inactive_response = client.post(
        f"/api/assets/{asset['id']}/assign",
        json={"employee_id": inactive["id"]},
        headers=admin_headers,
    )
    missing_response = client.post(
        f"/api/assets/{asset['id']}/assign",
        json={"employee_id": 999999},
        headers=admin_headers,
    )

    assert inactive_response.status_code == 409
    assert (
        inactive_response.json()["error"]["message"] == "Inactive employees cannot receive assets"
    )
    assert inactive_response.json()["error"]["details"][0]["field"] == "employee_id"
    assert missing_response.status_code == 404


@pytest.mark.parametrize(
    ("status", "message"),
    [
        ("Under Maintenance", "Asset is Under Maintenance and cannot be assigned"),
        ("Retired", "Asset is Retired and cannot be assigned"),
    ],
)
def test_maintenance_and_retired_assets_cannot_be_assigned(
    client: TestClient,
    admin_headers: dict[str, str],
    status: str,
    message: str,
) -> None:
    employee = create_employee(client, admin_headers)
    asset = create_asset(client, admin_headers)
    changed = client.patch(
        f"/api/assets/{asset['id']}",
        json={"asset_status": status},
        headers=admin_headers,
    )
    assert changed.status_code == 200, changed.text

    response = client.post(
        f"/api/assets/{asset['id']}/assign",
        json={"employee_id": employee["id"]},
        headers=admin_headers,
    )

    assert response.status_code == 409
    assert response.json()["error"]["message"] == message


@pytest.mark.parametrize("target_status", ["Available", "Under Maintenance", "Retired"])
def test_patch_status_auto_unassigns_and_records_history(
    client: TestClient, admin_headers: dict[str, str], target_status: str
) -> None:
    employee = create_employee(client, admin_headers)
    asset = create_asset(client, admin_headers)
    assigned = client.post(
        f"/api/assets/{asset['id']}/assign",
        json={"employee_id": employee["id"]},
        headers=admin_headers,
    )
    assert assigned.status_code == 200

    changed = client.patch(
        f"/api/assets/{asset['id']}",
        json={"asset_status": target_status},
        headers=admin_headers,
    )
    result = changed.json()["data"]
    assert changed.status_code == 200, changed.text
    assert result["asset_status"] == target_status
    assert result["assigned_employee_id"] is None
    history = client.get(f"/api/assets/{asset['id']}/history", headers=admin_headers).json()["data"]
    assert [event["action"] for event in history] == ["unassigned", "assigned"]
    assert history[0]["note"] == "Automatically unassigned during status change"
    assert history[0]["performed_by_user_id"] is not None


def test_patch_rejects_assigned_status_and_revalidates_stored_dates(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    asset = create_asset(
        client,
        admin_headers,
        purchase_date="2020-01-01",
        warranty_expiry_date="2021-01-01",
    )
    status_conflict = client.patch(
        f"/api/assets/{asset['id']}",
        json={"asset_status": "Assigned"},
        headers=admin_headers,
    )
    warranty_conflict = client.patch(
        f"/api/assets/{asset['id']}",
        json={"purchase_date": "2021-06-02"},
        headers=admin_headers,
    )
    future_conflict = client.patch(
        f"/api/assets/{asset['id']}",
        json={"purchase_date": "2999-01-01"},
        headers=admin_headers,
    )
    invalid_status = client.patch(
        f"/api/assets/{asset['id']}",
        json={"asset_status": "Broken"},
        headers=admin_headers,
    )

    assert status_conflict.status_code == 409
    assert (
        status_conflict.json()["error"]["message"]
        == "Use the assign action to set an asset as Assigned"
    )
    assert warranty_conflict.status_code == 422
    assert warranty_conflict.json()["error"]["details"][0]["field"] == "warranty_expiry_date"
    assert future_conflict.status_code == 422
    assert future_conflict.json()["error"]["details"][0]["field"] == "purchase_date"
    assert invalid_status.status_code == 422
    assert invalid_status.json()["error"]["details"][0]["field"] == "asset_status"


def test_asset_filters_search_and_pagination(
    client: TestClient, admin_headers: dict[str, str], monkeypatch: MonkeyPatch
) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "app_fake_today", "2026-01-15")
    employee = create_employee(client, admin_headers)
    assigned = create_asset(
        client,
        admin_headers,
        "CODE-ABC-100",
        asset_name="Red Laptop Pro",
        serial_number="Serial-X100",
        warranty_expiry_date="2026-01-16",
    )
    create_asset(
        client,
        admin_headers,
        "CODE-XYZ-200",
        asset_name="Monitor Plus",
        asset_category="Monitor",
        serial_number="Serial-Y200",
        warranty_expiry_date="2026-01-17",
    )
    assigned_response = client.post(
        f"/api/assets/{assigned['id']}/assign",
        json={"employee_id": employee["id"]},
        headers=admin_headers,
    )
    assert assigned_response.status_code == 200

    query_checks = [
        ("category=Laptop", 1),
        ("status=Assigned", 1),
        (f"assigned_employee_id={employee['id']}", 1),
        ("assigned_employee_id=unassigned", 1),
        ("warranty_expiring_within_days=1", 1),
        ("warranty_expiring_within_days=999999999", 2),
        ("q=rEd lApToP", 1),
        ("q=abc-1", 1),
        ("q=RiAl-x1", 1),
    ]
    for query, expected_total in query_checks:
        response = client.get(f"/api/assets?{query}", headers=admin_headers)
        assert response.status_code == 200, response.text
        assert response.json()["meta"]["total"] == expected_total, query

    page_one = client.get("/api/assets?page=1&page_size=1", headers=admin_headers)
    page_two = client.get("/api/assets?page=2&page_size=1", headers=admin_headers)
    assert page_one.json()["meta"] == {
        "page": 1,
        "page_size": 1,
        "total": 2,
        "total_pages": 2,
    }
    assert page_one.json()["data"][0]["id"] != page_two.json()["data"][0]["id"]

    invalid_filter = client.get("/api/assets?assigned_employee_id=abc", headers=admin_headers)
    invalid_status = client.get("/api/assets?status=Broken", headers=admin_headers)
    assert invalid_filter.status_code == 422
    assert invalid_filter.json()["error"]["details"][0]["field"] == "assigned_employee_id"
    assert invalid_status.status_code == 422


@pytest.mark.parametrize(
    "sort",
    [
        "purchase_price",
        "purchase_date",
        "asset_name",
        "asset_code",
        "warranty_expiry_date",
        "created_at",
    ],
)
@pytest.mark.parametrize("order", ["asc", "desc"])
def test_asset_sort_fields_in_both_directions(
    client: TestClient, admin_headers: dict[str, str], sort: str, order: str
) -> None:
    create_asset(
        client,
        admin_headers,
        "AST-SORT-3",
        asset_name="Third",
        purchase_date="2025-03-01",
        purchase_price="30.00",
        warranty_expiry_date="2027-03-01",
    )
    create_asset(
        client,
        admin_headers,
        "AST-SORT-1",
        asset_name="First",
        purchase_date="2025-01-01",
        purchase_price="10.00",
        warranty_expiry_date="2027-01-01",
    )
    create_asset(
        client,
        admin_headers,
        "AST-SORT-2",
        asset_name="Second",
        purchase_date="2025-02-01",
        purchase_price="20.00",
        warranty_expiry_date="2027-02-01",
    )

    response = client.get(f"/api/assets?sort={sort}&order={order}", headers=admin_headers)
    assert response.status_code == 200, response.text
    values = [row[sort] for row in response.json()["data"]]
    expected = sorted(values, reverse=order == "desc")

    assert values == expected


def test_asset_detail_and_ids_return_expected_statuses(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    missing = client.get("/api/assets/999999", headers=admin_headers)
    malformed = client.get("/api/assets/not-an-id", headers=admin_headers)
    malformed_patch = client.patch(
        "/api/assets/not-an-id", json={"asset_name": "Changed"}, headers=admin_headers
    )

    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "asset_not_found"
    assert malformed.status_code == 422
    assert malformed_patch.status_code == 422
    assert "error" in malformed.json()
    assert "error" in malformed_patch.json()


def test_asset_detail_caps_history_at_latest_twenty(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    employee = create_employee(client, admin_headers)
    asset = create_asset(client, admin_headers)
    for index in range(11):
        assigned = client.post(
            f"/api/assets/{asset['id']}/assign",
            json={"employee_id": employee["id"]},
            headers=admin_headers,
        )
        assert assigned.status_code == 200
        unassigned = client.post(f"/api/assets/{asset['id']}/unassign", headers=admin_headers)
        assert unassigned.status_code == 200, f"cycle {index}: {unassigned.text}"

    detail = client.get(f"/api/assets/{asset['id']}", headers=admin_headers)
    assert len(detail.json()["data"]["history"]) == 20


def test_simultaneous_asset_assignments_are_serialized(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    first_employee = create_employee(client, admin_headers, "EMP-RACE-1")
    second_employee = create_employee(client, admin_headers, "EMP-RACE-2")
    asset = create_asset(client, admin_headers, "AST-RACE")

    def assign(employee_id: int) -> int:
        response = client.post(
            f"/api/assets/{asset['id']}/assign",
            json={"employee_id": employee_id},
            headers=admin_headers,
        )
        return response.status_code

    with ThreadPoolExecutor(max_workers=2) as executor:
        statuses = list(executor.map(assign, [first_employee["id"], second_employee["id"]]))

    assert sorted(statuses) == [200, 409]
    final_state = client.get(f"/api/assets/{asset['id']}", headers=admin_headers).json()["data"]
    events = client.get(f"/api/assets/{asset['id']}/history", headers=admin_headers).json()["data"]
    assert final_state["asset_status"] == "Assigned"
    assert final_state["assigned_employee_id"] in {
        first_employee["id"],
        second_employee["id"],
    }
    assert len(events) == 1
    assert events[0]["action"] == "assigned"


def test_patch_fields_and_retired_assets_are_reversible(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    asset = create_asset(client, admin_headers)
    blank_serial = client.patch(
        f"/api/assets/{asset['id']}",
        json={"serial_number": "  "},
        headers=admin_headers,
    )

    updated = client.patch(
        f"/api/assets/{asset['id']}",
        json={
            "asset_name": "Updated machine",
            "purchase_price": "2000.00",
            "notes": "Desk 2",
        },
        headers=admin_headers,
    )
    retired = client.patch(
        f"/api/assets/{asset['id']}",
        json={"asset_status": "Retired"},
        headers=admin_headers,
    )
    restored = client.patch(
        f"/api/assets/{asset['id']}",
        json={"asset_status": "Available"},
        headers=admin_headers,
    )

    assert blank_serial.status_code == 422
    assert blank_serial.json()["error"]["details"][0]["field"] == "serial_number"
    assert updated.status_code == 200
    assert updated.json()["data"]["asset_name"] == "Updated machine"
    assert updated.json()["data"]["purchase_price"] == "2000.00"
    assert updated.json()["data"]["notes"] == "Desk 2"
    assert retired.json()["data"]["asset_status"] == "Retired"
    assert restored.json()["data"]["asset_status"] == "Available"
