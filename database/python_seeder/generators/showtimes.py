from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import random
from typing import Literal

from config import seed_uuid
from generators.movies import AuditoriumSpec, MovieSpec

ShowtimeState = Literal["draft", "on_sale", "sales_paused", "started", "completed", "cancelled"]
TimeSlot = Literal["morning", "afternoon", "evening", "late_evening"]

SLOT_STARTS_ICT: dict[TimeSlot, tuple[int, ...]] = {
    "morning": (9 * 60 + 15, 10 * 60 + 30),
    "afternoon": (13 * 60, 14 * 60 + 15, 15 * 60 + 30),
    "evening": (17 * 60 + 30, 18 * 60 + 45, 19 * 60 + 45),
    "late_evening": (20 * 60 + 45, 21 * 60 + 45, 22 * 60 + 30),
}


@dataclass(frozen=True)
class ShowtimeMeta:
    id: str
    auditorium: AuditoriumSpec
    starts_at: datetime
    ends_at: datetime
    state: ShowtimeState
    is_future_on_sale: bool
    prices: dict[Literal["standard", "vip", "couple"], int]


@dataclass(frozen=True)
class ShowtimesData:
    showtime_rows: list[tuple[object, ...]]
    price_rows: list[tuple[object, ...]]
    showtimes: list[ShowtimeMeta]


def generate_showtimes(
    movies: list[MovieSpec],
    auditoriums: list[AuditoriumSpec],
    ref_date: date,
    past_days: int,
    future_days: int,
    rng: random.Random,
    existing_occupied: dict[str, list[tuple[datetime, datetime]]] | None = None,
) -> ShowtimesData:
    now_utc = datetime.now(timezone.utc)
    ref_instant = (
        now_utc
        if ref_date == now_utc.date()
        else datetime(ref_date.year, ref_date.month, ref_date.day, 12, 0, tzinfo=timezone.utc)
    )
    schedulable_movies = [m for m in movies if m.status in ("now_showing", "active")] or movies
    movie_weights = [m.weight for m in schedulable_movies]

    showtime_rows: list[tuple[object, ...]] = []
    price_rows: list[tuple[object, ...]] = []
    showtimes: list[ShowtimeMeta] = []

    st_seq = 1
    price_seq = 1

    for day_offset in range(-past_days, future_days + 1):
        day_date = ref_date + timedelta(days=day_offset)
        day_midnight_utc = datetime(day_date.year, day_date.month, day_date.day, 0, 0, tzinfo=timezone.utc)
        dow = day_date.weekday()  # Mon=0 .. Sun=6
        is_weekend = dow in (4, 5, 6)  # Fri, Sat, Sun

        for aud in auditoriums:
            target_slots = 4 if is_weekend else 3
            occupied: list[tuple[datetime, datetime]] = list(
                (existing_occupied or {}).get(aud.id, [])
            )
            added_slots = 0

            attempts = 0
            while added_slots < target_slots and attempts < target_slots * 4:
                attempts += 1
                slot: TimeSlot = rng.choices(
                    ["morning", "afternoon", "evening", "late_evening"],
                    weights=[10, 20, 35, 35],
                    k=1,
                )[0]
                start_min_ict = rng.choice(SLOT_STARTS_ICT[slot])
                starts_at = day_midnight_utc + timedelta(minutes=start_min_ict - 7 * 60)

                movie = rng.choices(schedulable_movies, weights=movie_weights, k=1)[0]
                compatible = [f for f in movie.formats if f in aud.supported_formats]
                fmt = rng.choice(compatible) if compatible else "2D"
                ends_at = starts_at + timedelta(minutes=movie.duration_min)
                end_with_buffer = ends_at + timedelta(minutes=16)

                if any(starts_at < iv_end and end_with_buffer > iv_start for iv_start, iv_end in occupied):
                    continue
                occupied.append((starts_at, end_with_buffer))
                added_slots += 1

                if ends_at < ref_instant - timedelta(hours=2):
                    state: ShowtimeState = "cancelled" if rng.random() < 0.06 else "completed"
                elif starts_at <= ref_instant <= ends_at:
                    state = "started"
                else:
                    state = rng.choices(
                        ["on_sale", "draft", "sales_paused"],
                        weights=[82, 12, 6],
                        k=1,
                    )[0]

                st_id = seed_uuid("e007", st_seq)
                st_seq += 1
                subtitle_type = (
                    "subtitled"
                    if fmt == "IMAX"
                    else rng.choices(["subtitled", "dubbed", "original"], weights=[70, 20, 10], k=1)[0]
                )

                showtime_rows.append(
                    (
                        st_id,
                        movie.id,
                        aud.cinema_id,
                        aud.id,
                        starts_at,
                        ends_at,
                        fmt,
                        subtitle_type,
                        state,
                    )
                )

                base_std = (
                    (145000 if fmt == "IMAX" else 115000 if fmt == "3D" else 85000)
                    + (15000 if is_weekend else 0)
                    + (10000 if slot in ("evening", "late_evening") else 0)
                )
                prices: dict[Literal["standard", "vip", "couple"], int] = {
                    "standard": base_std,
                    "vip": base_std + 25000,
                    "couple": base_std * 2 + 20000,
                }
                for seat_type, amount_vnd in prices.items():
                    price_rows.append((seed_uuid("e008", price_seq), st_id, seat_type, amount_vnd))
                    price_seq += 1

                showtimes.append(
                    ShowtimeMeta(
                        id=st_id,
                        auditorium=aud,
                        starts_at=starts_at,
                        ends_at=ends_at,
                        state=state,
                        is_future_on_sale=(state == "on_sale" and starts_at > ref_instant),
                        prices=prices,
                    )
                )

    return ShowtimesData(showtime_rows=showtime_rows, price_rows=price_rows, showtimes=showtimes)

