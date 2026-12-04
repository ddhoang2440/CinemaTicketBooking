# SH-02 Implementation Report — Showtime Management, Pricing, Quotes & Seat Availability

**Story:** `SH-02` (Sprint 2) — Showtime API, Lifecycle State Machine, Integer VND Pricing, Server-Side Quotes, Real-Time Seat Availability & Cinema-Scoped RBAC  
**Branch:** `feature/SH-02-SH-03` (base `818aed4`)  
**Service:** `@cinema/core-service` (`backend/core-service`)  
**Mount Point:** `backend/core-service/src/app.ts:38` -> `app.use('/api/v1/showtimes', showtimesRouter, pricingRouter, seatsRouter)`

---

## 1. Architecture & Module Layout

| Module | Files | Responsibility |
|---|---|---|
| `showtimes` | `src/modules/showtimes/{index.ts,showtimes.routes.ts,showtimes.validators.ts,showtimes.controller.ts,showtimes.service.ts,showtimes.repository.ts,showtimes.types.ts}` | Showtime CRUD, `Asia/Ho_Chi_Minh` local date filtering, 15-minute GiST turnaround buffer (`D-11`), lifecycle transitions, active reservation guard |
| `pricing` | `src/modules/pricing/{index.ts,pricing.routes.ts,pricing.validators.ts,pricing.controller.ts,pricing.service.ts,pricing.repository.ts,pricing.types.ts}` | Integer VND (`D-18`) ticket price management (`GET/PUT /prices`), authoritative server-side quote (`POST /quote`, exported `calculateSeatQuote`) |
| `seats` | `src/modules/seats/{index.ts,seats.routes.ts,seats.controller.ts,seats.service.ts,seats.repository.ts,seats.types.ts}` | Real-time showtime seat availability & price map (`GET /seats`) using PostgreSQL `transaction_timestamp()` |

---

## 2. Showtime CRUD & Scheduling Rules (`showtimes`)

### 2.1 Endpoints & Request Validation

| Method & Path | Auth & RBAC | Validator (`showtimes.validators.ts`) | Response |
|---|---|---|---|
| `GET /api/v1/showtimes` | Public | `listShowtimesQuerySchema`: `movieId?`, `cinemaId?`, `auditoriumId?`, `date?` (`YYYY-MM-DD`, validated calendar date), `format?` (`2D`/`3D`/`IMAX`), `state?`, `page` (default `1`), `pageSize` (`1..100`, default `20`) | `200` `{ data: ShowtimeDto[], meta: PaginationMeta }` ordered by `starts_at ASC, id ASC` |
| `POST /api/v1/showtimes` | `requireAuth`, `requireRoles('staff','manager','admin')` + cinema scope | `createShowtimeBodySchema.strict()`: `movieId`, `auditoriumId`, `startsAt` (ISO+offset), `format`, optional `cinemaId`, `endsAt`, `state` (`draft` or `on_sale`, default `draft`) | `201` `{ data: ShowtimeDto, meta: { requestId } }` |
| `GET /api/v1/showtimes/:showtimeId` | Public | `uuidParam('showtimeId')` (`422` on invalid UUID) | `200` `{ data: ShowtimeDto, meta: { requestId } }` |
| `PATCH /api/v1/showtimes/:showtimeId` | `requireAuth`, `requireRoles('staff','manager','admin')` + cinema scope | `updateShowtimeBodySchema.strict()` (`>=1` of `startsAt`, `endsAt`, `format`, `state`) | `200` `{ data: ShowtimeDto, meta: { requestId } }` |
| `PATCH /api/v1/showtimes/:showtimeId/state` | `requireAuth`, `requireRoles('staff','manager','admin')` + cinema scope | `updateShowtimeStateBodySchema.strict()`: `{ state: ShowtimeStateEnum }` | `200` `{ data: ShowtimeDto, meta: { requestId } }` |
| `POST /api/v1/showtimes/:showtimeId/cancel` | `requireAuth`, `requireRoles('staff','manager','admin')` + cinema scope | `cancelShowtimeBodySchema`: optional `{ reason?: string (1..500) }` | `200` `{ data: ShowtimeDto, meta: { requestId } }` |

### 2.2 `Asia/Ho_Chi_Minh` Local Date Filter (`CT-19`)

In `ShowtimesRepository.listShowtimes` (`showtimes.repository.ts:108-116`), `starts_at` is stored in UTC (`TIMESTAMPTZ`) while `date` queries filter against Vietnam local calendar day boundaries:

