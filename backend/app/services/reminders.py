import html
import logging
import smtplib
import ssl
from datetime import timedelta
from email.message import EmailMessage
from pathlib import Path
from typing import cast
from uuid import uuid4

from sqlalchemy import func, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import BillingCycle, ReminderStatus, SubscriptionStatus
from app.core.errors import ValidationFailed
from app.core.time import today_ist
from app.models import AppSetting, ReminderLog, Subscription
from app.services.subscription_calc import license_utilization_percent, monthly_equivalent_cost

logger = logging.getLogger("app.reminders")
ADVISORY_LOCK_KEY = 809_344_271_205
OUTBOX_DIRECTORY = Path(__file__).resolve().parents[2] / "outbox"


def _setting(session: Session, key: str) -> str | None:
    record = session.get(AppSetting, key)
    return record.value if record else None


def read_settings(session: Session) -> dict[str, object]:
    enabled = _setting(session, "reminder_enabled")
    lead_days = _setting(session, "reminder_lead_days")
    recipients = _setting(session, "reminder_recipients")
    return {
        "reminder_enabled": enabled.lower() == "true" if enabled else False,
        "reminder_lead_days": (
            [int(value) for value in lead_days.split(",") if value.strip()]
            if lead_days is not None
            else list(settings.reminder_lead_days)
        ),
        "reminder_recipients": (
            [value.strip() for value in recipients.split(",") if value.strip()]
            if recipients is not None
            else list(settings.reminder_recipients)
        ),
    }


def update_settings(
    session: Session,
    *,
    enabled: bool,
    lead_days: list[int],
    recipients: list[str],
) -> dict[str, object]:
    if any(day < 1 or day > 365 for day in lead_days):
        raise ValidationFailed(
            "Reminder lead days must be between 1 and 365",
            details=[{"field": "reminder_lead_days", "message": "Use values from 1 to 365"}],
        )
    normalized_days = sorted(set(lead_days), reverse=True)
    normalized_recipients = sorted({address.strip().lower() for address in recipients})
    if not normalized_days or not normalized_recipients:
        raise ValidationFailed("At least one reminder day and recipient are required")
    values = {
        "reminder_enabled": str(enabled).lower(),
        "reminder_lead_days": ",".join(str(day) for day in normalized_days),
        "reminder_recipients": ",".join(normalized_recipients),
    }
    with session.begin():
        for key, value in values.items():
            current = session.get(AppSetting, key, with_for_update=True)
            if current is None:
                session.add(AppSetting(key=key, value=value))
            else:
                current.value = value
    return read_settings(session)


def _email_message(
    recipient: str,
    subscriptions: list[Subscription],
    *,
    subject: str,
    test: bool = False,
) -> EmailMessage:
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = settings.smtp_from or "paysure@example.test"
    message["To"] = recipient
    if test:
        plain = "This is a test message from PaySure renewal reminders."
        html_body = (
            '<div style="font-family:Arial,sans-serif;color:#18231f">'
            '<h2 style="color:#1b5946">PaySure reminder test</h2>'
            "<p>This is a test message. Reminder email delivery is configured.</p></div>"
        )
    else:
        lines = ["Upcoming subscription renewals", ""]
        html_rows: list[str] = []
        for item in subscriptions:
            monthly = monthly_equivalent_cost(
                item.subscription_cost, BillingCycle(item.billing_cycle)
            )
            utilization = license_utilization_percent(item.total_licenses, item.used_licenses)
            lines.append(
                f"{item.subscription_name} | {item.service_provider} | "
                f"{item.subscription_cost:.2f} ({item.billing_cycle}) | "
                f"renewal {item.next_renewal_date.isoformat()} | "
                f"auto-renew {'on' if item.auto_renewal else 'off'} | "
                f"usage {item.used_licenses}/{item.total_licenses} ({utilization:.1f}%) | "
                f"monthly equivalent {monthly:.2f}"
            )
            cells = (
                html.escape(item.subscription_name),
                html.escape(item.service_provider),
                f"₹{item.subscription_cost:.2f} ({html.escape(item.billing_cycle.value)})",
                item.next_renewal_date.isoformat(),
                "On" if item.auto_renewal else "Off",
                f"{item.used_licenses}/{item.total_licenses} ({utilization:.1f}%)",
            )
            html_rows.append(
                "<tr>"
                + "".join(
                    f'<td style="padding:8px;border-bottom:1px solid #d8e0dc">{cell}</td>'
                    for cell in cells
                )
                + "</tr>"
            )
        plain = "\n".join(lines)
        html_body = (
            '<div style="font-family:Arial,sans-serif;color:#18231f">'
            '<h2 style="color:#1b5946">Upcoming subscription renewals</h2>'
            '<table style="border-collapse:collapse;width:100%;text-align:left">'
            '<thead><tr style="background:#edf3ef">'
            + "".join(
                '<th style="padding:8px;border-bottom:1px solid #c7d2cc">' + heading + "</th>"
                for heading in (
                    "Subscription",
                    "Provider",
                    "Cost",
                    "Renewal",
                    "Auto-renew",
                    "Usage",
                )
            )
            + "</tr></thead><tbody>"
            + "".join(html_rows)
            + "</tbody></table></div>"
        )
    message.set_content(plain)
    message.add_alternative(html_body, subtype="html")
    return message


