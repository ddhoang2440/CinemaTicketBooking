from __future__ import annotations

from datetime import timedelta
import random

from config import seed_uuid
from generators.bookings import CheckinCandidate


def generate_checkins(
    candidates: list[CheckinCandidate],
    staff_ids: list[str],
    rng: random.Random,
) -> list[tuple[object, ...]]:
    checkin_rows: list[tuple[object, ...]] = []
    for idx, cand in enumerate(candidates, start=1):
        offset_min = rng.randint(-25, 25)  # strictly inside [-30m, +30m] check-in window
        checked_in_at = cand.showtime_starts_at + timedelta(minutes=offset_min)
        checkin_rows.append(
            (
                seed_uuid("e00d", idx),
                cand.ticket_id,
                rng.choice(staff_ids),
                cand.showtime_id,
                checked_in_at,
            )
        )
    return checkin_rows