```sql
starts_at >= (?::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
AND starts_at < ((?::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
```

A showtime starting at `2026-12-20 19:30+07:00` is normalized to UTC `2026-12-20T12:30:00.000Z` via `toUtcIso()` (`showtimes.service.ts:16-18`) and matched by `?date=2026-12-20` (likewise `2026-12-20T17:30:00Z` = `2026-12-21 00:30+07:00` matches `?date=2026-12-21`).

### 2.3 15-Minute Auditorium Turnaround Buffer (`D-11`, `CT-13`)

- When `endsAt` is omitted on `POST /showtimes`, `ShowtimesService.createShowtime` (`showtimes.service.ts:112-131`) computes `endsAt = startsAt + movie.duration_min * 60_000`. If supplied, `endsAt` must satisfy `endsAt >= startsAt + duration_min` (`422 INVALID_TIME_RANGE`).
- Overlapping schedules in the same auditorium are enforced atomically in PostgreSQL by the GiST exclusion constraint `showtime_no_room_overlap` (`20261122161000_create_showtimes_table.ts`):
  - Range: `tstzrange(starts_at, timezone(interval '0', (ends_at AT TIME ZONE 'UTC') + interval '15 minutes'), '[)')`
  - Partial scope: `WHERE (state IN ('draft', 'on_sale', 'sales_paused', 'started'))`
- `SQLSTATE 23P01` (`showtime_no_room_overlap`) is mapped by `mapPgError` (`src/common/errors/pgErrors.ts:84-91`) to HTTP `409 SHOWTIME_OVERLAP`. Cancelled and completed showtimes automatically release their auditorium slot for rescheduling.

### 2.4 Domain Preconditions on `POST /showtimes`

`ShowtimesService.createShowtime` (`showtimes.service.ts:62-148`) validates within a database transaction:
1. Auditorium exists (`404 AUDITORIUM_NOT_FOUND`) and `status === 'active'` (`422 AUDITORIUM_INACTIVE`).
2. Optional `cinemaId` matches `auditorium.cinema_id` (`422 AUDITORIUM_CINEMA_MISMATCH`).
3. Cinema exists (`404 CINEMA_NOT_FOUND`) and `status === 'active'` (`422 CINEMA_INACTIVE`).
4. Actor has cinema-scoped `staff`, `manager`, or `admin` authority via `assertCinemaScope(auth, auditorium.cinema_id, SHOWTIME_WRITE_ROLES)` (`403 FORBIDDEN`).
5. Movie exists (`404 MOVIE_NOT_FOUND`) and `status !== 'inactive' && status !== 'hidden'` (`422 MOVIE_UNAVAILABLE`).
6. `auditorium.supported_formats` includes `input.format` (`422 UNSUPPORTED_FORMAT`).

---

## 3. Lifecycle State Machine & Active Reservation Guard

### 3.1 Transition Matrix (`showtimes.types.ts:18-25`)

```
draft ──────► on_sale ◄────► sales_paused
  │              │                │
  │              ▼                ▼
  └──────────► cancelled ◄────────┘
                 ▲
  on_sale / sales_paused ──► started ──► completed
```

| Current State | Allowed Next States | Terminal? |
|---|---|---|
| `draft` | `on_sale`, `cancelled` | No |
| `on_sale` | `sales_paused`, `started`, `cancelled` | No |
| `sales_paused` | `on_sale`, `started`, `cancelled` | No |
| `started` | `completed` | No |
| `completed` | *(none)* | Yes |
| `cancelled` | *(none)* | Yes |

Disallowed transitions throw `422 INVALID_STATE_TRANSITION` (`showtimes.service.ts:179-188`). Schedule (`startsAt`, `endsAt`) or `format` edits on `started`, `completed`, or `cancelled` showtimes throw `422 INVALID_SHOWTIME_EDIT` (`:166-177`).

### 3.2 Active Reservation Guard (`SHOWTIME_HAS_ACTIVE_RESERVATIONS`)

Under `SELECT ... FOR UPDATE` on the `core.showtimes` row (`showtimes.service.ts:156`), any schedule/format edit or unsafe transition (`cancelled`, `draft`) invokes `ShowtimesRepository.hasActiveReservations` (`showtimes.repository.ts:185-218`), which checks:
- Unexpired active holds in `core.seat_holds` (`status = 'active' AND expires_at > transaction_timestamp()`)
- Active sold allocations in `core.seat_allocations` (`status = 'active'`)
- Live bookings in `core.bookings` joined to `core.seat_hold_groups` (`status IN ('pending_payment', 'confirmed', 'cancellation_pending')`)

