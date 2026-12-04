# SH-03 Implementation Report — Atomic Seat Holding, Expiry & Confirmation

**Story:** `SH-03` (Sprint 2) — Atomic Seat Holding, DB-Clock 300s TTL, Couple Seat Atomicity, DB-Backed Idempotency, Lock Hierarchy & Confirmation Boundary  
**Branch:** `feature/SH-02-SH-03` (base `818aed4`)  
**Service:** `@cinema/core-service` (`backend/core-service`)  
**Mount Point:** `backend/core-service/src/app.ts:39` -> `app.use('/api/v1/seat-holds', seatHoldsRouter)`

---

## 1. Endpoints & Fail-Closed Authentication (`seat-holds.routes.ts`)

| Method & Path | Authentication | Validation (`seat-holds.schemas.ts`) | Success | Key Error Codes |
|---|---|---|---|---|
| `POST /api/v1/seat-holds` | `requireActorOrGuest`: Bearer user JWT OR `X-Guest-Session` (`[!-~]{8,256}`) | `Idempotency-Key` (`8..128` chars, single header via `rawHeaders`/`headersDistinct`), `createSeatHoldBodySchema.strict()` (`showtimeId` UUID, `1..8` unique `seatIds`) | `201` (new) / `200` (idempotent replay) `{ data: SeatHoldDto, meta: { requestId } }` | `401`, `404`, `409` (`SHOWTIME_NOT_ON_SALE`, `SEAT_UNAVAILABLE`, `IDEMPOTENCY_CONFLICT`, `HOLD_ALREADY_RELEASED`), `410 HOLD_EXPIRED`, `422` (`VALIDATION_ERROR`, `SEAT_NOT_FOUND`, `SEAT_WRONG_AUDITORIUM`, `SEAT_INACTIVE`, `INCOMPLETE_COUPLE_PAIR`, `TICKET_PRICE_NOT_CONFIGURED`) |
| `GET /api/v1/seat-holds/:holdId` | `requireActorOrGuest` (owner check) | `holdIdParamSchema` (`422` on invalid UUID) | `200` `{ data: SeatHoldDto, meta: { requestId } }` | `401`, `403 FORBIDDEN`, `404 HOLD_NOT_FOUND`, `410 HOLD_EXPIRED`, `422` |
| `DELETE /api/v1/seat-holds/:holdId` | `requireActorOrGuest` (owner check) | `holdIdParamSchema` (`422`) | `204 No Content` (idempotent if already `released`) | `401`, `403 FORBIDDEN`, `404 HOLD_NOT_FOUND`, `409 HOLD_ALREADY_CONFIRMED`, `410 HOLD_EXPIRED`, `422` |
| `POST /api/v1/seat-holds/:holdId/confirm` | `requireServiceOrActorOrGuest`: service JWT (`aud='core-service'`, `scope='core:holds:confirm'`) OR owner user JWT OR `X-Guest-Session` | `holdIdParamSchema` (`422`), `confirmSeatHoldBodySchema.strict()` (`{ bookingId: uuid }`) | `200` `{ data: SeatHoldConfirmationDto, meta: { requestId } }` | `401`, `403 FORBIDDEN`, `404` (`BOOKING_NOT_FOUND`, `HOLD_NOT_FOUND`, `SHOWTIME_NOT_FOUND`), `409` (`HOLD_BOOKING_MISMATCH`, `BOOKING_INVALID_STATE`, `HOLD_EMPTY`, `HOLD_ALREADY_RELEASED`, `HOLD_ALREADY_CONFIRMED`, `SHOWTIME_NOT_CONFIRMABLE`, `SEAT_UNAVAILABLE`), `410 HOLD_EXPIRED`, `422` |

### Fail-Closed Security Guarantees

- **No silent guest fallback (`seat-holds.routes.ts:34-53`, `auth.ts:292-314`):** If an `Authorization` header is present on `POST /seat-holds/:holdId/confirm` or any `requireActorOrGuest` route, invalid/malformed/expired Bearer tokens or wrong-scope service tokens fail closed (`401`/`403`) even when a valid `X-Guest-Session` header is also sent.
- **Owner identity normalization (`auth.ts:233,250`):** Authenticated users map to `owner_ref = 'user:<userId>'`; guest sessions hash the raw `X-Guest-Session` header with SHA-256 (`owner_ref = 'guest:<sha256>'`), never storing raw guest tokens.
- **Duplicate `Idempotency-Key` rejection (`seat-holds.schemas.ts:66-118`):** `hasDuplicateIdempotencyKeyHeader` inspects `req.headers`, `req.headersDistinct`, and `req.rawHeaders` case-insensitively so folded or repeated `Idempotency-Key` headers (even short or mixed-case values) return `422 VALIDATION_ERROR`.

