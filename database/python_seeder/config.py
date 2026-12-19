from __future__ import annotations

from dataclasses import dataclass
from datetime import date
import os
from urllib.parse import urlparse


@dataclass(frozen=True)
class ProfileConfig:
    name: str
    movies: int
    cinemas: int
    auditoriums_range: tuple[int, int]
    past_days: int
    future_days: int
    customers: int
    staff: int


PROFILES: dict[str, ProfileConfig] = {
    "small": ProfileConfig(
        name="small",
        movies=10,
        cinemas=2,
        auditoriums_range=(3, 4),
        past_days=3,
        future_days=4,
        customers=40,
        staff=4,
    ),
    "medium": ProfileConfig(
        name="medium",
        movies=24,
        cinemas=5,
        auditoriums_range=(4, 6),
        past_days=5,
        future_days=7,
        customers=140,
        staff=8,
    ),
    "large": ProfileConfig(
        name="large",
        movies=36,
        cinemas=8,
        auditoriums_range=(5, 7),
        past_days=7,
        future_days=14,
        customers=280,
        staff=12,
    ),
}

ALLOWED_HOSTS = {"localhost", "127.0.0.1", "::1", "cinema-postgres"}
ALLOWED_DB_NAMES = {"cinema", "cinema_test", "cinema_dev"}
DEFAULT_DB_URL = "postgresql://cinema_user:cinema_dev_password_placeholder@127.0.0.1:55432/cinema"


@dataclass(frozen=True)
class SeederOptions:
    database_url: str
    profile: ProfileConfig
    seed: int
    ref_date: date
    past_days: int
    future_days: int
    batch_size: int
    execute: bool
    clean: bool


def validate_environment_and_url(database_url: str) -> tuple[str, str, int]:
    for env_key in ("NODE_ENV", "ENVIRONMENT", "APP_ENV"):
        if os.environ.get(env_key, "").strip().lower() == "production":
            raise RuntimeError(f"Refusing to run seeder when {env_key}=production.")

    parsed = urlparse(database_url)
    host = (parsed.hostname or "").strip().lower()
    port = parsed.port or 5432
    db_name = parsed.path.lstrip("/").strip()

    if host not in ALLOWED_HOSTS:
        raise RuntimeError(
            f"Refusing to connect to non-local host '{host}'. Allowed: {sorted(ALLOWED_HOSTS)}"
        )
    if db_name.lower() not in ALLOWED_DB_NAMES:
        raise RuntimeError(
            f"Refusing to seed database '{db_name}'. Allowed: {sorted(ALLOWED_DB_NAMES)}"
        )
    return db_name, host, port


def seed_uuid(prefix_hex4: str, index: int) -> str:
    return f"{prefix_hex4}0000-0000-4000-8000-{index:012d}"

