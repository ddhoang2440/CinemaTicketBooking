from __future__ import annotations

import argparse
from datetime import date, datetime, timedelta
import os
import random
import sys
import time

from faker import Faker
import psycopg

from config import DEFAULT_DB_URL, PROFILES, SeederOptions, validate_environment_and_url
from db import clean_seeded_records, copy_rows, verify_target_database
from generators.bookings import generate_bookings
from generators.checkins import generate_checkins
from generators.customers import generate_users
from generators.movies import AuditoriumSpec, SeatSpec, generate_catalog
from generators.payments import generate_payments
from generators.showtimes import generate_showtimes
from validators.integrity import run_integrity_checks


def parse_args(argv: list[str]) -> SeederOptions:
    parser = argparse.ArgumentParser(
        description="CinemaHub Frequency-Based PostgreSQL 17 Python Seeder (psycopg 3)"
    )
    parser.add_argument(
        "--database-url",
        default=os.environ.get("DATABASE_URL", DEFAULT_DB_URL),
        help="PostgreSQL connection URL (defaults to $DATABASE_URL or local dev DB).",
    )
    parser.add_argument(
        "--profile",
        choices=sorted(PROFILES.keys()),
        default="medium",
        help="Dataset scale profile (default: medium).",
    )
    parser.add_argument("--seed", type=int, default=42, help="Deterministic PRNG seed (default: 42).")
    parser.add_argument(
        "--ref-date",
        default=date.today().isoformat(),
        help="Reference UTC date YYYY-MM-DD (default: today).",
    )
    parser.add_argument("--past-days", type=int, default=None, help="Override historical days count.")
    parser.add_argument("--future-days", type=int, default=None, help="Override future days count.")
    parser.add_argument(
        "--batch-size",
        type=int,
        default=2000,
        help="Batch size hint for bulk COPY streaming (default: 2000).",
    )
    parser.add_argument(
        "--execute",
        action="store_true",
        help="Actually write to PostgreSQL (defaults to dry-run without this flag).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview configuration and estimated counts without modifying PostgreSQL.",
    )
    parser.add_argument(
        "--clean",
        action="store_true",
        help="Remove only Python-seeded synthetic records (e00* / @pyseed.cinema.local).",
    )

    args = parser.parse_args(argv)
    profile = PROFILES[args.profile]
    ref_date = datetime.strptime(args.ref_date, "%Y-%m-%d").date()
    execute = bool(args.execute) and not bool(args.dry_run)

    return SeederOptions(
        database_url=args.database_url,
        profile=profile,
        seed=args.seed,
        ref_date=ref_date,
        past_days=args.past_days if args.past_days is not None else profile.past_days,
        future_days=args.future_days if args.future_days is not None else profile.future_days,
        batch_size=args.batch_size,
        execute=execute,
        clean=args.clean,
    )


