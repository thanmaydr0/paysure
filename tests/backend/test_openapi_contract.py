import re
from typing import Any
from urllib.parse import urlencode

from fastapi.testclient import TestClient

from app.main import app as production_app

RESOURCE_ID_PARAMETERS = {
    "asset_id": "asset",
    "employee_id": "employee",
    "subscription_id": "subscription",
    "user_id": "user",
}
INTEGER_PATH_PARAMETERS = {
    "asset_id",
    "employee_id",
    "subscription_id",
    "user_id",
}


def _route_path(path: str, *, api_prefix: bool = True) -> str:
    if path.startswith(("/health", "/api/")) or not api_prefix:
        return path
    return f"/api{path}"


def _url_for_operation(
    path: str,
    operation: dict[str, Any],
    resources: dict[str, int],
    *,
    parameter_value: str | None = None,
) -> str:
    route = path
    for name in re.findall(r"\{([^}]+)\}", route):
        if parameter_value is not None:
            replacement = parameter_value
        else:
            resource = RESOURCE_ID_PARAMETERS.get(name)
            replacement = str(resources[resource]) if resource else "2026-12"
        route = route.replace(f"{{{name}}}", replacement)

    query: dict[str, str] = {}
    for parameter in operation.get("parameters", []):
        if parameter.get("in") == "query" and parameter.get("required"):
            name = parameter["name"]
            query[name] = str(resources["asset"]) if name == "ids" else "1"
    if query:
        route = f"{route}?{urlencode(query)}"
    return _route_path(route)


def _get_operations(client: TestClient) -> list[tuple[str, dict[str, Any]]]:
    schema = client.app.openapi()
    return [
        (path, operation)
        for path, path_item in schema["paths"].items()
        for method, operation in path_item.items()
        if method == "get"
    ]


def _resource_ids(client: TestClient, headers: dict[str, str]) -> dict[str, int]:
    employee = client.post(
        "/api/employees",
        headers=headers,
        json={
            "employee_id": "CONTRACT-EMP",
            "employee_name": "Contract Employee",
            "email": "contract-employee@example.com",
            "department": "Engineering",
        },
    )
    assert employee.status_code == 201, employee.text
    asset = client.post(
        "/api/assets",
        headers=headers,
        json={
            "asset_code": "CONTRACT-AST",
            "asset_name": "Contract Laptop",
            "asset_category": "Laptop",
            "brand": "Example",
            "model": "Model 1",
            "serial_number": "CONTRACT-SERIAL",
            "purchase_date": "2025-01-01",
            "purchase_price": "1000.00",
            "warranty_expiry_date": "2027-01-01",
        },
    )
    assert asset.status_code == 201, asset.text
    subscription = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "subscription_name": "Contract Subscription",
            "service_provider": "Contract Provider",
            "subscription_category": "Productivity Software",
            "subscription_cost": "1200.00",
            "billing_cycle": "Monthly",
            "subscription_start_date": "2025-01-01",
            "next_renewal_date": "2027-01-01",
            "total_licenses": 10,
            "used_licenses": 7,
        },
    )
    assert subscription.status_code == 201, subscription.text
    return {
        "employee": employee.json()["data"]["id"],
        "asset": asset.json()["data"]["id"],
        "subscription": subscription.json()["data"]["id"],
    }


def test_every_openapi_get_operation_returns_success_with_seeded_resources(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    resources = _resource_ids(client, admin_headers)

    for path, operation in _get_operations(client):
        url = _url_for_operation(path, operation, resources)
        response = client.get(url, headers=admin_headers)
        assert response.status_code == 200, f"GET {url}: {response.text}"


def test_every_secured_openapi_get_operation_rejects_anonymous_requests(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    resources = _resource_ids(client, admin_headers)

    for path, operation in _get_operations(client):
        if not operation.get("security"):
            continue
        url = _url_for_operation(path, operation, resources)
        response = client.get(url)
        assert response.status_code == 401, f"GET {url}: {response.text}"


def test_every_integer_resource_get_has_missing_id_and_invalid_id_coverage(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    resources = _resource_ids(client, admin_headers)
    resource_operations = [
        (path, operation)
        for path, operation in _get_operations(client)
        if any(name in path for name in INTEGER_PATH_PARAMETERS)
    ]
    assert resource_operations

    for path, operation in resource_operations:
        invalid_url = _url_for_operation(path, operation, resources, parameter_value="invalid")
        invalid_response = client.get(invalid_url, headers=admin_headers)
        assert invalid_response.status_code == 422, f"GET {invalid_url}: {invalid_response.text}"

        missing_url = _url_for_operation(path, operation, resources)
        missing_url = re.sub(r"/\d+(?=/|\?|$)", "/9223372036854775807", missing_url)
        missing_response = client.get(missing_url, headers=admin_headers)
        assert missing_response.status_code == 404, f"GET {missing_url}: {missing_response.text}"

    sheet_path, sheet_operation = next(
        (path, operation)
        for path, operation in _get_operations(client)
        if path == "/assets/qr-sheet.pdf"
    )
    sheet_url = _url_for_operation(sheet_path, sheet_operation, resources).replace(
        str(resources["asset"]), "9223372036854775807"
    )
    sheet_response = client.get(sheet_url, headers=admin_headers)
    assert sheet_response.status_code == 404, sheet_response.text


def test_openapi_docs_metadata_tags_errors_and_model_examples(client: TestClient) -> None:
    docs = client.get("/docs")
    assert docs.status_code == 200
    assert "text/html" in docs.headers["content-type"]

    redoc = client.get("/redoc")
    assert redoc.status_code == 200
    assert "text/html" in redoc.headers["content-type"]

    schema = production_app.openapi()
    info = schema["info"]
    assert info["contact"]["name"]
    assert info["contact"]["email"]
    assert info["license"]["name"] == "MIT"
    assert "### Conventions" in info["description"]
    assert len(schema["servers"]) >= 2
    assert any(server["url"].startswith("http://") for server in schema["servers"])
    assert any(server["url"].startswith("https://") for server in schema["servers"])

    expected_error_codes = {"401", "403", "404", "409", "422"}
    tag_names = {tag["name"] for tag in schema["tags"]}
    for path, path_item in schema["paths"].items():
        for method, operation in path_item.items():
            if method not in {"get", "post", "put", "patch", "delete"}:
                continue
            assert operation.get("tags"), f"{method.upper()} {path} missing tags"
            assert set(operation["tags"]).issubset(tag_names)
            assert operation.get("summary"), f"{method.upper()} {path} missing summary"
            assert operation.get("description"), f"{method.upper()} {path} missing description"
            responses = set(operation.get("responses", {}))
            missing_codes = expected_error_codes - responses
            assert not missing_codes, (
                f"{method.upper()} {path} missing error codes: {missing_codes}"
            )

    schemas = schema["components"]["schemas"]
    assert "HTTPValidationError" not in schemas
    for name, definition in schemas.items():
        if "enum" in definition or name.startswith(
            ("SingleResponse_", "DataResponse_", "ListResponse_")
        ):
            continue
        assert "example" in definition, f"OpenAPI schema {name} is missing an example"