def send_message(message: EmailMessage) -> None:
    backend = settings.mail_backend.strip().lower()
    if backend == "outbox":
        OUTBOX_DIRECTORY.mkdir(parents=True, exist_ok=True)
        stamp = today_ist().isoformat()
        file_path = OUTBOX_DIRECTORY / f"reminder-{stamp}-{uuid4().hex}.eml"
        file_path.write_bytes(message.as_bytes())
        return
    if backend == "console":
        logger.info("mail_console_delivery", extra={"subject": str(message["Subject"])})
        return
    if backend != "smtp":
        raise ValueError("MAIL_BACKEND must be smtp, console or outbox")
    if not settings.smtp_host or not settings.smtp_from:
        raise ValueError("SMTP_HOST and SMTP_FROM are required when MAIL_BACKEND=smtp")
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as client:
        client.starttls(context=ssl.create_default_context())
        if settings.smtp_username:
            client.login(settings.smtp_username, settings.smtp_password)
        client.send_message(message)


def send_test_email(recipient: str) -> None:
    message = _email_message(recipient, [], subject="PaySure reminder test", test=True)
    send_message(message)


def _save_delivery_log(
    session: Session,
    subscription: Subscription,
    recipient: str,
    days_before: int,
    *,
    status: ReminderStatus,
    error_text: str | None = None,
) -> None:
    existing = session.scalar(
        select(ReminderLog).where(
            ReminderLog.subscription_id == subscription.id,
            ReminderLog.renewal_date == subscription.next_renewal_date,
            ReminderLog.days_before == days_before,
            ReminderLog.recipient == recipient,
        )
    )
    if existing is None:
        session.add(
            ReminderLog(
                subscription_id=subscription.id,
                renewal_date=subscription.next_renewal_date,
                days_before=days_before,
                recipient=recipient,
                status=status,
                error=error_text,
            )
        )
    else:
        existing.status = status
        existing.error = error_text


