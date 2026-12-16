import argparse
import logging
import os
import signal
from typing import Any

from apscheduler.schedulers.blocking import BlockingScheduler
from apscheduler.triggers.cron import CronTrigger

from app.core.time import IST
from app.services.reminders import run_scheduled_job

logger = logging.getLogger("app.reminders.cron")


def _cron_field(name: str, default: int, minimum: int, maximum: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    value = int(raw)
    if value < minimum or value > maximum:
        raise ValueError(f"{name} must be between {minimum} and {maximum}")
    return value


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    parser = argparse.ArgumentParser(description="Run daily IST subscription renewal reminders.")
    parser.add_argument("--once", action="store_true", help="Run the reminder job once and exit.")
    args = parser.parse_args()

    if args.once:
        run_scheduled_job()
        return

    hour = _cron_field("REMINDER_CRON_HOUR", 9, 0, 23)
    minute = _cron_field("REMINDER_CRON_MINUTE", 0, 0, 59)
    scheduler = BlockingScheduler(timezone=IST)
    scheduler.add_job(
        run_scheduled_job,
        CronTrigger(hour=hour, minute=minute, timezone=IST),
        id="daily-renewal-reminders",
        replace_existing=True,
        max_instances=1,
        coalesce=True,
    )

    def _shutdown(_signum: int, _frame: Any) -> None:
        logger.info("reminders_cron_stopping")
        scheduler.shutdown(wait=False)

    signal.signal(signal.SIGTERM, _shutdown)
    signal.signal(signal.SIGINT, _shutdown)
    logger.info("reminders_cron_started", extra={"hour": hour, "minute": minute, "timezone": "IST"})
    scheduler.start()


if __name__ == "__main__":
    main()
