# Integration & Compatibility Matrix — CA-01, ID-01, SH-01, BO-01, OpenAPI & `createApp()`

**Scope:** Sprint 2 (`SH-02` & `SH-03`) cross-module schema, service boundary, and HTTP contract compatibility across `core-service` (`core` schema) and `openapi/cinema-api.yaml`.

---

## 1. Upstream Compatibility (`ID-01` & `CA-01`)

| Upstream Migration / Module | Provided Contract | Consumed by SH-02 / SH-03 | Verification |
|---|---|---|---|
| `ID-01` (`20261119153810`–`153952`) | `core.users.id` UUID PK, `core.roles` (`customer`, `staff`, `manager`, `admin`), `core.user_roles(user_id, role_id, cinema_id)` | `auth.ts:169-234` loads `primaryRoleCode`/`primaryCinemaId` + `core.user_roles` assignments to enforce cinema-scoped RBAC; `owner_ref = 'user:<uuid>'` | Verified in `sh02-api.integration.test.ts` (multi-role `staff@Q1 + manager@Q7` test) & `sh02-sh03-createapp.e2e.integration.test.ts` |
| `CA-01` (`20261122160200_create_auditoriums_table.ts`) | `uq_auditoriums_id_cinema UNIQUE (id, cinema_id)` (`:51-53`), `supported_formats` | Satisfies composite FK `fk_showtimes_auditorium_cinema (auditorium_id, cinema_id) -> core.auditoriums(id, cinema_id)`; format validation on `POST/PATCH /showtimes` | 24-migration `up -> down -> up` on PG17 + `sh02-api` format mismatch tests |
| `CA-01` (`20261122160400_create_seats_table.ts`) | `uq_seats_id_auditorium UNIQUE (id, auditorium_id)` (`:63-65`), composite `fk_seats_couple_pair (couple_pair_id, auditorium_id) -> core.seat_pairs(id, auditorium_id)`, trigger `trg_seats_couple_pair_max_two` (`<= 2` seats per `couple_pair_id`) | Satisfies `fk_seat_holds_seat_auditorium` & `fk_seat_allocations_seat_auditorium`; guarantees `findCouplePairMembers` sees consistent <=2-seat pairs (`D-15`) | `CT-02`, `CT-03` in `sh03-holds` & `sh03-concurrency` |
| `CA-01` Seed (`db/seeds/01_catalog.ts`) | Non-destructive `ON CONFLICT ... MERGE` upserts with deterministic UUIDs (`MOVIE_IDS`, `CINEMA_IDS`, `AUDITORIUM_IDS`, `SEAT_PAIR_IDS`) | Safe re-seeding without `23503` FK violations against downstream `showtimes` / `bookings` | Re-runnable in `m0-foundation` & integration test fixtures |

---

## 2. SH-01 Schema Compatibility & Sprint 2 Migration (`20261128120000`)

All five `SH-01` tables (`20261122161000`–`20261122161400`) are used directly without modifying `SH-01` migration files, augmented strictly by one additive migration:

1. **`core.showtimes` (`20261122161000`):**
   - PG17 `IMMUTABLE`-safe `showtime_no_room_overlap` GiST exclusion (`15` min buffer, scoped to `draft`, `on_sale`, `sales_paused`, `started`).
   - `chk_showtimes_state` matches `SHOWTIME_STATES` (`draft`, `on_sale`, `sales_paused`, `started`, `completed`, `cancelled`).
2. **`core.ticket_prices` (`20261122161100`):**
   - `amount_vnd BIGINT CHECK (amount_vnd >= 0)` (`D-18`), `uq_ticket_prices_showtime_seat_type (showtime_id, seat_type)`.
   - Couple pricing (`seat_type = 'couple'`) is per physical `seat_id` (consistent with `SeatState.priceVnd`, `SeatQuote.items[].unitPriceVnd`, and `core.booking_seats.unit_price_vnd`).
3. **`core.seat_hold_groups` (`20261122161200` + `20261128120000`):**
   - `20261128120000_add_seat_hold_idempotency_hash.ts` adds `payload_hash VARCHAR(64) NULL` with `DROP COLUMN IF EXISTS payload_hash` in `down()`.
   - Preserves `uq_hold_idempotency (owner_ref, idempotency_key) WHERE idempotency_key IS NOT NULL` and `chk_seat_hold_groups_status_released_at`.
4. **`core.seat_holds` (`20261122161300`) & `core.seat_allocations` (`20261122161400`):**
   - Partial unique indexes `uq_seat_hold_active (showtime_id, seat_id) WHERE status = 'active'` and `uq_seat_allocation_active (showtime_id, seat_id) WHERE status = 'active'` enforce zero double-booking at the storage layer even under maximum concurrency.

---

## 3. Downstream BO-01 Contract (`tickets -> booking_seats` Boundary)

The booking and ticketing schema (`BO-01`, `20261122170000`–`170500` + `20261123100000_harden_booking_integrity.ts`) defines the exact boundary between `SH-03` and `BO-01`/`BO-02`:

```
SH-03 (Seat Hold & Confirmation)                 BO-01 / BO-02 (Booking & Ticketing)
────────────────────────────────                 ───────────────────────────────────
core.seat_hold_groups (active -> confirmed) ◄─── core.bookings (hold_group_id FK, user_id XOR guest_token_hash)
core.seat_holds       (active -> confirmed)         │
core.seat_allocations (status = 'active')   ───────►│ (fk_seat_allocations_booking -> core.bookings.id)
                                                    ▼
                                                 core.booking_seats (uq_booking_seats_booking_showtime_seat)
                                                    │
                                                    ▼ (fk_tickets_booking_seat COMPOSITE FK ON DELETE RESTRICT)
                                                 core.tickets (qr_token_hash, status)
```

