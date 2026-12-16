import csv
import io
from collections.abc import Callable
from datetime import date, datetime
from decimal import Decimal
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
from pathlib import Path
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Asset, Employee, ReminderLog, Subscription
from app.services.recommendations import build_recommendations

IST = ZoneInfo("Asia/Kolkata")


def test_global_assignment_and_renewal_history_filters(
    client: TestClient,
    admin_headers: dict[str, str],
    employee_factory: Callable[..., Employee],
    asset_factory: Callable[..., Asset],
    subscription_factory: Callable[..., Subscription],
    db_session: Session,
) -> None:
    from app.models import AssetHistory, RenewalHistory

    employee = employee_factory()
    asset = asset_factory()
    subscription = subscription_factory()
    db_session.add(
        AssetHistory(
            asset_id=asset.id,
            employee_id=employee.id,
            action="assigned",
            performed_by_user_id=1,
            note="Issued for the project",
        )
    )
    db_session.add(
        RenewalHistory(
            subscription_id=subscription.id,
            previous_renewal_date=date(2026, 11, 1),
            new_renewal_date=date(2026, 12, 1),
            billing_cycle="Monthly",
            cost_at_renewal=Decimal("1000.00"),
            performed_by_user_id=1,
        )
    )
    db_session.commit()

    asset_history = client.get(
        f"/api/assets/history?employee_id={employee.id}&asset_id={asset.id}",
        headers=admin_headers,
    )
    assert asset_history.status_code == 200, asset_history.text
    assert asset_history.json()["data"][0]["note"] == "Issued for the project"
    assert asset_history.json()["meta"]["total"] == 1

    renewal_history = client.get(
        f"/api/subscriptions/renewals/history?subscription_id={subscription.id}",
        headers=admin_headers,
    )
    assert renewal_history.status_code == 200, renewal_history.text
    assert renewal_history.json()["data"][0]["cost_at_renewal"] == "1000.00"