---

## 2. Atomic Transaction Algorithm & Lock Hierarchy

### 2.1 Strict Acyclic Lock Order (`seat-holds.service.ts`)

Every write transaction acquires row locks in a single global acyclic partial order to eliminate cyclic lock-order deadlocks:

```
core.bookings  ──►  core.showtimes  ──►  core.seat_hold_groups  ──►  core.seat_holds  ──►  core.seats
                                           (ORDER BY id ASC)           (ORDER BY id/seat_id ASC)   (ORDER BY id ASC)
```

| Operation | Exact Lock Sequence |
|---|---|
| `createSeatHold` (`seat-holds.service.ts:320-488`) | `showtimes` (`FOR UPDATE`) -> `seat_hold_groups` (idempotency check & expired sweep `ORDER BY id ASC FOR UPDATE`) -> `seat_holds` (expired sweep `ORDER BY id ASC FOR UPDATE`) -> `seats` (`ORDER BY id ASC FOR UPDATE`) |
| `releaseSeatHold` (`seat-holds.service.ts:555-590`) | `showtimes` (`FOR UPDATE`) -> `seat_hold_groups` (`FOR UPDATE`) -> `seat_holds` (`ORDER BY id ASC FOR UPDATE`) |
| `confirmSeatHoldForBookingInTx` (`seat-holds.service.ts:131-287`) | `bookings` (`FOR UPDATE`) -> `showtimes` (`FOR UPDATE`) -> `seat_hold_groups` (`FOR UPDATE`) -> `seat_holds` (`ORDER BY seat_id ASC FOR UPDATE`) |
| `cleanupExpiredSeatHolds` (`seat-holds.repository.ts:486-551`) | `seat_hold_groups` (`ORDER BY id ASC FOR UPDATE SKIP LOCKED`) -> `seat_holds` (`FOR UPDATE SKIP LOCKED`) |

- **Transient PG Retry (`withTransientPgRetry`, `seat-holds.service.ts:76-89`):** Retries up to `MAX_TRANSIENT_RETRIES = 2` on PostgreSQL `40001` (`serialization_failure`) or `40P01` (`deadlock_detected`) before delegating to `throwMappedPgError`.

### 2.2 Step-by-Step `createSeatHold` Execution

1. **Canonicalize & hash payload:** Lowercase `showtimeId` and sort lowercased `seatIds`; compute `payload_hash = SHA-256(JSON.stringify({ showtimeId, seatIds }))` (`computeSeatHoldPayloadHash`, `:68-74`).
2. **Pre-TX idempotency fast path (`:312-315`):** Check `(owner_ref, idempotency_key)` on `core.seat_hold_groups` before opening a write transaction.
3. **Showtime lock & sale check (`:322-332`):** `SELECT ... FOR UPDATE` on `core.showtimes`; requires `state === 'on_sale'` (else `409 SHOWTIME_NOT_ON_SALE`).
4. **In-TX idempotency re-check (`:335-342`):** Handles concurrent retries targeting the same showtime.
5. **In-TX expiry sweep (`expireShowtimeHoldsInTx`, `:345`):** Marks all expired `active` hold groups and child `seat_holds` (`expires_at <= transaction_timestamp()`) on this showtime as `expired` before checking conflicts.
6. **Deterministic seat locking (`:348-372`):** Locks `core.seats` in `ORDER BY id ASC`; verifies all exist (`422 SEAT_NOT_FOUND`), belong to `showtime.auditorium_id` (`422 SEAT_WRONG_AUDITORIUM`), and `is_active === true` (`422 SEAT_INACTIVE`).
7. **Couple-seat atomicity (`:374-423`, `D-15`):** For any seat with non-null `couple_pair_id`, queries `findCouplePairMembers(trx, showtime.auditorium_id, pairIds)`. Rejects partial pairs (`< 2` members or partner omitted) with `422 INCOMPLETE_COUPLE_PAIR`, and rejects inactive partners with `422 SEAT_INACTIVE`.
8. **Availability check (`:426-440`):** Rejects if any seat has an active `core.seat_allocations` row or active unexpired `core.seat_holds` row (`409 SEAT_UNAVAILABLE`). Database unique partial indexes `uq_seat_allocation_active` and `uq_seat_hold_active` provide an ironclad backstop (`SQLSTATE 23505` -> `409 SEAT_UNAVAILABLE`).
9. **Server-side pricing (`:443-463`):** Reads `core.ticket_prices` for `showtimeId`; fails with `422 TICKET_PRICE_NOT_CONFIGURED` if any seat type lacks a price; computes exact integer VND sum.
10. **DB-clock 300s TTL persist (`insertHoldGroupAndItems`, `seat-holds.repository.ts:310-394`, `D-05`):** Inserts `core.seat_hold_groups` and `core.seat_holds` with `expires_at = transaction_timestamp() + make_interval(secs => 300)` so `created_at` and `expires_at` share the exact PostgreSQL transaction clock (`expires_at - created_at = 300s`).
11. **Cross-showtime idempotency race catch (`:491-505`):** If two concurrent requests with the same `(owner_ref, idempotency_key)` hit different showtimes, `uq_hold_idempotency` raises `23505`, the TX rolls back, and the handler resolves the winner cleanly via `resolveIdempotentHoldResult`.