def main(argv: list[str]) -> int:
    t0 = time.perf_counter()
    opts = parse_args(argv)
    db_name, host, port = validate_environment_and_url(opts.database_url)

    total_days = opts.past_days + 1 + opts.future_days
    avg_auds = sum(opts.profile.auditoriums_range) / 2
    est_showtimes = round(opts.profile.cinemas * avg_auds * total_days * 3.4)

    print("=== CinemaHub Python Frequency-Based Seeder (psycopg 3) ===")
    print(f"Target DB   : {db_name} @ {host}:{port}")
    print(f"Mode        : {'EXECUTE' if opts.execute else 'DRY-RUN (no writes)'}{' + CLEAN' if opts.clean else ''}")
    print(f"Profile     : {opts.profile.name.upper()} (seed={opts.seed}, ref_date={opts.ref_date.isoformat()})")
    print(f"Horizon     : -{opts.past_days}d .. +{opts.future_days}d ({total_days} days)")
    if not opts.clean:
        print(
            f"Est. Scale  : {opts.profile.movies} movies, {opts.profile.cinemas} cinemas, "
            f"~{est_showtimes} showtimes, {opts.profile.customers} customers, {opts.profile.staff} staff"
        )

    if not opts.execute:
        print("Dry-run complete. Pass --execute to write changes to PostgreSQL.")
        return 0

    with psycopg.connect(opts.database_url, autocommit=False) as conn:
        actual_db, actual_user = verify_target_database(conn)
        print(f"Connected   : db={actual_db}, user={actual_user}")

        if opts.clean:
            clean_seeded_records(conn)
            conn.commit()
            print(f"Cleaned synthetic Python-seeded records in {time.perf_counter() - t0:.2f}s.")
            return 0

        rng = random.Random(opts.seed)
        faker = Faker("vi_VN")
        faker.seed_instance(opts.seed)

        with conn.cursor() as cur:
            cur.execute("SELECT code, id::text FROM core.roles")
            role_map = {str(code): str(rid) for code, rid in cur.fetchall()}
            if "customer" not in role_map or "staff" not in role_map:
                raise RuntimeError("Missing baseline roles in core.roles. Run baseline db:seed:run first.")

            cur.execute("SELECT id::text, unit_price_vnd FROM core.concessions")
            concessions = [(str(cid), int(price)) for cid, price in cur.fetchall()]

        clean_seeded_records(conn)

        # Include baseline active auditoriums (e.g. Cinema Sài Gòn Center) so Manager reports are populated
        baseline_auditoriums: list[AuditoriumSpec] = []
        existing_occupied: dict[str, list[tuple[datetime, datetime]]] = {}
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id::text, cinema_id::text, supported_formats
                FROM core.auditoriums
                WHERE id::text NOT LIKE 'e00%' AND status = 'active'
                """
            )
            base_aud_rows = cur.fetchall()
            for aud_id, cin_id, sup_fmts in base_aud_rows:
                cur.execute(
                    """
                    SELECT id::text, seat_type, couple_pair_id::text
                    FROM core.seats
                    WHERE auditorium_id = %s AND is_active = true
                    """,
                    (aud_id,),
                )
                seat_specs: list[SeatSpec] = []
                couple_pairs: dict[str, list[SeatSpec]] = {}
                for s_id, s_type, pair_id in cur.fetchall():
                    spec = SeatSpec(id=str(s_id), seat_type=s_type, couple_pair_id=pair_id)
                    seat_specs.append(spec)
                    if pair_id:
                        couple_pairs.setdefault(str(pair_id), []).append(spec)
                if seat_specs:
                    baseline_auditoriums.append(
                        AuditoriumSpec(
                            id=str(aud_id),
                            cinema_id=str(cin_id),
                            supported_formats=tuple(sup_fmts or ["2D"]),
                            seats=tuple(seat_specs),
                            couple_pairs={k: tuple(v) for k, v in couple_pairs.items()},
                        )
                    )

            cur.execute(
                """
                SELECT auditorium_id::text, starts_at, ends_at
                FROM core.showtimes
                WHERE state IN ('draft', 'on_sale', 'sales_paused', 'started')
                """
            )
            for aud_id, s_at, e_at in cur.fetchall():
                existing_occupied.setdefault(str(aud_id), []).append(
                    (s_at, e_at + timedelta(minutes=16))
                )

        t_gen_start = time.perf_counter()
        catalog = generate_catalog(opts.profile, rng, faker, opts.ref_date)
        users = generate_users(opts.profile, catalog.cinema_ids, role_map, rng, faker)
        all_auditoriums = [*baseline_auditoriums, *catalog.auditoriums]
        showtimes = generate_showtimes(
            catalog.movies,
            all_auditoriums,
            opts.ref_date,
            opts.past_days,
            opts.future_days,
            rng,
            existing_occupied=existing_occupied,
        )
        bookings = generate_bookings(showtimes.showtimes, users.customer_ids, concessions, rng)
        payments = generate_payments(bookings.payment_blueprints)
        checkins = generate_checkins(bookings.checkin_candidates, users.staff_ids, rng)
        t_gen = time.perf_counter() - t_gen_start

        t_db_start = time.perf_counter()

        copy_rows(
            conn,
            "core.movies",
            (
                "id",
                "title",
                "synopsis",
                "duration_min",
                "age_rating",
                "poster_url",
                "backdrop_url",
                "genre",
                "director",
                "cast_list",
                "trailer_url",
                "formats",
                "is_hot",
                "release_date",
                "status",
            ),
            (m.row for m in catalog.movies),
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.cinemas",
            ("id", "name", "address", "city", "latitude", "longitude", "status"),
            catalog.cinema_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.auditoriums",
            ("id", "cinema_id", "name", "total_seats", "supported_formats", "status"),
            catalog.auditorium_rows,
            opts.batch_size,
        )
        copy_rows(conn, "core.seat_pairs", ("id", "auditorium_id"), catalog.seat_pair_rows, opts.batch_size)
        copy_rows(
            conn,
            "core.seats",
            ("id", "auditorium_id", "row_label", "seat_number", "seat_type", "couple_pair_id", "is_active"),
            catalog.seat_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.users",
            (
                "id",
                "email",
                "password_hash",
                "full_name",
                "phone",
                "status",
                "is_verified",
                "verified_at",
                "role_id",
                "cinema_id",
            ),
            users.user_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.user_roles",
            ("user_id", "role_id", "cinema_id"),
            users.user_role_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.showtimes",
            (
                "id",
                "movie_id",
                "cinema_id",
                "auditorium_id",
                "starts_at",
                "ends_at",
                "format",
                "subtitle_type",
                "state",
            ),
            showtimes.showtime_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.ticket_prices",
            ("id", "showtime_id", "seat_type", "amount_vnd"),
            showtimes.price_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.seat_hold_groups",
            (
                "id",
                "showtime_id",
                "owner_ref",
                "status",
                "idempotency_key",
                "expires_at",
                "created_at",
                "updated_at",
            ),
            bookings.hold_group_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.bookings",
            (
                "id",
                "booking_code",
                "user_id",
                "contact_name",
                "contact_email",
                "contact_phone",
                "hold_group_id",
                "payment_id",
                "idempotency_key",
                "status",
                "total_vnd",
                "expires_at",
                "confirmed_at",
                "cancelled_at",
                "created_at",
                "updated_at",
            ),
            bookings.booking_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.booking_seats",
            ("booking_id", "showtime_id", "seat_id", "unit_price_vnd", "created_at"),
            bookings.booking_seat_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.booking_concessions",
            ("booking_id", "concession_id", "quantity", "unit_price_vnd", "created_at"),
            bookings.booking_concession_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.seat_allocations",
            (
                "id",
                "showtime_id",
                "auditorium_id",
                "seat_id",
                "booking_id",
                "hold_group_id",
                "status",
                "confirmed_at",
                "cancelled_at",
                "created_at",
                "updated_at",
            ),
            bookings.allocation_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.tickets",
            (
                "id",
                "booking_id",
                "showtime_id",
                "seat_id",
                "qr_token_hash",
                "status",
                "issued_at",
                "created_at",
                "updated_at",
            ),
            bookings.ticket_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "core.ticket_checkins",
            ("id", "ticket_id", "staff_id", "showtime_id", "checked_in_at"),
            checkins,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "payment.payments",
            (
                "id",
                "booking_id",
                "provider",
                "provider_payment_id",
                "status",
                "amount_vnd",
                "idempotency_key",
                "processed_at",
                "created_at",
                "updated_at",
            ),
            payments.payment_rows,
            opts.batch_size,
        )
        copy_rows(
            conn,
            "payment.refunds",
            (
                "id",
                "payment_id",
                "booking_id",
                "amount_vnd",
                "reason",
                "status",
                "idempotency_key",
                "processed_at",
                "created_at",
                "updated_at",
            ),
            payments.refund_rows,
            opts.batch_size,
        )

        integrity_results = run_integrity_checks(conn)
        conn.commit()
        t_db = time.perf_counter() - t_db_start

        total_rows = (
            len(catalog.movies)
            + len(catalog.cinema_rows)
            + len(catalog.auditorium_rows)
            + len(catalog.seat_pair_rows)
            + len(catalog.seat_rows)
            + len(users.user_rows)
            + len(users.user_role_rows)
            + len(showtimes.showtime_rows)
            + len(showtimes.price_rows)
            + len(bookings.hold_group_rows)
            + len(bookings.booking_rows)
            + len(bookings.booking_seat_rows)
            + len(bookings.booking_concession_rows)
            + len(bookings.allocation_rows)
            + len(bookings.ticket_rows)
            + len(checkins)
            + len(payments.payment_rows)
            + len(payments.refund_rows)
        )

        print(f"Row Counts  : movies={len(catalog.movies)}, cinemas={len(catalog.cinema_rows)}, "
              f"auditoriums={len(catalog.auditorium_rows)}, seats={len(catalog.seat_rows)}, "
              f"users={len(users.user_rows)}")
        print(f"              showtimes={len(showtimes.showtime_rows)}, ticket_prices={len(showtimes.price_rows)}, "
              f"bookings={len(bookings.booking_rows)}, allocations={len(bookings.allocation_rows)}, "
              f"tickets={len(bookings.ticket_rows)}, checkins={len(checkins)}")
        print(f"              payments={len(payments.payment_rows)}, refunds={len(payments.refund_rows)} "
              f"(total={total_rows} rows)")
        print("Integrity   : " + ", ".join(f"{r.name}={r.violations}" for r in integrity_results))
        print(f"Performance : generate={t_gen:.2f}s, pg_copy+verify={t_db:.2f}s, total={time.perf_counter() - t0:.2f}s")

    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

