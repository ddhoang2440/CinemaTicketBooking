# CinemaHub Python Frequency-Based Database Seeder

High-performance, deterministic PostgreSQL 17 seeder built with **Python 3.12+**, **psycopg 3 (`COPY ... FROM STDIN`)**, and **Faker**.

## Installation

```bash
pip install -r database/python_seeder/requirements.txt
```

## CLI Usage

By default, running `main.py` performs a **safe `--dry-run`**. Pass `--execute` to write to PostgreSQL.

```bash
# Dry-run preview (default)
python database/python_seeder/main.py --profile medium --seed 42
python database/python_seeder/main.py --profile medium --seed 42 --dry-run

# Execute profiles (local/test DB only)
python database/python_seeder/main.py --profile small --seed 42 --execute
python database/python_seeder/main.py --profile medium --seed 42 --execute
python database/python_seeder/main.py --profile large --seed 42 --execute

# Custom reference date / horizon
python database/python_seeder/main.py --profile medium --seed 42 --ref-date 2026-12-12 --past-days 5 --future-days 7 --execute

# Selective cleanup (removes only e00* / @pyseed.cinema.local rows)
python database/python_seeder/main.py --clean --execute
```

## Profiles

| Profile | Movies | Cinemas | Auditoriums/Cinema | Default Horizon | Customers | Staff |
|---|---:|---:|---:|---:|---:|---:|
| `small` | 10 | 2 | 3–4 | -3d .. +4d (8d) | 40 | 4 |
| `medium` | 24 | 5 | 4–6 | -5d .. +7d (13d) | 140 | 8 |
| `large` | 36 | 8 | 5–7 | -7d .. +14d (22d) | 280 | 12 |

## Safety & Integrity Guarantees

- Refuses to run when `NODE_ENV`, `ENVIRONMENT`, or `APP_ENV` equals `production`.
- Allows only local hosts (`localhost`, `127.0.0.1`, `::1`, `cinema-postgres`) and local/test databases (`cinema`, `cinema_test`, `cinema_dev`).
- Never truncates tables or overwrites baseline/real records; synthetic rows are tagged with deterministic `e00*` UUID prefixes.
- Executes 8 SQL integrity checks inside the transaction before `COMMIT`, rolling back automatically on any violation.

