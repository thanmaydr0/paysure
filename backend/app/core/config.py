from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any

from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict
from sqlalchemy.engine import make_url

REPOSITORY_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_JWT_SECRET = "local-development-only-change-this-secret"
WEAK_JWT_SECRETS = {
    DEFAULT_JWT_SECRET,
    "replace-with-a-long-random-secret",
    "change-me",
    "changeme",
    "demo-only-change-me",
    "secret",
}


class Settings(BaseSettings):
    database_url: str
    test_database_url: str | None = None
    environment: str = Field(
        default="development", validation_alias=AliasChoices("ENVIRONMENT", "APP_ENV")
    )
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:5173"],
        validation_alias=AliasChoices("CORS_ORIGINS", "FRONTEND_ORIGIN"),
    )
    jwt_secret: str = Field(
        default=DEFAULT_JWT_SECRET,
        validation_alias=AliasChoices("JWT_SECRET", "SECRET_KEY"),
    )
    jwt_expire_minutes: int = Field(
        default=60, validation_alias=AliasChoices("JWT_EXPIRE_MINUTES", "ACCESS_TOKEN_MINUTES")
    )
    app_fake_today: str | None = None
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_use_tls: bool = True
    reminder_recipients: Annotated[list[str], NoDecode] = Field(default_factory=list)
    reminder_lead_days: Annotated[list[int], NoDecode] = Field(
        default_factory=lambda: [30, 14, 7, 1]
    )
    mail_backend: str = "console"
    reminder_scheduler: bool = False
    app_base_url: str = "http://localhost:8000"
    production_api_url: str = Field(
        default="",
        validation_alias=AliasChoices(
            "PRODUCTION_API_URL", "API_PRODUCTION_URL", "RENDER_EXTERNAL_URL"
        ),
    )
    frontend_base_url: str = "http://localhost:5173"
    cron_secret: str = ""
    db_disable_prepared: bool = False
    seed_demo_password: str = "demo-only-change-me"
    default_monthly_budget: str = Field(
        default="100000.00",
        validation_alias=AliasChoices("DEFAULT_MONTHLY_BUDGET", "MONTHLY_BUDGET"),
    )

    model_config = SettingsConfigDict(
        env_file=str(REPOSITORY_ROOT / ".env"),
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
    )

    @field_validator("database_url", "test_database_url", mode="before")
    @classmethod
    def normalize_postgres_url(cls, value: Any) -> Any:
        if value is None or value == "":
            return value
        url = make_url(str(value).strip())
        if url.drivername in {"postgres", "postgresql", "postgresql+psycopg2"}:
            url = url.set(drivername="postgresql+psycopg")
        if url.host and url.host.lower() not in {"localhost", "127.0.0.1", "::1"}:
            if "sslmode" not in url.query:
                url = url.set(query={**url.query, "sslmode": "require"})
        return url.render_as_string(hide_password=False)

    @field_validator("cors_origins", mode="before")
    @classmethod
    def split_cors_origins(cls, value: Any) -> Any:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("reminder_recipients", mode="before")
    @classmethod
    def split_reminder_recipients(cls, value: Any) -> Any:
        if isinstance(value, str):
            return [recipient.strip() for recipient in value.split(",") if recipient.strip()]
        return value

    @field_validator("reminder_lead_days", mode="before")
    @classmethod
    def split_reminder_days(cls, value: Any) -> Any:
        if isinstance(value, str):
            return [int(day.strip()) for day in value.split(",") if day.strip()]
        return value

    @property
    def secret_key(self) -> str:
        return self.jwt_secret

    @property
    def access_token_minutes(self) -> int:
        return self.jwt_expire_minutes

    @property
    def frontend_origin(self) -> str:
        return self.cors_origins[0] if self.cors_origins else self.frontend_base_url

    @property
    def monthly_budget(self) -> str:
        return self.default_monthly_budget


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()


def validate_production_settings(config: Settings = settings) -> None:
    """Reject known or weak JWT secrets when starting the production API."""
    if config.environment.strip().lower() != "production":
        return

    secret = config.jwt_secret.strip()
    if len(secret) < 32 or secret.lower() in WEAK_JWT_SECRETS:
        raise RuntimeError(
            "Production requires a non-default JWT_SECRET with at least 32 characters"
        )