def run_reminders(session: Session) -> dict[str, int | str]:
    engine = cast(Engine, session.get_bind())
    lock_connection = engine.connect()
    locked = bool(
        lock_connection.execute(
            text("SELECT pg_try_advisory_lock(:lock_key)"), {"lock_key": ADVISORY_LOCK_KEY}
        ).scalar_one()
    )
    if not locked:
        lock_connection.close()
        return {"status": "locked", "recipients": 0, "sent": 0, "failed": 0, "skipped": 0}

    sent = 0
    failed = 0
    skipped = 0
    recipients: list[str] = []
    try:
        with session.begin():
            configured = read_settings(session)
            if not configured["reminder_enabled"]:
                return {
                    "status": "disabled",
                    "recipients": 0,
                    "sent": 0,
                    "failed": 0,
                    "skipped": 0,
                }
            lead_days = configured["reminder_lead_days"]
            recipient_values = configured["reminder_recipients"]
            if not isinstance(lead_days, list) or not isinstance(recipient_values, list):
                raise ValueError("Stored reminder settings are invalid")
            recipients = [str(recipient) for recipient in recipient_values]
            today = today_ist()
            due_dates = {today + timedelta(days=day): day for day in lead_days}
            due_subscriptions = list(
                session.scalars(
                    select(Subscription)
                    .where(
                        Subscription.subscription_status == SubscriptionStatus.ACTIVE,
                        Subscription.next_renewal_date.in_(list(due_dates)),
                    )
                    .order_by(Subscription.next_renewal_date, Subscription.id)
                ).all()
            )
            due_keys = {
                (item.id, item.next_renewal_date, due_dates[item.next_renewal_date])
                for item in due_subscriptions
            }
            if not due_subscriptions:
                return {
                    "status": "no_due_subscriptions",
                    "recipients": 0,
                    "sent": 0,
                    "failed": 0,
                    "skipped": 0,
                }

        for recipient in recipients:
            with session.begin():
                due_subscriptions = list(
                    session.scalars(
                        select(Subscription)
                        .where(
                            Subscription.subscription_status == SubscriptionStatus.ACTIVE,
                            Subscription.next_renewal_date.in_(list(due_dates)),
                        )
                        .order_by(Subscription.next_renewal_date, Subscription.id)
                    ).all()
                )
                delivered_keys = set(
                    session.execute(
                        select(
                            ReminderLog.subscription_id,
                            ReminderLog.renewal_date,
                            ReminderLog.days_before,
                        ).where(
                            ReminderLog.recipient == recipient,
                            ReminderLog.status == ReminderStatus.SENT,
                        )
                    ).all()
                )
                pending = [
                    item
                    for item in due_subscriptions
                    if (
                        item.id,
                        item.next_renewal_date,
                        due_dates[item.next_renewal_date],
                    )
                    not in delivered_keys
                ]
                skipped += len(due_keys.intersection(delivered_keys))
                if not pending:
                    continue
                try:
                    message = _email_message(
                        recipient,
                        pending,
                        subject=f"PaySure: {len(pending)} subscription renewal(s) need review",
                    )
                    send_message(message)
                except Exception as exc:
                    failed += len(pending)
                    error_text = f"{type(exc).__name__}: {exc}"[:2000]
                    for item in pending:
                        _save_delivery_log(
                            session,
                            item,
                            recipient,
                            due_dates[item.next_renewal_date],
                            status=ReminderStatus.FAILED,
                            error_text=error_text,
                        )
                else:
                    sent += 1
                    for item in pending:
                        _save_delivery_log(
                            session,
                            item,
                            recipient,
                            due_dates[item.next_renewal_date],
                            status=ReminderStatus.SENT,
                        )
        return {
            "status": "sent" if sent else "failed" if failed else "no_due_subscriptions",
            "recipients": len(recipients),
            "sent": sent,
            "failed": failed,
            "skipped": skipped,
        }
    finally:
        lock_connection.execute(
            text("SELECT pg_advisory_unlock(:lock_key)"), {"lock_key": ADVISORY_LOCK_KEY}
        )
        lock_connection.close()


def reminder_logs(
    session: Session, *, page: int, page_size: int, status: ReminderStatus | None
) -> tuple[list[dict[str, object]], dict[str, int]]:
    from app.services.bonus import page_meta

    query = select(ReminderLog, Subscription).join(
        Subscription, Subscription.id == ReminderLog.subscription_id
    )
    if status:
        query = query.where(ReminderLog.status == status)
    total_query = query.order_by(None).subquery()
    total = int(session.scalar(select(func.count()).select_from(total_query)) or 0)
    rows = session.execute(
        query.order_by(ReminderLog.sent_at.desc(), ReminderLog.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return (
        [
            {
                "id": log.id,
                "subscription_id": log.subscription_id,
                "subscription_name": subscription.subscription_name,
                "recipient": log.recipient,
                "renewal_date": log.renewal_date,
                "days_before": log.days_before,
                "status": log.status.value,
                "error": log.error,
                "sent_at": log.sent_at,
            }
            for log, subscription in rows
        ],
        page_meta(total, page, page_size),
    )


def run_scheduled_job() -> None:
    from app.db import SessionLocal

    with SessionLocal() as session:
        try:
            result = run_reminders(session)
            logger.info("scheduled_reminders_complete", extra={"result": result})
        except Exception:
            logger.exception("scheduled_reminders_failed")
