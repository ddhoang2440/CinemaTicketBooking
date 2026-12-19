from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import random
from typing import Literal

from config import seed_uuid
from generators.movies import SeatSpec
from generators.showtimes import ShowtimeMeta

OccupancyBucket = Literal["empty", "low", "medium", "high", "sold_out"]


@dataclass(frozen=True)
class PaymentBlueprint:
    payment_id: str
    booking_id: str
    outcome: Literal["confirmed", "refunded", "cancelled_nopay", "payment_failed", "pending_payment"]
    total_vnd: int
    created_at: datetime
    processed_at: datetime | None
    cancelled_at: datetime | None


@dataclass(frozen=True)
class CheckinCandidate:
    ticket_id: str
    showtime_id: str
    showtime_starts_at: datetime


@dataclass(frozen=True)
class BookingsData:
    hold_group_rows: list[tuple[object, ...]]
    booking_rows: list[tuple[object, ...]]
    booking_seat_rows: list[tuple[object, ...]]
    booking_concession_rows: list[tuple[object, ...]]
    allocation_rows: list[tuple[object, ...]]
    ticket_rows: list[tuple[object, ...]]
    payment_blueprints: list[PaymentBlueprint]
    checkin_candidates: list[CheckinCandidate]


def generate_bookings(
    showtimes: list[ShowtimeMeta],
    customer_ids: list[str],
    concessions: list[tuple[str, int]],
    rng: random.Random,
) -> BookingsData:
    now_utc = datetime.now(timezone.utc)

    hold_group_rows: list[tuple[object, ...]] = []
    booking_rows: list[tuple[object, ...]] = []
    booking_seat_rows: list[tuple[object, ...]] = []
    booking_concession_rows: list[tuple[object, ...]] = []
    allocation_rows: list[tuple[object, ...]] = []
    ticket_rows: list[tuple[object, ...]] = []
    payment_blueprints: list[PaymentBlueprint] = []
    checkin_candidates: list[CheckinCandidate] = []

    hold_seq = 1
    booking_seq = 1
    alloc_seq = 1
    ticket_seq = 1
    payment_seq = 1

    for st in showtimes:
        if st.state in ("draft", "cancelled"):
            continue

        bucket: OccupancyBucket = rng.choices(
            ["empty", "low", "medium", "high", "sold_out"],
            weights=[15, 30, 30, 18, 3 if st.is_future_on_sale else 7],
            k=1,
        )[0]
        if bucket == "empty":
            continue

        if bucket == "low":
            ratio = 0.08 + rng.random() * 0.20
        elif bucket == "medium":
            ratio = 0.32 + rng.random() * 0.30
        elif bucket == "high":
            ratio = 0.68 + rng.random() * 0.20
        else:
            ratio = 1.0

        units: list[tuple[SeatSpec, ...]] = [
            (s,) for s in st.auditorium.seats if s.seat_type != "couple"
        ]
        units.extend(st.auditorium.couple_pairs.values())
        rng.shuffle(units)

        total_seats = len(st.auditorium.seats)
        target_seats = (
            total_seats if bucket == "sold_out" else min(total_seats, max(1, round(total_seats * ratio)))
        )

        allocated_count = 0
        unit_idx = 0

        while allocated_count < target_seats and unit_idx < len(units):
            desired = (
                4
                if bucket == "sold_out"
                else rng.choices([1, 2, 3, 4, 6], weights=[20, 45, 15, 15, 5], k=1)[0]
            )
            chosen: list[SeatSpec] = []
            while (
                unit_idx < len(units)
                and len(chosen) < desired
                and len(chosen) + len(units[unit_idx]) <= 8
            ):
                chosen.extend(units[unit_idx])
                unit_idx += 1
            if not chosen:
                break

            cust_id = rng.choice(customer_ids)
            hold_id = seed_uuid("e009", hold_seq)
            hold_seq += 1
            booking_id = seed_uuid("e00a", booking_seq)
            booking_code = f"PY{booking_seq:07d}"
            booking_seq += 1

            lead_hours = rng.randint(2, 72)
            created_at = min(
                st.starts_at - timedelta(hours=1),
                st.starts_at - timedelta(hours=lead_hours),
            )
            hold_expires_at = created_at + timedelta(minutes=5)
            booking_expires_at = created_at + timedelta(minutes=15)

            if bucket == "sold_out":
                outcome = "confirmed"
            else:
                outcome = rng.choices(
                    ["confirmed", "refunded", "cancelled_nopay", "payment_failed", "expired", "pending_payment"],
                    weights=[76, 8, 3, 7, 5, 3 if st.is_future_on_sale else 0],
                    k=1,
                )[0]

            seat_total = 0
            b_seat_batch: list[tuple[object, ...]] = []
            for s in chosen:
                unit_price = st.prices[s.seat_type]
                seat_total += unit_price
                b_seat_batch.append((booking_id, st.id, s.id, unit_price, created_at))

            concession_total = 0
            b_conc_batch: list[tuple[object, ...]] = []
            if concessions and rng.random() < 0.35:
                conc_id, conc_price = rng.choice(concessions)
                qty = 1 if rng.random() < 0.7 else 2
                concession_total += conc_price * qty
                b_conc_batch.append((booking_id, conc_id, qty, conc_price, created_at))

            total_vnd = seat_total + concession_total
            payment_id = seed_uuid("e00e", payment_seq)
            payment_seq += 1

            if outcome == "confirmed":
                allocated_count += len(chosen)
                confirmed_at = created_at + timedelta(minutes=1)
                hold_group_rows.append(
                    (hold_id, st.id, cust_id, "confirmed", f"pyseed-hold-{hold_id}", hold_expires_at, created_at, created_at)
                )
                booking_rows.append(
                    (
                        booking_id,
                        booking_code,
                        cust_id,
                        "Khách hàng PySeed",
                        "pyseed_cust@pyseed.cinema.local",
                        "0914000001",
                        hold_id,
                        payment_id,
                        f"pyseed-bk-{booking_id}",
                        "confirmed",
                        total_vnd,
                        booking_expires_at,
                        confirmed_at,
                        None,
                        created_at,
                        confirmed_at,
                    )
                )
                booking_seat_rows.extend(b_seat_batch)
                booking_concession_rows.extend(b_conc_batch)

                can_checkin = st.state in ("completed", "started")
                for s in chosen:
                    allocation_rows.append(
                        (
                            seed_uuid("e00b", alloc_seq),
                            st.id,
                            st.auditorium.id,
                            s.id,
                            booking_id,
                            hold_id,
                            "active",
                            confirmed_at,
                            None,
                            confirmed_at,
                            confirmed_at,
                        )
                    )
                    alloc_seq += 1

                    t_id = seed_uuid("e00c", ticket_seq)
                    ticket_seq += 1
                    is_checked_in = can_checkin and rng.random() < 0.72
                    qr_hash = hashlib.sha256(f"pyseed-qr-{t_id}".encode()).hexdigest()
                    ticket_rows.append(
                        (
                            t_id,
                            booking_id,
                            st.id,
                            s.id,
                            qr_hash,
                            "used" if is_checked_in else "valid",
                            confirmed_at,
                            confirmed_at,
                            confirmed_at,
                        )
                    )
                    if is_checked_in:
                        checkin_candidates.append(
                            CheckinCandidate(
                                ticket_id=t_id,
                                showtime_id=st.id,
                                showtime_starts_at=st.starts_at,
                            )
                        )

                payment_blueprints.append(
                    PaymentBlueprint(
                        payment_id=payment_id,
                        booking_id=booking_id,
                        outcome="confirmed",
                        total_vnd=total_vnd,
                        created_at=created_at,
                        processed_at=confirmed_at,
                        cancelled_at=None,
                    )
                )

            elif outcome in ("refunded", "cancelled_nopay"):
                confirmed_at = created_at + timedelta(minutes=1)
                cancelled_at = confirmed_at + timedelta(minutes=2)
                hold_group_rows.append(
                    (hold_id, st.id, cust_id, "confirmed", f"pyseed-hold-{hold_id}", hold_expires_at, created_at, cancelled_at)
                )
                booking_rows.append(
                    (
                        booking_id,
                        booking_code,
                        cust_id,
                        "Khách hàng PySeed",
                        "pyseed_cust@pyseed.cinema.local",
                        "0914000001",
                        hold_id,
                        payment_id,
                        f"pyseed-bk-{booking_id}",
                        "cancelled",
                        total_vnd,
                        booking_expires_at,
                        confirmed_at if outcome == "refunded" else None,
                        cancelled_at,
                        created_at,
                        cancelled_at,
                    )
                )
                booking_seat_rows.extend(b_seat_batch)
                booking_concession_rows.extend(b_conc_batch)

                if outcome == "refunded":
                    for s in chosen:
                        allocation_rows.append(
                            (
                                seed_uuid("e00b", alloc_seq),
                                st.id,
                                st.auditorium.id,
                                s.id,
                                booking_id,
                                hold_id,
                                "cancelled",
                                confirmed_at,
                                cancelled_at,
                                confirmed_at,
                                cancelled_at,
                            )
                        )
                        alloc_seq += 1
                        t_id = seed_uuid("e00c", ticket_seq)
                        ticket_seq += 1
                        qr_hash = hashlib.sha256(f"pyseed-qr-{t_id}".encode()).hexdigest()
                        ticket_rows.append(
                            (t_id, booking_id, st.id, s.id, qr_hash, "cancelled", confirmed_at, confirmed_at, cancelled_at)
                        )

                payment_blueprints.append(
                    PaymentBlueprint(
                        payment_id=payment_id,
                        booking_id=booking_id,
                        outcome=outcome,
                        total_vnd=total_vnd,
                        created_at=created_at,
                        processed_at=confirmed_at if outcome == "refunded" else cancelled_at,
                        cancelled_at=cancelled_at,
                    )
                )

            elif outcome in ("payment_failed", "expired"):
                hold_group_rows.append(
                    (hold_id, st.id, cust_id, "expired", f"pyseed-hold-{hold_id}", hold_expires_at, created_at, hold_expires_at)
                )
                booking_rows.append(
                    (
                        booking_id,
                        booking_code,
                        cust_id,
                        "Khách hàng PySeed",
                        "pyseed_cust@pyseed.cinema.local",
                        "0914000001",
                        hold_id,
                        payment_id if outcome == "payment_failed" else None,
                        f"pyseed-bk-{booking_id}",
                        outcome,
                        total_vnd,
                        booking_expires_at,
                        None,
                        None,
                        created_at,
                        booking_expires_at,
                    )
                )
                booking_seat_rows.extend(b_seat_batch)
                booking_concession_rows.extend(b_conc_batch)

                if outcome == "payment_failed":
                    payment_blueprints.append(
                        PaymentBlueprint(
                            payment_id=payment_id,
                            booking_id=booking_id,
                            outcome="payment_failed",
                            total_vnd=total_vnd,
                            created_at=created_at,
                            processed_at=created_at + timedelta(seconds=45),
                            cancelled_at=None,
                        )
                    )

            elif outcome == "pending_payment":
                pending_created = now_utc
                pending_hold_exp = pending_created + timedelta(minutes=5)
                pending_bk_exp = pending_created + timedelta(minutes=15)
                hold_group_rows.append(
                    (hold_id, st.id, cust_id, "active", f"pyseed-hold-{hold_id}", pending_hold_exp, pending_created, pending_created)
                )
                booking_rows.append(
                    (
                        booking_id,
                        booking_code,
                        cust_id,
                        "Khách hàng PySeed",
                        "pyseed_cust@pyseed.cinema.local",
                        "0914000001",
                        hold_id,
                        payment_id,
                        f"pyseed-bk-{booking_id}",
                        "pending_payment",
                        total_vnd,
                        pending_bk_exp,
                        None,
                        None,
                        pending_created,
                        pending_created,
                    )
                )
                booking_seat_rows.extend(b_seat_batch)
                payment_blueprints.append(
                    PaymentBlueprint(
                        payment_id=payment_id,
                        booking_id=booking_id,
                        outcome="pending_payment",
                        total_vnd=total_vnd,
                        created_at=pending_created,
                        processed_at=None,
                        cancelled_at=None,
                    )
                )

    return BookingsData(
        hold_group_rows=hold_group_rows,
        booking_rows=booking_rows,
        booking_seat_rows=booking_seat_rows,
        booking_concession_rows=booking_concession_rows,
        allocation_rows=allocation_rows,
        ticket_rows=ticket_rows,
        payment_blueprints=payment_blueprints,
        checkin_candidates=checkin_candidates,
    )

