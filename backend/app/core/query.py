from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from fastapi import Query
from sqlalchemy import or_, true
from sqlalchemy.sql import SQLColumnExpression

from app.core.errors import ValidationFailed


@dataclass(frozen=True)
class PaginationParams:
    page: int
    page_size: int


def pagination_params(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> PaginationParams:
    return PaginationParams(page=page, page_size=page_size)


def safe_sort_column(
    sort: str, allowed_columns: Mapping[str, SQLColumnExpression[Any]]
) -> SQLColumnExpression[Any]:
    column = allowed_columns.get(sort)
    if column is None:
        allowed = ", ".join(sorted(allowed_columns))
        raise ValidationFailed(
            f"Sort field must be one of: {allowed}",
            details=[{"field": "sort", "message": f"Allowed fields: {allowed}"}],
        )
    return column


def ilike_search(
    columns: Sequence[SQLColumnExpression[str]], search_term: str | None
) -> SQLColumnExpression[bool]:
    if not search_term:
        return true()
    escaped = search_term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    pattern = f"%{escaped}%"
    return or_(*(column.ilike(pattern, escape="\\") for column in columns))
