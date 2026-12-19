from __future__ import annotations

from dataclasses import dataclass
from typing import Any
import psycopg


@dataclass(frozen=True)
class IntegrityCheckResult:
    name: str
    violations: int


def run_integrity_checks(conn: psycopg.Connection[Any]) -> list[IntegrityCheckResult]:
    checks: list[tuple[str, str]] = [
        (
            "showtime_overlaps",
            """
            SELECT count(*)
            FROM core.showtimes a
            JOIN core.showtimes b
              ON a.auditorium_id = b.auditorium_id
             AND a.id < b.id
             AND a.state IN ('draft', 'on_sale', 'sales_paused', 'started')
             AND b.state IN ('draft', 'on_sale', 'sales_paused', 'started')
             AND tstzrange(a.starts_at, a.ends_at + interval '15 minutes', '[)')
              && tstzrange(b.starts_at, b.ends_at + interval '15 minutes', '[)')
            """,
        ),
        (
            "duplicate_active_seat_allocations",
            """
            SELECT count(*) FROM (
              SELECT showtime_id, seat_id
              FROM core.seat_allocations
              WHERE status = 'active'
              GROUP BY 1, 2
              HAVING count(*) > 1
            ) t
            """,
        ),
        (
            "split_couple_pairs",
            """
            SELECT count(*) FROM (
              SELECT bs.booking_id, s.couple_pair_id
              FROM core.booking_seats bs
              JOIN core.seats s ON s.id = bs.seat_id
              WHERE bs.booking_id::text LIKE 'e00%'
                AND s.couple_pair_id IS NOT NULL
              GROUP BY bs.booking_id, s.couple_pair_id
              HAVING count(*) <> 2
            ) t
            """,
        ),
        (
            "booking_payment_mismatches",
            """
            SELECT count(*)
            FROM core.bookings b
            LEFT JOIN payment.payments p ON p.id = b.payment_id
            WHERE b.id::text LIKE 'e00%'
              AND (
                (b.status = 'confirmed' AND (p.id IS NULL OR p.status <> 'succeeded' OR p.amount_vnd <> b.total_vnd))
                OR (b.status = 'payment_failed' AND (p.id IS NULL OR p.status <> 'failed'))
                OR (b.status = 'pending_payment' AND (p.id IS NULL OR p.status <> 'initiated'))
              )
            """,
        ),
        (
            "refund_payment_mismatches",
            """
            SELECT count(*)
            FROM payment.refunds r
            JOIN payment.payments p ON p.id = r.payment_id
            WHERE r.id::text LIKE 'e00%'
              AND (r.amount_vnd > p.amount_vnd OR p.status <> 'refunded')
            """,
        ),
        (
            "checkin_window_or_ticket_violations",
            """
            SELECT count(*)
            FROM core.ticket_checkins tc
            JOIN core.tickets t ON t.id = tc.ticket_id
            JOIN core.showtimes s ON s.id = tc.showtime_id
            WHERE tc.id::text LIKE 'e00%'
              AND (
                t.status <> 'used'
                OR tc.checked_in_at < (s.starts_at - interval '30 minutes')
                OR tc.checked_in_at > (s.starts_at + interval '30 minutes')
              )
            """,
        ),
        (
            "occupancy_exceeds_capacity",
            """
            SELECT count(*) FROM (
              SELECT s.id
              FROM core.showtimes s
              JOIN core.auditoriums a ON a.id = s.auditorium_id
              JOIN core.seat_allocations sa ON sa.showtime_id = s.id AND sa.status = 'active'
              WHERE s.id::text LIKE 'e00%'
              GROUP BY s.id, a.total_seats
              HAVING count(sa.id) > a.total_seats
            ) t
            """,
        ),
        (
            "max_8_seats_per_booking",
            """
            SELECT count(*) FROM (
              SELECT booking_id
              FROM core.booking_seats
              WHERE booking_id::text LIKE 'e00%'
              GROUP BY booking_id
              HAVING count(*) > 8
            ) t
            """,
        ),
    ]

    results: list[IntegrityCheckResult] = []
    with conn.cursor() as cur:
        for name, sql in checks:
            cur.execute(sql)
            row = cur.fetchone()
            violations = int(row[0]) if row else 0
            results.append(IntegrityCheckResult(name=name, violations=violations))

    failed = [r for r in results if r.violations > 0]
    if failed:
        summary = ", ".join(f"{r.name}={r.violations}" for r in failed)
        raise RuntimeError(f"Integrity verification failed (rolling back): {summary}")

    return results

