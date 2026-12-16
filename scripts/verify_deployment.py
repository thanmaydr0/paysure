import argparse
import getpass
import os
import re
import sys
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import urlparse

import httpx

MONEY_PATTERN = re.compile(r"^\d+\.\d{2}$")
DEFAULT_DEMO_EMAIL = "admin@example.test"


class CheckFailure(Exception):
    pass


@dataclass(frozen=True)
class CheckResult:
    name: str
    passed: bool
    detail: str


def normalize_base_url(value: str, label: str) -> str:
    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError(f"{label} must be an absolute HTTP or HTTPS URL")
    if parsed.path not in {"", "/"} or parsed.query or parsed.fragment:
        raise ValueError(f"{label} must be the service origin without a path or query")
    return value.rstrip("/")


def response_json(response: httpx.Response) -> object:
    try:
        return response.json()
    except ValueError as exc:
        raise CheckFailure("response was not valid JSON") from exc


def run_check(results: list[CheckResult], name: str, check: Callable[[], str]) -> None:
    try:
        detail = check()
    except (CheckFailure, httpx.HTTPError, ValueError) as exc:
        results.append(CheckResult(name, False, str(exc) or type(exc).__name__))
    else:
        results.append(CheckResult(name, True, detail))


def require_status(response: httpx.Response, expected: set[int]) -> None:
    if response.status_code not in expected:
        raise CheckFailure(
            f"HTTP {response.status_code}; expected {', '.join(map(str, sorted(expected)))}"
        )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Check a PayAssured deployment's API, CORS, login, and SPA routing."
    )
    parser.add_argument("--api-url", required=True, help="API origin, e.g. http://127.0.0.1:8000")
    parser.add_argument(
        "--web-url", required=True, help="Static site origin, e.g. http://127.0.0.1:4173"
    )
    parser.add_argument("--demo-email", default=DEFAULT_DEMO_EMAIL)
    args = parser.parse_args()

    try:
        api_url = normalize_base_url(args.api_url, "--api-url")
        web_url = normalize_base_url(args.web_url, "--web-url")
    except ValueError as exc:
        parser.error(str(exc))

    password = os.environ.get("VERIFY_DEMO_PASSWORD")
    if password is None:
        if not sys.stdin.isatty():
            parser.error("set VERIFY_DEMO_PASSWORD or run interactively to enter the demo password")
        password = getpass.getpass("Demo account password: ")

    web_origin = f"{urlparse(web_url).scheme}://{urlparse(web_url).netloc}"
    results: list[CheckResult] = []
    access_token: str | None = None
    timeout = httpx.Timeout(90.0, connect=15.0)

    with httpx.Client(timeout=timeout, follow_redirects=True) as client:

        def check_health() -> str:
            response = client.get(f"{api_url}/health")
            require_status(response, {200})
            payload = response_json(response)
            if not isinstance(payload, dict) or payload.get("data") != {"status": "ok"}:
                raise CheckFailure("health response shape did not match")
            return "HTTP 200; lightweight health envelope"

        run_check(results, "API /health", check_health)

        def check_login() -> str:
            nonlocal access_token
            response = client.post(
                f"{api_url}/auth/login",
                json={"email": args.demo_email, "password": password},
            )
            require_status(response, {200})
            payload = response_json(response)
            if not isinstance(payload, dict):
                raise CheckFailure("login response shape did not match")
            data = payload.get("data")
            if not isinstance(data, dict) or not isinstance(data.get("access_token"), str):
                raise CheckFailure("login response did not contain data.access_token")
            access_token = data["access_token"]
            return "HTTP 200; demo account received a bearer token"

        run_check(results, "Demo login", check_login)
        auth_headers = {"Authorization": f"Bearer {access_token}"} if access_token else {}

        def check_database_health() -> str:
            if not access_token:
                raise CheckFailure("login did not provide an access token")
            response = client.get(f"{api_url}/health/db", headers=auth_headers)
            require_status(response, {200})
            payload = response_json(response)
            if not isinstance(payload, dict) or payload.get("data") != {"status": "ok"}:
                raise CheckFailure("database health response shape did not match")
            return "HTTP 200; authenticated database probe succeeded"

        run_check(results, "API /health/db", check_database_health)

        def check_dashboard_summary() -> str:
            if not access_token:
                raise CheckFailure("login did not provide an access token")
            response = client.get(f"{api_url}/dashboard/summary", headers=auth_headers)
            require_status(response, {200})
            payload = response_json(response)
            if not isinstance(payload, dict) or not isinstance(payload.get("data"), dict):
                raise CheckFailure("dashboard response did not contain a data object")
            data = payload["data"]
            required_fields = {
                "total_assets",
                "active_subscriptions",
                "monthly_subscription_expense",
                "as_of_date",
            }
            if not required_fields.issubset(data):
                raise CheckFailure("dashboard summary is missing required fields")
            if not isinstance(
                data["monthly_subscription_expense"], str
            ) or not MONEY_PATTERN.fullmatch(data["monthly_subscription_expense"]):
                raise CheckFailure("dashboard money value is not a two-decimal string")
            return "HTTP 200; summary fields and money string shape are valid"

        run_check(results, "Dashboard summary", check_dashboard_summary)

        def check_cors_preflight() -> str:
            response = client.options(
                f"{api_url}/dashboard/summary",
                headers={
                    "Origin": web_origin,
                    "Access-Control-Request-Method": "GET",
                    "Access-Control-Request-Headers": "authorization",
                },
            )
            require_status(response, {200, 204})
            if response.headers.get("access-control-allow-origin") != web_origin:
                raise CheckFailure("CORS response did not allow the frontend origin")
            return "preflight accepted the configured frontend origin"

        run_check(results, "CORS preflight", check_cors_preflight)

        def check_deep_link() -> str:
            response = client.get(f"{web_url}/assets/1")
            require_status(response, {200})
            if "text/html" not in response.headers.get("content-type", "").lower():
                raise CheckFailure("deep link did not return HTML")
            if 'id="root"' not in response.text:
                raise CheckFailure("deep link did not return the frontend index document")
            return "HTTP 200; /assets/1 returned the SPA index document"

        run_check(results, "Frontend deep link", check_deep_link)

    for result in results:
        status = "PASS" if result.passed else "FAIL"
        print(f"{status} {result.name}: {result.detail}")

    passed_count = sum(result.passed for result in results)
    failed_count = len(results) - passed_count
    print(f"Result: {passed_count} passed, {failed_count} failed")
    return 0 if failed_count == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
