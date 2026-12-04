# PostgreSQL 17 Verification & Concurrency Evidence (`CT-01..CT-06`, `CT-13`, `CT-19`)

**Branch:** `feature/SH-02-SH-03` (base `818aed4`)  
**Database Engine:** `postgres:17-alpine` (`PostgreSQL 17.12 on x86_64-pc-linux-musl, compiled by gcc (Alpine 15.2.0) 15.2.0, 64-bit`)  
**Verification Date:** 2026-11-29 (UTC)

---

## 1. Contract Test Traceability Matrix (`CT-01..CT-06`, `CT-13`, `CT-19`)

| Contract ID | Requirement (`docs/03-quality/CONTRACT-TEST-CASES.md`) | Implementation Mechanism | Verified Test File & Line | PG17 Result |
|---|---|---|---|---|
| **CT-01** | 20 concurrent `POST /api/v1/seat-holds` on the same seat (distinct keys) -> 1 `active` winner (`201`), 19 conflicts (`409`) | `lockShowtimeForUpdate` + `expireShowtimeHoldsInTx` + `lockSeatsForUpdate` + `hasActiveSeatHoldConflict` + `uq_seat_hold_active` (`23505` -> `409 SEAT_UNAVAILABLE`) | `tests/sh03-concurrency.integration.test.ts:228` (`CT-01 & SH-03 #17`) | **PASS** (796ms) |
| **CT-02** | 20 concurrent `POST /api/v1/seat-holds` on a couple pair -> 1 atomic pair winner, 0 half-pairs | `findCouplePairMembers` validates complete pair under showtime & deterministic `ORDER BY id ASC` seat locks | `tests/sh03-concurrency.integration.test.ts:260` (`CT-02`) | **PASS** (504ms) |
| **CT-03** | Request only 1 seat of a couple pair -> `422`, 0 holds created (`D-15`) | `seat-holds.service.ts:397-413` throws `422 INCOMPLETE_COUPLE_PAIR`; TX rolls back | `tests/sh03-holds.integration.test.ts:489` (`SH-03 #8 & CT-03`) | **PASS** |
| **CT-04** | 9 `seatIds`, 0 `seatIds`, or duplicate `seatIds` -> `422` (`D-06` max 8 physical seats) | `createSeatHoldBodySchema` (`min(1).max(env.MAX_BOOKING_SEATS)` = 8, case-insensitive duplicate check in `.superRefine`) | `tests/sh03-holds.integration.test.ts:410` (`SH-03 #3, #4, #5 & CT-04`) | **PASS** |
| **CT-05** | Hold after 300s (PG server clock) -> `410 HOLD_EXPIRED`; seat re-holdable (`D-05`) | `transaction_timestamp() + make_interval(secs => 300)` at creation; `(expires_at <= transaction_timestamp())` check on GET/confirm/DELETE/idempotency; `expireShowtimeHoldsInTx` before new hold | `tests/sh03-holds.integration.test.ts:515` (`SH-03 #9, #10, #11 & CT-05`) & `:1317` (sub-ms boundary) | **PASS** |
| **CT-06** | Repeated confirm / `payment-result` with same `bookingId` -> idempotent `200`, 1 `seat_allocation` per seat, 0 duplicate tickets | `confirmSeatHoldForBookingInTx` (`seat-holds.service.ts:215-247`) verifies `holdGroup.status === 'confirmed'` and active `core.seat_allocations` all belong to `booking.id.toLowerCase()`, returning `200` idempotently (`uq_seat_allocation_active` backstop) | `tests/sh03-holds.integration.test.ts:845,1192`; `tests/sh03-concurrency.integration.test.ts:451` (`CT-06`); `tests/sh02-sh03-createapp.e2e.integration.test.ts:525` | **PASS** (396ms concurrency) |
| **CT-13** | Same-auditorium showtime gap `14m59s` -> `409 SHOWTIME_OVERLAP` vs `15m00s` -> `201 Created` (`D-11`) | `showtime_no_room_overlap` GiST `[starts_at, ends_at + 15m)` exclusion constraint (`SQLSTATE 23P01` -> `409 SHOWTIME_OVERLAP`) | `tests/sh02-api.integration.test.ts:386` (`3, 4, 5 & CT-13`) | **PASS** |
| **CT-19** | `Asia/Ho_Chi_Minh` local date `2026-12-20 19:30` stored as `2026-12-20T12:30:00Z` & filtered by VN local date | `showtimes.repository.ts:108-116` `AT TIME ZONE 'Asia/Ho_Chi_Minh'` + `toUtcIso()` | `tests/sh02-api.integration.test.ts:477` (`CT-19 & List filtering`) | **PASS** |

