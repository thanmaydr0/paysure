import json
import logging
import re
import sys
from datetime import UTC, datetime
from typing import Any

EVENT_PATTERN = re.compile(r"[a-zA-Z0-9_.-]{1,100}\Z")
SAFE_LOG_FIELDS = (
    "request_id",
    "http_method",
    "path",
    "status_code",
    "duration_ms",
    "status",
    "recipients",
    "sent",
    "failed",
    "skipped",
)


class SafeJsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        event = (
            record.msg if isinstance(record.msg, str) and not record.args else "application_event"
        )
        if not EVENT_PATTERN.fullmatch(event):
            event = "application_event"

        payload: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=UTC).isoformat(
                timespec="milliseconds"
            ),
            "level": record.levelname,
            "logger": record.name,
            "event": event,
        }
        for field in SAFE_LOG_FIELDS:
            value = getattr(record, field, None)
            if isinstance(value, (str, int, float)):
                payload[field] = value
        if record.exc_info is not None:
            exception_type = record.exc_info[0]
            if exception_type is not None:
                payload["exception_type"] = exception_type.__name__
        return json.dumps(payload, separators=(",", ":"), ensure_ascii=True)


def configure_safe_json_logging() -> None:
    app_logger = logging.getLogger("app")
    if any(isinstance(handler.formatter, SafeJsonFormatter) for handler in app_logger.handlers):
        return

    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(SafeJsonFormatter())
    app_logger.addHandler(handler)
    app_logger.setLevel(logging.INFO)
    app_logger.propagate = False
