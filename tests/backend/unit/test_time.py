from datetime import UTC, datetime, tzinfo

from pytest import MonkeyPatch

from app.core import time as app_time
from app.core.config import Settings, settings


def test_today_ist_uses_date_after_utc_ist_midnight_boundary(
    monkeypatch: MonkeyPatch,
) -> None:
    frozen_utc = datetime(2026, 12, 14, 18, 45, tzinfo=UTC)

    class FrozenDatetime(datetime):
        @classmethod
        def now(cls, tz: tzinfo | None = None) -> datetime:
            if tz is None:
                return frozen_utc.replace(tzinfo=None)
            return frozen_utc.astimezone(tz)

    monkeypatch.setattr(settings, "app_fake_today", None)
    monkeypatch.setattr(app_time, "datetime", FrozenDatetime)

    assert app_time.today_ist().isoformat() == "2026-12-15"


def test_fake_today_controls_today_and_now(monkeypatch: MonkeyPatch) -> None:
    monkeypatch.setenv("APP_FAKE_TODAY", "2027-01-02")
    monkeypatch.setattr(
        app_time,
        "settings",
        Settings(database_url="postgresql+psycopg://localhost/paysure"),
    )

    assert app_time.today_ist().isoformat() == "2027-01-02"
    assert app_time.now_ist().isoformat() == "2027-01-02T00:00:00+05:30"
