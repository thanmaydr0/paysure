from typing import Any

from fastapi.testclient import TestClient


def employee_payload(employee_id: str = "EMP-200") -> dict[str, Any]:
    return {
        "employee_id": employee_id,
        "employee_name": "Asha Rao",
        "email": f"{employee_id.lower()}@example.com",
        "department": "Engineering",
        "employment_status": "Active",
    }


def asset_payload(asset_code: str = "AST-200") -> dict[str, Any]:
    return {
        "asset_code": asset_code,
        "asset_name": "Work laptop",
        "asset_category": "Laptop",
        "brand": "Example",
        "model": "Model 1",
        "serial_number": f"SN-{asset_code}",
        "purchase_date": "2026-01-01",
        "purchase_price": "1000.00",
        "warranty_expiry_date": "2027-01-01",
    }


def create_employee(
    client: TestClient, headers: dict[str, str], payload: dict[str, Any] | None = None
) -> dict[str, Any]:
    response = client.post("/api/employees", json=payload or employee_payload(), headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["data"]


def test_employee_create_trims_identifiers_preserving_employee_id_case(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    payload = employee_payload(" Emp-MiX_20 ")
    payload["email"] = " Asha.Rao@example.com "
    response = client.post("/api/employees", json=payload, headers=admin_headers)

    assert response.status_code == 201, response.text
    assert response.json()["data"]["employee_id"] == "Emp-MiX_20"
    assert response.json()["data"]["email"] == "Asha.Rao@example.com"


def test_employee_id_is_unique_case_insensitively(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    create_employee(client, admin_headers, employee_payload("Emp-201"))
    duplicate_payload = employee_payload(" EMP-201 ")
    duplicate_payload["email"] = "different@example.com"
    duplicate = client.post("/api/employees", json=duplicate_payload, headers=admin_headers)

    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["details"] == [
        {
            "field": "employee_id",
            "message": "An employee with this employee ID already exists",
        }
    ]


def test_employee_email_is_unique_case_insensitively(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    create_employee(client, admin_headers, employee_payload("EMP-202"))
    duplicate_payload = employee_payload("EMP-203")
    duplicate_payload["email"] = "EMP-202@example.com"
    duplicate = client.post("/api/employees", json=duplicate_payload, headers=admin_headers)

    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["details"] == [
        {"field": "email", "message": "An employee with this email already exists"}
    ]


def test_employee_validates_email_id_name_department_and_extra_fields(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    invalid_email = client.post(
        "/api/employees",
        json={**employee_payload("EMP-204"), "email": "not-an-email"},
        headers=admin_headers,
    )
    invalid_id = client.post("/api/employees", json=employee_payload("abc!"), headers=admin_headers)
    invalid_name = client.post(
        "/api/employees",
        json={**employee_payload("EMP-205"), "employee_name": " Asha Rao "},
        headers=admin_headers,
    )
    invalid_department = client.post(
        "/api/employees",
        json={**employee_payload("EMP-206"), "department": "   "},
        headers=admin_headers,
    )
    extra_field = client.post(
        "/api/employees",
        json={**employee_payload("EMP-207"), "departmant": "Engineering"},
        headers=admin_headers,
    )

    assert invalid_email.status_code == 422
    assert invalid_id.status_code == 422
    assert invalid_name.status_code == 422
    assert invalid_department.status_code == 422
    assert extra_field.status_code == 422
    assert extra_field.json()["error"]["details"][0]["field"] == "departmant"


def test_employee_filters_search_pagination_sort_and_departments(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    create_employee(client, admin_headers, employee_payload("EMP-210"))
    second_payload = employee_payload("EMP-211")
    second_payload.update(
        employee_name="Mohan Das", email="mohan@example.com", department="Operations"
    )
    create_employee(client, admin_headers, second_payload)

    filtered = client.get(
        "/api/employees?department=eNgInEeRiNg&status=Active", headers=admin_headers
    )
    searched = client.get("/api/employees?q=EMP-211", headers=admin_headers)
    paged = client.get(
        "/api/employees?page=1&page_size=1&sort=created_at&order=desc",
        headers=admin_headers,
    )
    departments = client.get("/api/employees/departments", headers=admin_headers)
    invalid_sort = client.get("/api/employees?sort=role", headers=admin_headers)

    assert filtered.status_code == 200
    assert filtered.json()["meta"]["total"] == 1
    assert searched.json()["data"][0]["employee_id"] == "EMP-211"
    assert paged.status_code == 200
    assert paged.json()["meta"] == {
        "page": 1,
        "page_size": 1,
        "total": 2,
        "total_pages": 2,
    }
    assert departments.json()["data"] == ["Engineering", "Operations"]
    assert invalid_sort.status_code == 422
    assert "created_at" in invalid_sort.json()["error"]["details"][0]["message"]
    assert "status" not in invalid_sort.json()["error"]["details"][0]["message"]


def test_employee_partial_patch_rejects_email_used_by_another_employee(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    employee = create_employee(client, admin_headers, employee_payload("EMP-220"))
    other_payload = employee_payload("EMP-221")
    other_payload["email"] = "taken@example.com"
    create_employee(client, admin_headers, other_payload)

    patch = client.patch(
        f"/api/employees/{employee['id']}",
        json={"department": "Product"},
        headers=admin_headers,
    )
    duplicate_email = client.patch(
        f"/api/employees/{employee['id']}",
        json={"email": " TAKEN@example.com "},
        headers=admin_headers,
    )

    assert patch.status_code == 200
    assert patch.json()["data"]["department"] == "Product"
    assert duplicate_email.status_code == 409
    assert duplicate_email.json()["error"]["details"][0]["field"] == "email"


def test_employee_detail_includes_assigned_assets_and_assignment_time(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    employee = create_employee(client, admin_headers, employee_payload("EMP-230"))
    asset_response = client.post(
        "/api/assets", json=asset_payload("AST-230"), headers=admin_headers
    )
    assert asset_response.status_code == 201, asset_response.text
    asset_id = asset_response.json()["data"]["id"]
    assigned = client.post(
        f"/api/assets/{asset_id}/assign",
        json={"employee_id": employee["id"]},
        headers=admin_headers,
    )
    assert assigned.status_code == 200, assigned.text

    detail = client.get(f"/api/employees/{employee['id']}", headers=admin_headers)
    assets = client.get(f"/api/employees/{employee['id']}/assets", headers=admin_headers)

    assert detail.status_code == 200
    assert detail.json()["data"]["assigned_assets"] == [
        {
            "id": asset_id,
            "asset_code": "AST-230",
            "asset_name": "Work laptop",
            "asset_category": "Laptop",
            "assigned_since": detail.json()["data"]["assigned_assets"][0]["assigned_since"],
        }
    ]
    assert detail.json()["data"]["assigned_assets"][0]["assigned_since"].endswith("+05:30")
    assert detail.json()["data"]["counts"] == {"assigned_assets": 1}
    assert assets.status_code == 200
    assert assets.json()["data"][0]["asset_code"] == "AST-230"


def test_employee_inactivation_lists_assigned_asset_codes(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    employee = create_employee(client, admin_headers, employee_payload("EMP-240"))
    asset = client.post("/api/assets", json=asset_payload("AST-240"), headers=admin_headers).json()[
        "data"
    ]
    assigned = client.post(
        f"/api/assets/{asset['id']}/assign",
        json={"employee_id": employee["id"]},
        headers=admin_headers,
    )
    assert assigned.status_code == 200

    response = client.patch(
        f"/api/employees/{employee['id']}",
        json={"employment_status": "Inactive"},
        headers=admin_headers,
    )

    assert response.status_code == 409
    assert "AST-240" in response.json()["error"]["message"]
    assert response.json()["error"]["details"][0]["field"] == "employment_status"


def test_employee_missing_and_non_integer_ids_use_error_envelope(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    missing = client.get("/api/employees/987654", headers=admin_headers)
    non_integer = client.get("/api/employees/abc", headers=admin_headers)

    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "employee_not_found"
    assert non_integer.status_code == 422
    assert "error" in non_integer.json()
