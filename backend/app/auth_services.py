import hmac
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import DUMMY_PASSWORD_HASH, create_access_token, hash_password, verify_password
from app.core.config import settings
from app.core.enums import UserRole
from app.core.errors import ConflictError, NotFoundError, UnauthorizedError, ValidationFailed
from app.core.query import PaginationParams, ilike_search, safe_sort_column
from app.core.time import now_ist
from app.models import User
from app.schemas import ChangePasswordRequest, UserCreateRequest, UserPatchRequest


def authenticate_user(session: Session, email: str, password: str) -> tuple[User, str, int]:
    user = session.scalar(select(User).where(User.email == email))
    password_hash = user.password_hash if user is not None else DUMMY_PASSWORD_HASH
    password_is_valid = verify_password(password, password_hash)
    if user is None or not user.is_active or not password_is_valid:
        raise UnauthorizedError("Invalid email or password", code="invalid_credentials")

    if user.password_hash.startswith("$argon2"):
        user.password_hash = hash_password(password)
    user.last_login_at = now_ist()
    session.commit()
    return user, create_access_token(user), settings.access_token_minutes * 60


def change_password(session: Session, user_id: int, payload: ChangePasswordRequest) -> None:
    if hmac.compare_digest(
        payload.current_password.encode("utf-8"), payload.new_password.encode("utf-8")
    ):
        raise ValidationFailed(
            "New password must be different from the current password",
            details=[{"field": "new_password", "message": "Choose a different password"}],
        )

    with session.begin():
        user = session.scalar(select(User).where(User.id == user_id).with_for_update())
        if user is None or not user.is_active:
            raise NotFoundError("The user account was not found")
        if not verify_password(payload.current_password, user.password_hash):
            raise UnauthorizedError(
                "Current password is incorrect",
                code="invalid_current_password",
                details=[{"field": "current_password", "message": "Current password is incorrect"}],
            )
        user.password_hash = hash_password(payload.new_password)


def create_user(session: Session, request: UserCreateRequest) -> User:
    with session.begin():
        if request.role == UserRole.ADMIN:
            _lock_active_admins(session)
        user = User(
            email=str(request.email),
            full_name=request.full_name,
            password_hash=hash_password(request.password),
            role=request.role,
            is_active=True,
        )
        session.add(user)
        session.flush()
    return user


def list_users(
    session: Session,
    pagination: PaginationParams,
    search: str,
    sort: str,
    order: str,
) -> tuple[list[User], dict[str, int]]:
    query = select(User)
    if search:
        query = query.where(ilike_search([User.email, User.full_name], search))

    total = session.scalar(select(func.count()).select_from(query.subquery())) or 0
    sort_column = safe_sort_column(
        sort,
        {
            "id": User.id,
            "email": User.email,
            "full_name": User.full_name,
            "role": User.role,
            "is_active": User.is_active,
            "created_at": User.created_at,
        },
    )
    ordered_column = sort_column.desc() if order == "desc" else sort_column.asc()
    items = list(
        session.scalars(
            query.order_by(ordered_column)
            .offset((pagination.page - 1) * pagination.page_size)
            .limit(pagination.page_size)
        ).all()
    )
    return items, {
        "page": pagination.page,
        "page_size": pagination.page_size,
        "total": total,
        "total_pages": (total + pagination.page_size - 1) // pagination.page_size,
    }


def update_user(
    session: Session,
    target_user_id: int,
    actor_user_id: int,
    request: UserPatchRequest,
) -> User:
    changes: dict[str, Any] = request.model_dump(exclude_unset=True)
    with session.begin():
        active_admins = _lock_active_admins(session)
        target = session.scalar(select(User).where(User.id == target_user_id).with_for_update())
        if target is None:
            raise NotFoundError(f"User {target_user_id} was not found", code="user_not_found")

        next_role = changes.get("role", target.role)
        next_active = changes.get("is_active", target.is_active)
        removes_admin = (
            target.role == UserRole.ADMIN
            and target.is_active
            and (next_role != UserRole.ADMIN or not next_active)
        )
        if actor_user_id == target.id and removes_admin:
            raise ConflictError(
                "An admin cannot demote or deactivate their own account",
                code="admin_self_change_forbidden",
            )
        if removes_admin and len(active_admins) <= 1:
            raise ConflictError(
                "The last active admin cannot be demoted or deactivated",
                code="last_active_admin",
            )

        if "new_password" in changes:
            target.password_hash = hash_password(changes.pop("new_password"))
        for field, value in changes.items():
            setattr(target, field, value)
    return target


def _lock_active_admins(session: Session) -> list[User]:
    return list(
        session.scalars(
            select(User)
            .where(User.role == UserRole.ADMIN, User.is_active.is_(True))
            .order_by(User.id)
            .with_for_update()
        ).all()
    )
