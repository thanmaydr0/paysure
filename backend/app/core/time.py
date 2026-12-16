from datetime import date, datetime, time
from zoneinfo import ZoneInfo

from app.core.config import settings

IST = ZoneInfo("Asia/Kolkata")


def today_ist() -> date:
    if settings.app_fake_today:
        return date.fromisoformat(settings.app_fake_today)
    return datetime.now(IST).date()


def now_ist() -> datetime:
    if settings.app_fake_today:
        fake_date = date.fromisoformat(settings.app_fake_today)
        return datetime.combine(fake_date, time.min, tzinfo=IST)
    return datetime.now(IST)
