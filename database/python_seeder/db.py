from __future__ import annotations

from collections.abc import Iterable, Sequence
from typing import Any
import psycopg


def verify_target_database(conn: psycopg.Connection[Any]) -> tuple[str, str]:
    with conn.cursor() as cur:
        cur.execute("SELECT current_database(), current_user")
        row = cur.fetchone()
        if not row:
            raise RuntimeError("Unable to inspect target PostgreSQL database.")
        db_name, db_user = str(row[0]), str(row[1])
        if db_name.lower() not in {"cinema", "cinema_test", "cinema_dev"}:
            raise RuntimeError(f"Unsafe target database: {db_name}")
        return db_name, db_user


def clean_seeded_records(conn: psycopg.Connection[Any]) -> None:
    """Selectively delete synthetic e00* / @pyseed.cinema.local rows and their E2E descendants."""
    statements = [
        """
        DELETE FROM payment.refunds
        WHERE id::text LIKE 'e00%'
           OR booking_id IN (
             SELECT b.id FROM core.bookings b
             JOIN core.seat_hold_groups hg ON hg.id = b.hold_group_id
             WHERE hg.showtime_id::text LIKE 'e00%' OR b.user_id::text LIKE 'e00%'
           )
        """,
        """
        DELETE FROM payment.payment_events
        WHERE payment_id IN (
          SELECT p.id FROM payment.payments p
          WHERE p.id::text LIKE 'e00%'
             OR p.booking_id IN (
               SELECT b.id FROM core.bookings b
               JOIN core.seat_hold_groups hg ON hg.id = b.hold_group_id
               WHERE hg.showtime_id::text LIKE 'e00%' OR b.user_id::text LIKE 'e00%'
             )
        )
        """,
        """
        DELETE FROM payment.payments
        WHERE id::text LIKE 'e00%'
           OR booking_id IN (
             SELECT b.id FROM core.bookings b
             JOIN core.seat_hold_groups hg ON hg.id = b.hold_group_id
             WHERE hg.showtime_id::text LIKE 'e00%' OR b.user_id::text LIKE 'e00%'
           )
        """,
        """
        DELETE FROM core.ticket_checkins
        WHERE id::text LIKE 'e00%'
           OR showtime_id::text LIKE 'e00%'
           OR staff_id::text LIKE 'e00%'
        """,
        """
        DELETE FROM core.tickets
        WHERE id::text LIKE 'e00%' OR showtime_id::text LIKE 'e00%'
        """,
        """
        DELETE FROM core.seat_allocations
        WHERE id::text LIKE 'e00%' OR showtime_id::text LIKE 'e00%'
        """,
        """
        DELETE FROM core.booking_concessions
        WHERE booking_id IN (
          SELECT b.id FROM core.bookings b
          JOIN core.seat_hold_groups hg ON hg.id = b.hold_group_id
          WHERE b.id::text LIKE 'e00%' OR hg.showtime_id::text LIKE 'e00%' OR b.user_id::text LIKE 'e00%'
        )
        """,
        """
        DELETE FROM core.booking_seats
        WHERE showtime_id::text LIKE 'e00%'
           OR booking_id IN (
             SELECT id FROM core.bookings WHERE id::text LIKE 'e00%' OR user_id::text LIKE 'e00%'
           )
        """,
        """
        DELETE FROM core.bookings
        WHERE id::text LIKE 'e00%'
           OR user_id::text LIKE 'e00%'
           OR hold_group_id IN (SELECT id FROM core.seat_hold_groups WHERE showtime_id::text LIKE 'e00%')
        """,
        """
        DELETE FROM core.seat_holds
        WHERE showtime_id::text LIKE 'e00%' OR hold_group_id::text LIKE 'e00%'
        """,
        "DELETE FROM core.seat_hold_groups WHERE id::text LIKE 'e00%' OR showtime_id::text LIKE 'e00%'",
        "DELETE FROM core.ticket_prices WHERE id::text LIKE 'e00%' OR showtime_id::text LIKE 'e00%'",
        "DELETE FROM core.showtimes WHERE id::text LIKE 'e00%'",
        "DELETE FROM core.seats WHERE id::text LIKE 'e00%'",
        "DELETE FROM core.seat_pairs WHERE id::text LIKE 'e00%'",
        "DELETE FROM core.auditoriums WHERE id::text LIKE 'e00%'",
        "DELETE FROM core.user_roles WHERE user_id::text LIKE 'e00%'",
        "DELETE FROM core.users WHERE id::text LIKE 'e00%' OR email LIKE '%@pyseed.cinema.local'",
        "DELETE FROM core.cinemas WHERE id::text LIKE 'e00%'",
        "DELETE FROM core.movies WHERE id::text LIKE 'e00%'",
    ]
    with conn.cursor() as cur:
        for sql in statements:
            cur.execute(sql)


def copy_rows(
    conn: psycopg.Connection[Any],
    qualified_table: str,
    columns: Sequence[str],
    rows: Iterable[tuple[Any, ...]],
    batch_size: int = 2000,
) -> int:
    """Stream rows into PostgreSQL via psycopg 3 COPY FROM STDIN."""
    col_list = ", ".join(columns)
    sql = f"COPY {qualified_table} ({col_list}) FROM STDIN"
    count = 0
    with conn.cursor() as cur:
        with cur.copy(sql) as copy:
            for row in rows:
                copy.write_row(row)
                count += 1
                if batch_size > 0 and count % batch_size == 0:
                    pass
    return count