---

## 3. DB-Clock Expiry, Idempotency & Lifecycle Edge Cases

### 3.1 DB-Clock 300s Expiration (`D-05`, `CT-05`)

- Expiration is always evaluated inside PostgreSQL via `(expires_at <= transaction_timestamp()) AS is_db_expired` (`seat-holds.repository.ts:47,72,116`), avoiding Node.js vs PostgreSQL clock skew and sub-millisecond JS `Date` truncation.
- Both `GET /seat-holds/:holdId` and `DELETE /seat-holds/:holdId` return `410 HOLD_EXPIRED` when `status === 'expired'` or `(status === 'active' && is_db_expired)`.
- Background cleanup `cleanupExpiredSeatHolds` (`expireStaleHoldsSkipLocked`, `:486-551`) uses `FOR UPDATE SKIP LOCKED` so concurrent active checkout transactions are never blocked.

### 3.2 Idempotency Semantics (`20261128120000_add_seat_hold_idempotency_hash.ts`)

Migration `20261128120000` adds `payload_hash VARCHAR(64) NULL` to `core.seat_hold_groups`. `resolveIdempotentHoldResult` (`seat-holds.service.ts:91-124`) enforces:
- Different `payload_hash` (e.g., different `showtimeId` or different `seatIds` set; order-insensitive since `seatIds` are sorted) -> `409 IDEMPOTENCY_CONFLICT`.
- Same `payload_hash` on `released` hold -> `409 HOLD_ALREADY_RELEASED` (never recreates a released hold).
- Same `payload_hash` on `expired` or DB-expired hold -> `410 HOLD_EXPIRED`.
- Same `payload_hash` on `active` or `confirmed` unexpired hold -> `200 OK` returning the existing hold with **unchanged `expiresAt`** (no TTL extension).

### 3.3 Confirmation (`confirmSeatHoldForBookingInTx`) & Release (`releaseSeatHold`)

- **Confirmation (`seat-holds.service.ts:131-287`):**
  1. Locks `core.bookings` first, verifies `booking.hold_group_id === holdGroupId`, `booking.status IN ('pending_payment', 'confirmed')` (`409 BOOKING_INVALID_STATE`), and booking owner matches `holdGroup.owner_ref` (`409 HOLD_BOOKING_MISMATCH`).
  2. Resolves `showtimeId`, locks `core.showtimes` -> `core.seat_hold_groups` -> `core.seat_holds (ORDER BY seat_id ASC)`.
  3. Rejects `released` (`409 HOLD_ALREADY_RELEASED`), expired (`410 HOLD_EXPIRED`), or cancelled/completed showtimes (`409 SHOWTIME_NOT_CONFIRMABLE`).
  4. **Idempotent `CT-06` replay:** If `holdGroup.status === 'confirmed'`, checks that all held `seatIds` have active `core.seat_allocations` owned by the exact same `bookingId`; returns `200` idempotently if matched, or `409 HOLD_ALREADY_CONFIRMED` if allocated to another booking.
  5. Otherwise inserts `core.seat_allocations` (`status = 'active'`, `confirmed_at = transaction_timestamp()`) and transitions `seat_hold_groups` and `seat_holds` to `confirmed`. **Never** inserts `core.tickets` (deferred to BO-01/BO-02 after `core.booking_seats`).
- **Release (`seat-holds.service.ts:545-597`):**
  - Verifies owner (`403 FORBIDDEN`), returns `204` idempotently if already `released`, rejects `confirmed` (`409 HOLD_ALREADY_CONFIRMED`) and expired holds (`410 HOLD_EXPIRED`), and atomically updates `seat_hold_groups` (`status = 'released'`, `released_at = transaction_timestamp()`) and all child `seat_holds` (`status = 'released'`).
