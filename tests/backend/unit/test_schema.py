from datetime import UTC, date, datetime
from decimal import Decimal

from app.core.schema import ISODate, ISTDateTime, MoneyDecimal, SchemaBase


class SerializationExample(SchemaBase):
    amount: MoneyDecimal
    day: ISODate
    timestamp: ISTDateTime


def test_schema_serialization_uses_money_strings_and_ist_timestamps() -> None:
    schema = SerializationExample(
        amount=Decimal("1.005"),
        day=date(2026, 12, 15),
        timestamp=datetime(2026, 12, 14, 20, 0, tzinfo=UTC),
    )

    assert schema.model_dump(mode="json") == {
        "amount": "1.01",
        "day": "2026-12-15",
        "timestamp": "2026-12-15T01:30:00+05:30",
    }