def test_csv_bom_injection_and_filtered_export_matches_list(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    employee = {
        "employee_id": "CSV-EDGE",
        "employee_name": "=1+1",
        "email": "csv-edge@example.com",
        "department": "Ops",
    }
    created = client.post("/api/employees", json=employee, headers=admin_headers)
    assert created.status_code == 201, created.text
    filters = "q=CSV-EDGE&department=ops&status=Active&page=1&page_size=100"
    listing = client.get(f"/api/employees?{filters}", headers=admin_headers)
    exported = client.get(f"/api/exports/employees.csv?{filters}", headers=admin_headers)
    assert exported.status_code == 200, exported.text
    assert exported.content.startswith(b"\xef\xbb\xbf")
    assert "employees_" in exported.headers["content-disposition"]
    decoded = exported.content.decode("utf-8-sig")
    rows = list(csv.DictReader(io.StringIO(decoded, newline="")))
    assert len(rows) == 1
    assert rows[0]["Employee ID"] == listing.json()["data"][0]["employee_id"]
    assert rows[0]["Name"] == "'=1+1"


def test_asset_qr_png_decodes_to_frontend_asset_url(
    client: TestClient,
    admin_headers: dict[str, str],
    asset_factory: Callable[..., Asset],
    db_session: Session,
) -> None:
    asset = asset_factory()
    db_session.commit()
    response = client.get(f"/api/assets/{asset.id}/qr.png?size=400", headers=admin_headers)
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "image/png"
    actual = Image.open(io.BytesIO(response.content)).convert("RGB")
    assert actual.size == (400, 400)
    import qrcode
    from PIL import Image as PillowImage

    expected_qr = qrcode.QRCode(
        error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=10, border=4
    )
    expected_qr.add_data(f"{settings.frontend_base_url.rstrip('/')}/assets/{asset.id}")
    expected_qr.make(fit=True)
    expected = expected_qr.make_image(fill_color="black", back_color="white").get_image()
    expected = expected.resize((400, 400), resample=PillowImage.Resampling.NEAREST)
    assert actual.tobytes() == expected.convert("RGB").tobytes()

    svg = client.get(f"/api/assets/{asset.id}/qr.svg", headers=admin_headers)
    label = client.get(f"/api/assets/{asset.id}/label.pdf", headers=admin_headers)
    sheet = client.get(f"/api/assets/qr-sheet.pdf?ids={asset.id}", headers=admin_headers)
    assert svg.status_code == 200 and b"<svg" in svg.content
    assert label.status_code == 200 and label.content.startswith(b"%PDF")
    assert sheet.status_code == 200 and sheet.content.startswith(b"%PDF")


def test_budget_month_upsert_default_comparison_and_dashboard(
    client: TestClient,
    admin_headers: dict[str, str],
    subscription_factory: Callable[..., Subscription],
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "app_fake_today", "2026-12-15")
    monkeypatch.setattr(settings, "default_monthly_budget", "2500.00")
    subscription_factory(
        subscription_cost=Decimal("3000.00"), billing_cycle="Monthly", used_licenses=1
    )
    db_session.commit()
    default = client.get("/api/budgets/current", headers=admin_headers)
    assert default.json()["data"]["amount"] == "2500.00"
    saved = client.put("/api/budgets/2026-12", json={"amount": "4000.00"}, headers=admin_headers)
    assert saved.status_code == 200, saved.text
    comparison = client.get("/api/budgets/comparison?months=2", headers=admin_headers)
    assert comparison.status_code == 200, comparison.text
    months = comparison.json()["data"]["months"]
    assert [item["month"] for item in months] == ["2026-11-01", "2026-12-01"]
    assert months[-1]["committed_monthly_equivalent"] == "3000.00"
    assert months[-1]["state"] == "Within budget"
    assert months[-1]["source"] == "explicit"
    assert months[0]["state"] == "Over budget"
    assert months[0]["source"] == "default"
    summary = client.get("/api/dashboard/summary", headers=admin_headers).json()["data"]
    assert summary["budget_month_amount"] == "4000.00"
    expenses = client.get("/api/dashboard/expenses", headers=admin_headers).json()["data"]
    assert len(expenses["monthly_vs_budget"]) == 12


def test_default_budget_setting_is_editable_and_used_as_fallback(
    client: TestClient,
    admin_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "default_monthly_budget", "2500.00")
    initial = client.get("/api/budgets/default", headers=admin_headers)
    assert initial.status_code == 200, initial.text
    assert initial.json()["data"] == {"amount": "2500.00", "source": "environment"}

    updated = client.put("/api/budgets/default", json={"amount": "4500.00"}, headers=admin_headers)
    assert updated.status_code == 200, updated.text
    assert updated.json()["data"] == {"amount": "4500.00", "source": "setting"}
    current = client.get("/api/budgets/current", headers=admin_headers)
    assert current.json()["data"]["amount"] == "4500.00"


def test_recommendations_estimate_caption_is_in_response_meta(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    response = client.get("/api/recommendations", headers=admin_headers)
    assert response.status_code == 200, response.text
    payload = response.json()
    assert "estimates" in payload["meta"]["caption"].lower()
    assert "items" in payload["data"]
    assert "summary" in payload["data"]
    assert "caption" not in payload["data"]


def test_reminder_run_batches_dedupes_and_retries_failures(
    client: TestClient,
    admin_headers: dict[str, str],
    subscription_factory: Callable[..., Subscription],
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    from app.services import reminders

    monkeypatch.setattr(settings, "app_fake_today", "2026-01-15")
    monkeypatch.setattr(settings, "mail_backend", "outbox")
    monkeypatch.setattr(reminders, "OUTBOX_DIRECTORY", tmp_path)
    assert (
        client.put(
            "/api/reminders/settings",
            json={
                "reminder_enabled": True,
                "reminder_lead_days": [7, 1],
                "reminder_recipients": ["ops@example.com"],
            },
            headers=admin_headers,
        ).status_code
        == 200
    )
    active1 = subscription_factory(subscription_name="Due A", next_renewal_date=date(2026, 1, 16))
    subscription_factory(subscription_name="Due B", next_renewal_date=date(2026, 1, 16))
    subscription_factory(subscription_name="Due C", next_renewal_date=date(2026, 1, 22))
    subscription_factory(
        subscription_name="Cancelled Due",
        next_renewal_date=date(2026, 1, 16),
        subscription_status="Cancelled",
    )
    db_session.commit()
    original_send = reminders.send_message
    attempts = 0

    def fail_once(message: EmailMessage) -> None:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise OSError("mail gateway unavailable")
        original_send(message)

    monkeypatch.setattr(reminders, "send_message", fail_once)
    failed = client.post("/api/reminders/run", headers=admin_headers)
    assert failed.status_code == 200, failed.text
    assert failed.json()["data"]["failed"] == 3
    db_session.expire_all()
    failed_log = (
        db_session.query(ReminderLog).filter(ReminderLog.subscription_id == active1.id).one()
    )
    assert failed_log.status == "failed"
    assert "mail gateway unavailable" in (failed_log.error or "")
    retry = client.post("/api/reminders/run", headers=admin_headers)
    assert retry.status_code == 200, retry.text
    assert retry.json()["data"]["sent"] == 1
    repeated = client.post("/api/reminders/run", headers=admin_headers)
    assert repeated.status_code == 200
    assert repeated.json()["data"]["skipped"] == 3
    files = list(tmp_path.glob("*.eml"))
    assert len(files) == 1
    message = BytesParser(policy=policy.default).parsebytes(files[0].read_bytes())
    assert message["To"] == "ops@example.com"
    assert "Due A" in message.get_body(preferencelist=("plain",)).get_content()
    assert "Due B" in message.get_body(preferencelist=("plain",)).get_content()
    assert "Due C" in message.get_body(preferencelist=("plain",)).get_content()
    assert "Cancelled Due" not in message.get_body(preferencelist=("plain",)).get_content()
    db_session.expire_all()
    logs = db_session.query(ReminderLog).filter(ReminderLog.subscription_id == active1.id).all()
    assert len(logs) == 1 and logs[0].status == "sent" and logs[0].error is None


def test_reminder_disabled_and_cron_secret_auth(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "cron_secret", "private-cron-key")
    unauthenticated = client.post("/api/reminders/run")
    assert unauthenticated.status_code == 401
    wrong = client.post("/api/reminders/run", headers={"X-Cron-Secret": "wrong"})
    assert wrong.status_code == 401
    allowed = client.post("/api/reminders/run", headers={"X-Cron-Secret": "private-cron-key"})
    assert allowed.status_code == 200
    assert allowed.json()["data"]["status"] == "disabled"


def test_recommendation_rules_and_savings_do_not_double_count() -> None:
    def sub(
        id: int,
        *,
        status: str = "Active",
        cost: str = "1000.00",
        cycle: str = "Monthly",
        used: int = 0,
        total: int = 10,
        renewal: date = date(2026, 1, 16),
        auto: bool = False,
        provider: str = "Provider",
        name: str | None = None,
    ) -> SimpleNamespace:
        return SimpleNamespace(
            id=id,
            subscription_status=status,
            subscription_cost=Decimal(cost),
            billing_cycle=cycle,
            used_licenses=used,
            total_licenses=total,
            next_renewal_date=renewal,
            auto_renewal=auto,
            service_provider=provider,
            subscription_name=name or f"Subscription {id}",
        )

    subscriptions = [
        sub(1, cost="500.00", used=0, auto=True, renewal=date(2026, 1, 22)),
        sub(2, cost="900.00", used=4, total=9, auto=True, renewal=date(2026, 1, 22)),
        sub(3, used=5, total=10),
        sub(4, status="Expired", auto=True),
        sub(5, provider="Provider", used=7, total=10),
        sub(6, provider="Provider", used=7, total=10),
        sub(7, used=10, total=10, renewal=date(2026, 1, 14)),
        sub(
            8,
            cost="11000.00",
            used=10,
            total=10,
            renewal=date(2026, 1, 22),
            auto=True,
            provider="Enterprise Vendor",
        ),
    ]
    asset_recent = SimpleNamespace(
        id=10,
        asset_status="Available",
        asset_code="AST-10",
        created_at=datetime(2025, 12, 1, tzinfo=IST),
    )
    asset_stale = SimpleNamespace(
        id=11,
        asset_status="Available",
        asset_code="AST-11",
        created_at=datetime(2025, 9, 1, tzinfo=IST),
    )
    asset_exactly_ninety_days = SimpleNamespace(
        id=12,
        asset_status="Available",
        asset_code="AST-12",
        created_at=datetime(2025, 10, 17, tzinfo=IST),
    )
    result = build_recommendations(
        subscriptions,
        [asset_recent, asset_stale, asset_exactly_ninety_days],
        {},
        today=date(2026, 1, 15),
        budget=Decimal("4000.00"),
        monthly_run_rate=Decimal("5000.00"),
    )
    items = result["items"]
    by_type = [item["type"] for item in items]
    assert by_type.count("zero_usage") == 1
    assert by_type.count("low_utilization") == 1
    assert by_type.count("auto_renew_before_review") == 2
    assert by_type.count("expired_with_auto_renew") == 1
    assert by_type.count("overlapping_category") == 1
    assert by_type.count("unassigned_stale_assets") == 1
    assert by_type.count("budget_overrun") == 1
    assert by_type.count("overdue_renewal") == 1
    assert by_type.count("billing_cycle_opportunity") == 1
    assert not any(
        item["type"] == "low_utilization" and item["subscription_ids"] == [3] for item in items
    )
    assert result["summary"]["estimated_monthly_saving"] == "900.00"
    assert result["summary"]["estimated_annual_saving"] == "10800.00"
    billing_hint = next(item for item in items if item["type"] == "billing_cycle_opportunity")
    assert "No discount is assumed" in billing_hint["explanation"]
