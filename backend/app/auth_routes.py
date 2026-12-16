from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import ConfigDict
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_roles
from app.auth_services import (
    authenticate_user,
    change_password,
    create_user,
    list_users,
    update_user,
)
from app.core.errors import AppError
from app.core.query import PaginationParams, pagination_params
from app.core.rate_limit import LoginRateLimiter
from app.core.schema import (
    ERROR_RESPONSES,
    ListResponse,
    SchemaBase,
    SingleResponse,
    error_response_spec,
)
from app.db import get_session
from app.models import User
from app.schemas import (
    AdminUser,
    AuthUser,
    ChangePasswordRequest,
    LoginRequest,
    LoginResult,
    UserCreateRequest,
    UserPatchRequest,
)

router = APIRouter(tags=["Auth"])
SessionDep = Annotated[Session, Depends(get_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]
Admin = Annotated[User, Depends(require_roles("admin"))]
login_rate_limiter = LoginRateLimiter(max_attempts=10, window_seconds=300)

LOGIN_RESPONSES: dict[int | str, dict[str, Any]] = {
    **ERROR_RESPONSES,
    429: error_response_spec(
        "Too many failed or repeated login attempts from this IP and email",
        code="login_rate_limited",
        message="Too many login attempts. Try again in five minutes",
    ),
}


class MessageResult(SchemaBase):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={"example": {"message": "Password updated"}},
    )

    message: str


def auth_user_data(user: User) -> dict[str, Any]:
    return AuthUser.model_validate(user).model_dump(mode="json")


def admin_user_data(user: User) -> dict[str, Any]:
    return AdminUser.model_validate(user).model_dump(mode="json")


@router.post(
    "/auth/login",
    summary="Sign in and obtain a bearer JWT",
    description=(
        "Authenticates an active user account with email and password and issues an HS256 bearer "
        "access token.\n\n"
        "- **Public endpoint** (no bearer token required).\n"
        "- **Rate limit**: 10 attempts per 5 minutes per `(client_ip, email)`."
    ),
    response_model=SingleResponse[LoginResult],
    responses=LOGIN_RESPONSES,
)
def login(payload: LoginRequest, request: Request, session: SessionDep) -> dict[str, Any]:
    ip_address = request.client.host if request.client is not None else "unknown"
    if not login_rate_limiter.allow_attempt(ip_address, payload.email):
        raise AppError(
            "login_rate_limited",
            "Too many login attempts. Try again in five minutes",
            429,
        )
    user, access_token, expires_in = authenticate_user(session, payload.email, payload.password)
    result = LoginResult(
        access_token=access_token,
        token_type="bearer",
        expires_in=expires_in,
        user=AuthUser.model_validate(user),
    )
    return {"data": result}


@router.get(
    "/auth/me",
    summary="Get signed-in user profile",
    description="Returns the `id`, `email`, `full_name`, and `role` of the currently authenticated user.",
    response_model=SingleResponse[AuthUser],
    responses=ERROR_RESPONSES,
)
def get_me(user: CurrentUser) -> dict[str, Any]:
    return {"data": auth_user_data(user)}


@router.post(
    "/auth/change-password",
    summary="Change current user password",
    description=(
        "Verifies `current_password` and updates the signed-in user's password hash. "
        "`new_password` must be at least 10 characters and differ from `current_password`."
    ),
    response_model=SingleResponse[MessageResult],
    responses=ERROR_RESPONSES,
)
def post_change_password(
    payload: ChangePasswordRequest,
    user: CurrentUser,
    session: SessionDep,
) -> dict[str, Any]:
    change_password(session, user.id, payload)
    return {"data": {"message": "Password updated"}}


@router.get(
    "/users",
    summary="List user accounts",
    description="**Admin only.** Returns paginated user accounts with optional search across email and full name.",
    response_model=ListResponse[AdminUser],
    responses=ERROR_RESPONSES,
)
def get_users(
    session: SessionDep,
    _admin: Admin,
    pagination: Annotated[PaginationParams, Depends(pagination_params)],
    q: str = Query(default="", max_length=120),
    sort: str = Query(default="email"),
    order: Literal["asc", "desc"] = Query(default="asc"),
) -> dict[str, Any]:
    records, metadata = list_users(session, pagination, q, sort, order)
    return {"data": [admin_user_data(user) for user in records], "meta": metadata}


@router.post(
    "/users",
    status_code=201,
    summary="Create a user account",
    description="**Admin only.** Creates an active user with role `admin`, `manager`, or `viewer`.",
    response_model=SingleResponse[AdminUser],
    responses=ERROR_RESPONSES,
)
def post_user(payload: UserCreateRequest, session: SessionDep, _admin: Admin) -> dict[str, Any]:
    user = create_user(session, payload)
    return {"data": admin_user_data(user)}


@router.patch(
    "/users/{user_id}",
    summary="Update a user account",
    description=(
        "**Admin only.** Updates full name, role, active flag, or password.\n\n"
        "- Rejects self-demotion or self-deactivation with `409` (`admin_self_change_forbidden`).\n"
        "- Protects the last active admin account with `409` (`last_active_admin`)."
    ),
    response_model=SingleResponse[AdminUser],
    responses=ERROR_RESPONSES,
)
def patch_user(
    user_id: int,
    payload: UserPatchRequest,
    session: SessionDep,
    admin: Admin,
) -> dict[str, Any]:
    user = update_user(session, user_id, admin.id, payload)
    return {"data": admin_user_data(user)}
