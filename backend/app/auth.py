import hashlib
from collections.abc import Callable
from datetime import timedelta
from enum import Enum
from typing import Annotated, Any

import bcrypt
import jwt
from fastapi import APIRouter, Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from pwdlib.exceptions import PwdlibError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import UserRole
from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.time import now_ist
from app.db import get_session
from app.models import User

password_hash = PasswordHash.recommended()
bearer = HTTPBearer(auto_error=False)
BCRYPT_MARKER = "bcrypt-sha256$"


def _bcrypt_payload(password: str) -> bytes:
    return hashlib.sha256(password.encode("utf-8")).digest()


def hash_password(password: str) -> str:
    hashed = bcrypt.hashpw(_bcrypt_payload(password), bcrypt.gensalt(rounds=12))
    return f"{BCRYPT_MARKER}{hashed.decode('ascii')}"


def verify_password(password: str, hashed: str) -> bool:
    if hashed.startswith(BCRYPT_MARKER):
        try:
            return bool(
                bcrypt.checkpw(
                    _bcrypt_payload(password), hashed.removeprefix(BCRYPT_MARKER).encode("ascii")
                )
            )
        except (UnicodeEncodeError, ValueError):
            return False
    if hashed.startswith("$2"):
        try:
            return bool(bcrypt.checkpw(password.encode("utf-8"), hashed.encode("ascii")))
        except (UnicodeEncodeError, ValueError):
            return False
    if hashed.startswith("$argon2"):
        try:
            return password_hash.verify(password, hashed)
        except PwdlibError:
            return False
    return False


DUMMY_PASSWORD_HASH = hash_password("invalid-account-password")


def create_access_token(user: User) -> str:
    expires = now_ist() + timedelta(minutes=settings.access_token_minutes)
    return jwt.encode(
        {"sub": str(user.id), "role": user.role, "exp": expires},
        settings.secret_key,
        algorithm="HS256",
    )


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    session: Annotated[Session, Depends(get_session)],
) -> User:
    if credentials is None:
        raise UnauthorizedError("Sign in to use this endpoint", code="authentication_required")
    try:
        payload: dict[str, Any] = jwt.decode(
            credentials.credentials,
            settings.secret_key,
            algorithms=["HS256"],
            options={"require": ["sub", "role", "exp"]},
        )
        user_id = int(payload["sub"])
        UserRole(payload["role"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError):
        raise UnauthorizedError(
            "The access token is invalid or expired", code="invalid_token"
        ) from None
    user = session.get(User, user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("The access token is invalid or expired", code="invalid_token")
    session.commit()
    return user


def require_roles(*roles: str) -> Callable[..., User]:
    def dependency(user: Annotated[User, Depends(get_current_user)]) -> User:
        if user.role not in roles:
            raise ForbiddenError("Your role cannot perform this action", code="insufficient_role")
        return user

    return dependency


def authenticated_router(prefix: str = "", tags: list[str | Enum] | None = None) -> APIRouter:
    return APIRouter(
        prefix=prefix,
        tags=tags,
        dependencies=[Depends(get_current_user)],
    )
