# Implementation Backlog — 5 Thành viên × 32 giờ (160h trên Kiến trúc 3 Dịch vụ)

**Với mỗi task:** có PR, test, OpenAPI diff và reviewer từ module phụ thuộc.

| TV | ID | Service / Module | Task | Giờ | Dependency / Acceptance |
|---|---|---|---|---:|---|
| TV1 | ID-01 | `core-service` (`auth`, `users`, `roles`) | Auth DB migrations trong schema `core` + seed roles | 5 | Repeatable migrations |
| TV1 | ID-02 | `core-service` (`auth`) | Register/verify/login/refresh/logout + gọi `notification-service` gửi mail verify | 9 | Cookie rotation, hashed tokens |
| TV1 | ID-03 | Shared / `core-service` | Customer JWT + RBAC + signed service JWT (D-13) + Redis rate limit (D-14) | 8 | Auth errors, audience/scope |
| TV1 | ID-04 | `frontend` (`features/auth`) | Auth & profile UI | 6 | React flow tested |
| TV1 | ID-05 | All 3 Services | Security tests + API contracts | 4 | SEC-01..15, CT-14..16 |
| TV2 | CA-01 | `core-service` (`movies`, `cinemas`, `auditoriums`, `seats`) | Catalog & `seat_pairs` migrations trong schema `core` | 7 | Ghế đôi đúng 2 seat IDs (D-15) |
| TV2 | CA-02 | `core-service` (`movies`, `cinemas`, `auditoriums`) | CRUD/search/filter API | 8 | Pagination & role scope |
| TV2 | CA-03 | `frontend` (`features/movies`, `features/cinemas`) | Movie/cinema/admin UI | 11 | Responsive states |
| TV2 | CA-04 | `core-service` (`seats`) | Seat map query service + tests | 6 | Couple pair integrity |
| TV3 | SH-01 | `core-service` (`showtimes`, `pricing`, `seat-holds`) | Showtime/price/hold/allocation migrations trong schema `core` | 7 | Buffer 15m (D-11) + active partial unique indexes (D-12) |
| TV3 | SH-02 | `core-service` (`showtimes`, `pricing`) | Showtime CRUD, server quote VND, seat state API | 6 | Overlap validation |
| TV3 | SH-03 | `core-service` (`seat-holds`) | Atomic hold (300s, max 8) / expire / confirm / release | 11 | Race & idempotency tests (CT-01..06) |
| TV3 | SH-04 | `frontend` (`features/showtimes`, `features/seats`) | Showtime & interactive seat map UI | 5 | 5-min countdown |
| TV3 | SH-05 | `core-service` | Concurrency & contract tests | 3 | 20 parallel holds |
| TV4 | BO-01 | `core-service` + `payment-service` | Booking/concession/ticket migrations (`core`) + Payment/webhook/refund migrations (`payment`) | 5 | `BIGINT` VND (D-18), state machines |
| TV4 | BO-02 | `core-service` (`bookings`, `concessions`, `tickets`) | Booking creation, guest token hash (D-08), ≥120m cancel (D-07), QR ticket issuance | 6 | Max 8 seats, atomic couple cancel |
| TV4 | BO-03 | `payment-service` (`payments`, `webhooks`, `refunds`) | Mock payment intent, HMAC webhook (D-09), callback sang Core & late-payment refund compensation | 9 | CT-07, CT-08, CT-21 |
| TV4 | BO-04 | `frontend` (`features/bookings`, `features/payments`, `features/tickets`) | Checkout, mock payment, booking history & QR ticket UI | 8 | QR shown after seat allocation confirmed |
| TV4 | BO-05 | `core-service` + `payment-service` | Integration tests cho booking/payment/refund | 4 | Idempotency & compensation paths |
| TV5 | OP-01 | `core-service` (`checkins`, `reports`) | QR check-in (`[-30,+30]m`, `UNIQUE(ticket_id)`) & revenue/occupancy reports | 8 | CT-11, CT-12 |
| TV5 | OP-02 | `notification-service` (`email`, `templates`, `delivery`) | Internal notification API, templates & delivery status tracking trong schema `notification` | 6 | Non-blocking retry (CT-22) |
| TV5 | OP-03 | `frontend` (`features/checkins`, `features/reports`, `features/notifications`) | Staff check-in scanner & Manager report UI | 6 | Role-scoped views |
| TV5 | OP-04 | Infrastructure / DevOps | Docker Compose (3 services + Postgres + Redis + Web), CI, seed (`20/12/2026 19:30 VN`), Playwright E2E | 12 | All healthchecks green, E2E evidence |