### Why `confirmSeatHoldForBookingInTx` Stops at `core.seat_allocations`

1. **`20261123100000_harden_booking_integrity.ts:16-25`** establishes a composite foreign key `fk_tickets_booking_seat` on `core.tickets(booking_id, showtime_id, seat_id) REFERENCES core.booking_seats(booking_id, showtime_id, seat_id) ON DELETE RESTRICT`, backed by triggers `trg_booking_seats_consistency` (`20261122170200:50-97`) and `trg_tickets_consistency` (`20261122170400:61-108`).
2. A row in `core.tickets` **cannot legally exist** until `core.booking_seats` has been populated for that `(booking_id, showtime_id, seat_id)` tuple during `BO-01` booking creation (`POST /api/v1/bookings`), and tickets are issued only after payment succeeds (`BO-02`).
3. Accordingly, `confirmSeatHoldForBookingInTx` (`seat-holds.service.ts:131-287`):
   - Locks `bookings -> showtimes -> seat_hold_groups -> seat_holds (ORDER BY seat_id ASC)` in strict acyclic order.
   - Verifies `booking.hold_group_id`, `booking.status IN ('pending_payment', 'confirmed')`, and owner match (`deriveBookingOwnerRef`).
   - Transitions `seat_hold_groups` and `seat_holds` to `confirmed` and inserts `core.seat_allocations` (`status = 'active'`).
   - **Never** inserts rows into `core.tickets`, leaving `core.booking_seats` and `core.tickets` strictly to BO-01/BO-02.
4. **Module exports for BO-01 reuse:**
   - `confirmSeatHoldForBookingInTx(trx, input)` (`src/modules/seat-holds/index.ts`)
   - `calculateSeatQuote(showtimeId, seatIds, trx?)` (`src/modules/pricing/index.ts`)
   - Internal service-to-service endpoint `POST /api/v1/seat-holds/:holdId/confirm` accepts internal service JWT (`aud = 'core-service'`, `scope = 'core:holds:confirm'`, per `D-13`).

---

## 4. Express App Wiring (`createApp()`) & OpenAPI Alignment

### 4.1 `backend/core-service/src/app.ts` Middleware & Router Stack

1. `app.disable('x-powered-by')` + `helmet()` security headers
2. `cors({ origin: env.WEB_ORIGIN, credentials: true })`
3. `requestIdMiddleware` (`x-request-id` header & `req.requestId` echoed in `meta.requestId` even on body-parser errors)
4. `express.json({ limit: '100kb' })`
5. `/health` & `/api/v1/health` (`healthRouter`)
6. `/api/v1/showtimes` -> `showtimesRouter`, `pricingRouter`, `seatsRouter`
7. `/api/v1/seat-holds` -> `seatHoldsRouter`
8. `notFoundHandler` (`404 RESOURCE_NOT_FOUND`) & `errorHandler` (standardized `{ error: { code, message, details? }, meta: { requestId } }` envelope, including `413 PAYLOAD_TOO_LARGE` and `400 INVALID_JSON` for body-parser errors)

### 4.2 OpenAPI 3.1 Reconciliation (`openapi/cinema-api.yaml` v`0.4.0`)

`openapi/cinema-api.yaml` (and `packages/api-contracts/src/index.ts` `OPENAPI_CONTRACT_VERSION = '0.4.0'`) was reconciled with the runtime routes, validators, and DTOs:
- Fixed unquoted `: ` plain scalars on line 5 (`REVISED: 3`) and line 2292 (`schemas: core`) so `js-yaml` parses cleanly (`39` paths, `48` operations, `0` duplicate `operationId`s).
- `Showtime` schema: added required `cinemaId` (`uuid`).
- `GET /showtimes`: added `auditoriumId`, `state`, `page`, `pageSize` query parameters, `meta: PaginationMeta` in `200`, and `422 ValidationError`.
- `POST /showtimes`: added optional `cinemaId`, `endsAt`, `state` (`draft`, `on_sale`) and `401`/`403`/`404`/`409`/`422` responses.
- `GET /showtimes/{showtimeId}`, `/prices`, `/seats`: added `422 ValidationError` (and `404 NotFound` on `GET /showtimes/{showtimeId}`).
- `PATCH /showtimes/{showtimeId}/state`: added `409` (`SHOWTIME_HAS_ACTIVE_RESERVATIONS`).
- `POST /seat-holds`: documented `HOLD_ALREADY_RELEASED` in `409`.
- `GET /seat-holds/{holdId}` & `DELETE /seat-holds/{holdId}`: added `410` (`HOLD_EXPIRED` `ErrorResponse`) and `422 ValidationError`.
- `SeatHold` schema: added `status` to `required`.
- `POST /seat-holds/{holdId}/confirm`: documented all `409` error codes (`HOLD_BOOKING_MISMATCH`, `BOOKING_INVALID_STATE`, `HOLD_EMPTY`, `HOLD_ALREADY_RELEASED`, `HOLD_ALREADY_CONFIRMED`, `SHOWTIME_NOT_CONFIRMABLE`, `SEAT_UNAVAILABLE`) and `core:holds:confirm` service JWT support under `bearerAuth`.
