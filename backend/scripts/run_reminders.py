import logging

from app.core.config import settings
from app.core.observability import configure_safe_json_logging
from app.db import SessionLocal
from app.services.reminders import run_reminders

logger = logging.getLogger("app.reminders")


def main() -> int:
    if settings.environment.strip().lower() == "production":
        configure_safe_json_logging()

    try:
        with SessionLocal() as session:
            result = run_reminders(session)
    except Exception:
        logger.exception("scheduled_reminders_failed")
        return 1

    if result["failed"]:
        logger.error("scheduled_reminders_incomplete", extra=result)
        return 1

    logger.info("scheduled_reminders_complete", extra=result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