---

## Yêu cầu bàn giao & Stitch UI Remediation theo từng Thành viên (Status sau khi khôi phục Ownership TV3)

> Lưu ý: Chỉ công việc của **TV3** đã hoàn thiện trên nhánh hiện tại; các hạng mục bổ sung của **TV1, TV2, TV4, TV5** giữ trạng thái `PLANNED / PENDING OWNER` để từng thành viên tự triển khai đúng phạm vi (bản tham chiếu đầy đủ nằm ở backup branch `backup/sprint-2-full-remediation`).

| Owner | Trạng thái | DB Fields cần bổ sung / chuẩn hóa | API Contract & Business Rules | Dependencies | Acceptance Criteria & Test Cases | Reviewer |
|---|---|---|---|---|---|---|
| **TV1** | `PENDING OWNER` (Core Auth & ID-01 tables đã có ở baseline) | **Đã có sẵn trong ID-01 migrations** (`core.users.phone` tại `20261119153918`, `core.password_resets` tại `20261119153952`) — **không tạo migration trùng** | `GET/PATCH /users/me` (`fullName`, `email`, `phone`, `isVerified`, `role`, `cinemaId`); `POST /auth/{resend-verification,change-password,forgot-password,reset-password}` (OTP 6 chữ số, không truyền OTP qua URL/log) | `notification-service` (`email_verification`) | Verify email & password reset OTP qua POST body; không lộ OTP trong URL/logs; tests: `auth.api.integration`, `users.route` | TV3 |
| **TV2** | `PENDING OWNER` (Catalog baseline đã có) | `core.movies.{backdrop_url,genre TEXT[],director,cast_members TEXT[],trailer_url}` + `GIN(genre)`; `core.cinemas.{phone,latitude,longitude}` với `chk_cinemas_coordinates` reject partial NULL | `GET /movies` (exact `? = ANY(m.genre)` filter, derived `formats[]`, `isHot`); `GET /cinemas` (`phone`, `latitude`, `longitude`) | `core.showtimes` (TV3) để derive `formats[]` | Exact genre filter; reject `(lat, NULL)` & `(NULL, lng)`; tests: `ca02-catalog-api`, `catalog-migrations` | TV3 |
| **TV3** | **DONE (Backend)** | `core.showtimes.subtitle_type VARCHAR(30) NULL` (`chk_showtimes_subtitle_type`, legacy rows giữ `NULL`) | `GET/POST/PATCH /showtimes`, `GET /showtimes/:id/seats` (`availableSeatsCount`, `isSoldOut`, `minPriceVnd`, couple pair integrity, missing price -> `unavailable`, non-`on_sale` -> `unavailable`) | `core.movies`, `core.cinemas`, `core.seats` (TV2) | `sh01-migrations`, `sh02-api`, `sh03-holds`, `sh03-concurrency`, `tv3-showtime-availability` (PG17 + Redis) | TV1, TV4 |
| **TV4** | `PENDING OWNER` (`POST /bookings`, `cancel` đã có) | `core.bookings`, `payment.{payments,payment_events,refunds}` | `GET /api/v1/bookings/me`, `GET /api/v1/bookings/:id` (`seats[]` độc lập `tickets[]`, `paymentMethod`/`paymentStatus` lấy từ `GET /internal/payments/by-booking/:id`); `POST /api/v1/payments`, `POST /payments/webhook` (HMAC raw body, replay, late payment `hold_expired_compensation`), `POST /internal/payments/:id/refund` | `seat-holds` (TV3), `notification-service` (TV5) | `bo02-bookings`, `payments.integration` (PG17) | TV3, TV5 |
| **TV5** | `PENDING OWNER` (`notification-service` đã có) | `core.ticket_checkins`, `notification.{notification_templates,notification_deliveries}` | `POST /api/v1/checkins/verify` (`[-30,+30]m`, `UNIQUE(ticket_id)`, cinema scope), `GET /api/v1/reports/{revenue,tickets,occupancy}` | `tickets`/`bookings` (TV4), `showtimes` (TV3) | `notification.integration`, check-in window & double-scan `409`, report cinema scope | TV4, TV1 |
| **Frontend (All TVs)** | `SKELETON` | Không truy cập DB trực tiếp | Triển khai đầy đủ màn hình Stitch (`frontend/src/features/*`) nối REST API của `core-service` (`:4001`) & `payment-service` (`:4002`) | Backend APIs | Vitest RTL + Playwright E2E trên Docker Compose | Toàn nhóm |
