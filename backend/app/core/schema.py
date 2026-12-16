from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Generic, TypeVar
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, PlainSerializer

from app.core.money import quantize_money

IST = ZoneInfo("Asia/Kolkata")
T = TypeVar("T")


def serialize_money(value: Decimal) -> str:
    return f"{quantize_money(value):.2f}"


def serialize_date(value: date) -> str:
    return value.isoformat()


def serialize_datetime(value: datetime) -> str:
    localized = value.replace(tzinfo=IST) if value.tzinfo is None else value.astimezone(IST)
    return localized.isoformat()


MoneyDecimal = Annotated[
    Decimal,
    PlainSerializer(serialize_money, return_type=str, when_used="json"),
]
ISODate = Annotated[date, PlainSerializer(serialize_date, return_type=str, when_used="json")]
ISTDateTime = Annotated[
    datetime,
    PlainSerializer(serialize_datetime, return_type=str, when_used="json"),
]


class SchemaBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PaginationMeta(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": {"page": 1, "page_size": 25, "total": 14, "total_pages": 1}},
    )

    page: int
    page_size: int
    total: int
    total_pages: int


class SingleResponse(SchemaBase, Generic[T]):
    data: T


class DataResponse(SchemaBase, Generic[T]):
    data: T
    meta: PaginationMeta | None = None


class ListResponse(SchemaBase, Generic[T]):
    data: list[T]
    meta: PaginationMeta


class ApiErrorDetail(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "field": "purchase_price",
                "message": "Purchase price must be greater than zero",
            }
        },
    )

    field: str
    message: str


class ApiError(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "code": "validation_error",
                "message": "Request validation failed",
                "details": [
                    {
                        "field": "purchase_price",
                        "message": "Purchase price must be greater than zero",
                    }
                ],
            }
        },
    )

    code: str
    message: str
    details: list[ApiErrorDetail]


class ApiErrorResponse(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "error": {
                    "code": "validation_error",
                    "message": "Request validation failed",
                    "details": [
                        {
                            "field": "purchase_price",
                            "message": "Purchase price must be greater than zero",
                        }
                    ],
                }
            }
        },
    )

    error: ApiError


def error_response_spec(
    description: str,
    *,
    code: str,
    message: str,
    details: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    return {
        "model": ApiErrorResponse,
        "description": description,
        "content": {
            "application/json": {
                "example": {
                    "error": {
                        "code": code,
                        "message": message,
                        "details": details or [],
                    }
                }
            }
        },
    }


ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    400: error_response_spec(
        "The request body was malformed",
        code="malformed_request",
        message="Malformed JSON request body",
    ),
    401: error_response_spec(
        "Authentication is required or the bearer token is invalid/expired",
        code="authentication_required",
        message="Sign in to use this endpoint",
    ),
    403: error_response_spec(
        "The current role cannot perform this action",
        code="insufficient_role",
        message="Your role cannot perform this action",
    ),
    404: error_response_spec(
        "The requested record was not found",
        code="not_found",
        message="The requested resource was not found",
    ),
    409: error_response_spec(
        "The request conflicts with current resource state or uniqueness constraints",
        code="conflict",
        message="The request conflicts with the current resource state",
    ),
    422: error_response_spec(
        "The request did not pass schema or business validation",
        code="validation_error",
        message="Request validation failed",
        details=[{"field": "page", "message": "Page must be at least 1"}],
    ),
}
