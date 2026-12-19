from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import os
import random

from faker import Faker

from config import ProfileConfig, seed_uuid


@dataclass(frozen=True)
class UsersData:
    user_rows: list[tuple[object, ...]]
    user_role_rows: list[tuple[object, ...]]
    customer_ids: list[str]
    staff_ids: list[str]


def generate_users(
    cfg: ProfileConfig,
    cinema_ids: list[str],
    role_map: dict[str, str],
    rng: random.Random,
    faker: Faker,
) -> UsersData:
    customer_role_id = role_map["customer"]
    staff_role_id = role_map["staff"]

    # Non-printable random hash for synthetic non-privileged accounts
    dummy_hash = hashlib.scrypt(
        os.urandom(16), salt=b"pyseed-salt", n=1024, r=8, p=1, dklen=32
    ).hex()
    now_utc = datetime.now(timezone.utc)

    user_rows: list[tuple[object, ...]] = []
    user_role_rows: list[tuple[object, ...]] = []
    customer_ids: list[str] = []
    staff_ids: list[str] = []
    user_seq = 1

    for s in range(1, cfg.staff + 1):
        u_id = seed_uuid("e006", user_seq)
        user_seq += 1
        assigned_cinema = cinema_ids[(s - 1) % len(cinema_ids)]
        staff_ids.append(u_id)
        user_rows.append(
            (
                u_id,
                f"pyseed_staff_{s:03d}@pyseed.cinema.local",
                dummy_hash,
                faker.name(),
                f"0903{rng.randint(100000, 999999)}",
                "active",
                True,
                now_utc,
                staff_role_id,
                assigned_cinema,
            )
        )
        user_role_rows.append((u_id, staff_role_id, assigned_cinema))

    for u in range(1, cfg.customers + 1):
        u_id = seed_uuid("e006", user_seq)
        user_seq += 1
        customer_ids.append(u_id)
        user_rows.append(
            (
                u_id,
                f"pyseed_cust_{u:04d}@pyseed.cinema.local",
                dummy_hash,
                faker.name(),
                f"0914{rng.randint(100000, 999999)}",
                "active",
                True,
                now_utc,
                customer_role_id,
                None,
            )
        )
        user_role_rows.append((u_id, customer_role_id, None))

    return UsersData(
        user_rows=user_rows,
        user_role_rows=user_role_rows,
        customer_ids=customer_ids,
        staff_ids=staff_ids,
    )

