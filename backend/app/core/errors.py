from typing import Any


class AppError(Exception):
    def __init__(
        self,
        code: str,
        message: str,
        status: int,
        details: list[dict[str, str]] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.details = details or []

    def as_dict(self) -> dict[str, Any]:
        return {"code": self.code, "message": self.message, "details": self.details}


class NotFoundError(AppError):
    def __init__(
        self,
        message: str = "The requested resource was not found",
        *,
        code: str = "not_found",
        details: list[dict[str, str]] | None = None,
    ) -> None:
        super().__init__(code, message, 404, details)


class ConflictError(AppError):
    def __init__(
        self,
        message: str = "The request conflicts with the current resource state",
        *,
        code: str = "conflict",
        details: list[dict[str, str]] | None = None,
    ) -> None:
        super().__init__(code, message, 409, details)


class ValidationFailed(AppError):
    def __init__(
        self,
        message: str = "Request validation failed",
        *,
        code: str = "validation_error",
        details: list[dict[str, str]] | None = None,
    ) -> None:
        super().__init__(code, message, 422, details)


class UnauthorizedError(AppError):
    def __init__(
        self,
        message: str = "Authentication is required",
        *,
        code: str = "unauthorized",
        details: list[dict[str, str]] | None = None,
    ) -> None:
        super().__init__(code, message, 401, details)


class ForbiddenError(AppError):
    def __init__(
        self,
        message: str = "You do not have permission to perform this action",
        *,
        code: str = "forbidden",
        details: list[dict[str, str]] | None = None,
    ) -> None:
        super().__init__(code, message, 403, details)