If any exist, `updateShowtime` / `transitionShowtimeState` / `cancelShowtime` throws `409 SHOWTIME_HAS_ACTIVE_RESERVATIONS`.

---

## 4. Pricing (`D-18`), Authoritative Quotes & Seat Availability

### 4.1 Ticket Pricing (`pricing`)

- `GET /api/v1/showtimes/:showtimeId/prices`: Public; returns `TicketPriceDto[]` ordered by `seat_type ASC` (`404 SHOWTIME_NOT_FOUND` if missing).
- `PUT /api/v1/showtimes/:showtimeId/prices`: Restricted to `manager` or `admin` (`PRICING_WRITE_ROLES`, `pricing.routes.ts:22`, `pricing.service.ts:56`). Upserts 1..3 unique `seatType` entries (`standard`, `vip`, `couple`) using `ON CONFLICT (showtime_id, seat_type) DO UPDATE`.
- All amounts are non-negative safe integer VND (`BIGINT`, `nonNegativeIntSchema`, `toSafeVndInt` in `pricing.repository.ts:28-37`, per `D-18`).

### 4.2 Authoritative Server-Side Quote (`POST /quote` & `calculateSeatQuote`)

`PricingService.calculateSeatQuote(showtimeId, seatIds, trx?)` (`pricing.service.ts:64-151`) is exposed both via `POST /api/v1/showtimes/:showtimeId/quote` and as a module export for downstream `BO-01` booking creation:
- Validates `showtimeId` UUID, `1..8` unique `seatIds` (`422 VALIDATION_ERROR`).
- Verifies showtime existence (`404 SHOWTIME_NOT_FOUND`), each seat's existence (`404 SEAT_NOT_FOUND`), auditorium ownership (`422 SEAT_AUDITORIUM_MISMATCH`), active seat status (`422 SEAT_INACTIVE`), and configured price for the seat's `seat_type` (`422 PRICE_NOT_CONFIGURED`).
- Computes `totalVnd` and per-seat `unitPriceVnd` strictly from `core.ticket_prices` (`currency: 'VND'`). Couple seats are priced per physical `seat_id` (two linked seats = `2 × amountVnd`).

### 4.3 Real-Time Seat Availability (`GET /api/v1/showtimes/:showtimeId/seats`)

`SeatsRepository.findShowtimeSeats` (`seats.repository.ts:39-77`) joins `core.seats` with `core.ticket_prices`, active `core.seat_allocations`, and active unexpired `core.seat_holds` (`sh.expires_at > transaction_timestamp()`).

Status precedence in `deriveSeatStatus` (`seats.service.ts:7-18`):
1. `sold` — active `core.seat_allocations` row exists
2. `held` — active `core.seat_holds` row exists with `expires_at > transaction_timestamp()`
3. `unavailable` — `seats.is_active === false`
4. `available` — otherwise

Unpriced seat types return `priceVnd: 0` in the seat map (while `/quote` and `/seat-holds` reject unconfigured prices).

---

## 5. Cinema-Scoped RBAC (`src/common/middleware/auth.ts`)

| Endpoint Group | `customer` | `staff` (same cinema) | `staff` (other cinema) | `manager` (same cinema) | `manager` (other cinema) | `admin` |
|---|---|---|---|---|---|---|
| `GET /showtimes`, `GET /showtimes/:id`, `GET /prices`, `POST /quote`, `GET /seats` | Allow | Allow | Allow | Allow | Allow | Allow |
| `POST /showtimes`, `PATCH /showtimes/:id`, `PATCH /state`, `POST /cancel` | `403` | Allow | `403` | Allow | `403` | Allow |
| `PUT /showtimes/:id/prices` | `403` | `403` | `403` | Allow | `403` | Allow |

Multi-role users are evaluated per `(role, cinemaId)` pair from `core.users` and `core.user_roles` (`auth.ts:199-234`, `assertCinemaScope` `:427-454`). For example, a user holding `staff` at Cinema Q1 and `manager` at Cinema Q7 is **rejected (`403`)** when calling `PUT /showtimes/:id/prices` for a Cinema Q1 showtime because their `manager` assignment does not cover Cinema Q1 (`sh02-api.integration.test.ts`).
