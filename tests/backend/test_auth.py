import jwt
import pytest
from fastapi.testclient import TestClient
from pytest import MonkeyPatch
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import hash_password, verify_password
from app.auth_routes import login_rate_limiter
from app.auth_services import update_user
from app.core.config import settings
from app.core.enums import UserRole
from app.core.errors import ConflictError
from app.models import User
from app.schemas import UserPatchRequest

ADMIN_CREDENTIALS = {"email": "admin@example.com", "password": "test-secret"}


def login(client: TestClient, email: str, password: str) -> dict[str, str]:
    response = client.post("/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return response.json()["data"]


def test_login_returns_token_user_and_updates_last_login(
    client: TestClient, db_session: Session
) -> None:
    response = client.post("/auth/login", json=ADMIN_CREDENTIALS)

    assert response.status_code == 200
    data = response.json()["data"]
    assert set(data) == {"access_token", "token_type", "expires_in", "user"}
    assert data["token_type"] == "bearer"
    assert data["expires_in"] == settings.access_token_minutes * 60
    assert data["user"] == {
        "id": 1,
        "email": "admin@example.com",
        "full_name": "",
        "role": "admin",
    }

    claims = jwt.decode(data["access_token"], settings.secret_key, algorithms=["HS256"])
    assert claims["sub"] == "1"
    assert claims["role"] == "admin"
    assert "exp" in claims
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {data['access_token']}"})
    assert me.status_code == 200
    assert me.json()["data"] == data["user"]
    user = db_session.scalar(select(User).where(User.email == "admin@example.com"))
    assert user is not None
    assert user.last_login_at is not None


def test_unknown_email_and_wrong_password_use_the_same_error(
    client: TestClient,
) -> None:
    wrong_password = client.post(
        "/auth/login", json={"email": "admin@example.com", "password": "wrong-password"}
    )
    unknown_email = client.post(
        "/auth/login",
        json={"email": "missing@example.com", "password": "wrong-password"},
    )

    assert wrong_password.status_code == unknown_email.status_code == 401
    assert (
        wrong_password.json()
        == unknown_email.json()
        == {
            "error": {
                "code": "invalid_credentials",
                "message": "Invalid email or password",
                "details": [],
            }
        }
    )
    assert wrong_password.headers["WWW-Authenticate"] == "Bearer"


def test_login_rate_limit_uses_the_error_envelope(
    client: TestClient, monkeypatch: MonkeyPatch
) -> None:
    monkeypatch.setattr(login_rate_limiter, "allow_attempt", lambda _ip, _email: False)

    response = client.post("/auth/login", json=ADMIN_CREDENTIALS)

    assert response.status_code == 429
    assert response.json() == {
        "error": {
            "code": "login_rate_limited",
            "message": "Too many login attempts. Try again in five minutes",
            "details": [],
        }
    }


def test_expired_and_tampered_tokens_are_rejected(client: TestClient) -> None:
    expired_token = jwt.encode(
        {"sub": "1", "role": "admin", "exp": 0}, settings.secret_key, algorithm="HS256"
    )
    valid_token = login(client, **ADMIN_CREDENTIALS)["access_token"]
    token_parts = valid_token.split(".")
    first_signature_character = "A" if token_parts[2][0] != "A" else "B"
    token_parts[2] = first_signature_character + token_parts[2][1:]
    tampered_token = ".".join(token_parts)

    for token in (expired_token, tampered_token):
        response = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert response.status_code == 401
        assert response.headers["WWW-Authenticate"] == "Bearer"
        assert response.json()["error"]["code"] == "invalid_token"


def test_password_change_requires_current_password_and_changes_login(
    client: TestClient,
) -> None:
    token = login(client, **ADMIN_CREDENTIALS)["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    same_password = client.post(
        "/auth/change-password",
        json={"current_password": "test-secret", "new_password": "test-secret"},
        headers=headers,
    )
    assert same_password.status_code == 422

    changed = client.post(
        "/auth/change-password",
        json={"current_password": "test-secret", "new_password": "different-secret"},
        headers=headers,
    )
    assert changed.status_code == 200
    assert changed.json()["data"]["message"] == "Password updated"
    assert client.post("/auth/login", json=ADMIN_CREDENTIALS).status_code == 401
    assert (
        client.post(
            "/auth/login",
            json={"email": "admin@example.com", "password": "different-secret"},
        ).status_code
        == 200
    )


def test_bcrypt_hashes_and_legacy_argon_hashes_verify() -> None:
    from pwdlib import PasswordHash

    password = "secure-password"
    bcrypt_hash = hash_password(password)
    legacy_hash = PasswordHash.recommended().hash(password)

    assert bcrypt_hash.startswith("bcrypt-sha256$$2")
    assert verify_password(password, bcrypt_hash)
    assert not verify_password("wrong-password", bcrypt_hash)
    assert verify_password(password, legacy_hash)


def test_admin_user_management_and_self_protection(client: TestClient) -> None:
    token = login(client, **ADMIN_CREDENTIALS)["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    created = client.post(
        "/users",
        json={
            "email": "new-user@example.com",
            "full_name": "New User",
            "role": "manager",
            "password": "initial-password",
        },
        headers=headers,
    )
    assert created.status_code == 201
    user_id = created.json()["data"]["id"]

    users = client.get("/users?q=new-user", headers=headers)
    assert users.status_code == 200
    assert users.json()["meta"]["total"] == 1
    updated = client.patch(
        f"/users/{user_id}",
        json={"full_name": "Renamed User", "reset_password": "replacement-password"},
        headers=headers,
    )
    assert updated.status_code == 200
    assert updated.json()["data"]["full_name"] == "Renamed User"
    assert (
        client.post(
            "/auth/login",
            json={"email": "new-user@example.com", "password": "replacement-password"},
        ).status_code
        == 200
    )

    self_change = client.patch("/users/1", json={"is_active": False}, headers=headers)
    assert self_change.status_code == 409
    assert self_change.json()["error"]["code"] == "admin_self_change_forbidden"


def test_last_active_admin_cannot_be_removed(db_session: Session) -> None:
    admin = User(
        email="only-admin@example.test",
        full_name="Only Admin",
        password_hash=hash_password("secure-password"),
        role=UserRole.ADMIN,
        is_active=True,
    )
    db_session.add(admin)
    db_session.commit()

    with pytest.raises(ConflictError, match="last active admin") as exception:
        update_user(
            db_session,
            target_user_id=admin.id,
            actor_user_id=999,
            request=UserPatchRequest(role=UserRole.MANAGER),
        )

    assert exception.value.code == "last_active_admin"