Additional concurrency suites verified on PostgreSQL 17.12 (`tests/sh03-concurrency.integration.test.ts`):
- 20 concurrent identical idempotent retries -> 1 created (`201`), 19 replays (`200`) with identical `expiresAt`, plus cross-showtime same-key race resolved cleanly via `uq_hold_idempotency` (`23505` -> `409 IDEMPOTENCY_CONFLICT`).
- Concurrent overlapping seat sets (`[A1, A2]` vs `[A2, A3]`) -> 1 winner, 1 `409 SEAT_UNAVAILABLE`, zero deadlocks.
- 5 rounds of concurrent `DELETE /seat-holds/:holdId` vs `POST /seat-holds/:holdId/confirm` -> zero deadlocks, strict single outcome (`released` XOR `confirmed`).
- Concurrent `cleanupExpiredSeatHolds` (`FOR UPDATE SKIP LOCKED`) racing active holds -> zero lock blocking and clean expiry.

---

## 2. Static Quality Gates & OpenAPI Validation

| Check | Command | Exit Code | Observed Result |
|---|---|---|---|
| ESLint | `npm run lint` | `0` | 0 errors, 0 warnings across all workspaces |
| TypeScript Typecheck | `npm run typecheck` | `0` | 0 errors across `@cinema/{shared-types,shared-utils,api-contracts,core-service,payment-service,notification-service,frontend}` |
| Production Build | `npm run build` | `0` | All TypeScript workspaces compiled; Vite production bundle built (`3.70s`) |
| OpenAPI 3.1 Parse & `$ref` Validation | `node -e "..."` (`js-yaml`) on `openapi/cinema-api.yaml` | `0` | `openapi: "3.1.0"`, `version: "0.4.0"`, `pathCount: 39`, `opCount: 48`, `refs: 118`, `brokenRefs: 0`, `duplicateOperationIds: 0` |

---

## 3. PostgreSQL 17.12 24-Migration `up -> down -> up` Verification

Executed on a clean scratch database (`m4_mig_verify`) inside a disposable `postgres:17-alpine` container (`PostgreSQL 17.12`) initialized with `infrastructure/docker/postgres/init/01-init-schemas.sql` (`core`, `payment`, `notification` schemas + `uuid-ossp`, `btree_gist`):

| Step | Command | Result |
|---|---|---|
| Initial Apply (`up`) | `npx knex --knexfile knexfile.ts migrate:latest` | `Batch 1 run: 24 migrations`; `core.knex_migrations = 24`, domain tables in `core = 22` |
| Full Rollback (`down`) | `npx knex --knexfile knexfile.ts migrate:rollback --all` | `Batch 1 rolled back: 24 migrations`; `core.knex_migrations = 0`, domain tables in `core = 0` |
| Clean Re-Apply (`up`) | `npx knex --knexfile knexfile.ts migrate:latest` | `Batch 1 run: 24 migrations`; `core.knex_migrations = 24`, domain tables in `core = 22` |

---

## 4. Full Monorepo Regression Suite (`npm test` on `postgres:17-alpine`)

Executed at repository root with `SH01_TEST_DATABASE_URL` pointing to a disposable `postgres:17-alpine` (`PostgreSQL 17.12`) instance (and containers automatically removed in `finally`, leaving `0` leftover `cinema-pg17-test-*` containers):

| Workspace | Test Files | Tests Passed | Failed | Skipped |
|---|---|---|---|---|
| `@cinema/shared-utils` | 2 (`jwt.test.ts`, `utils.test.ts`) | 11 | 0 | 0 |
| `@cinema/core-service` | 10 (`catalog-migrations`, `id01-migrations`, `bo01-migrations`, `sh01-migrations`, `m0-foundation`, `sh02-api`, `sh03-holds`, `sh03-concurrency`, `sh02-sh03-createapp.e2e`, `health`) | 129 | 0 | 0 |
| `@cinema/payment-service` | 2 (`payment-migrations`, `health`) | 20 | 0 | 0 |
| `@cinema/notification-service` | 5 (`template.service`, `delivery.service`, `delivery.api`, `notification.integration`, `health`) | 26 | 0 | 0 |
| `@cinema/frontend` | 1 (`App.test.tsx`) | 3 | 0 | 0 |
| **Total** | **20 passed (20)** | **189 passed (189)** | **0** | **0** |
