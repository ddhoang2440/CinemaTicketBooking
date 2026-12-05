# CINEMAHUB — Ticket Detail Specification (Customer Desktop 1440px)

> Version: 1.1 (Ticket Detail V1.1 Final Fix) | Scope: Customer-facing Ticket Detail (`Chi tiết vé`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md)
>
> **Authoritative Stitch Screen:** `projects/8191594910489949189/screens/4dedb4baa5c0468ca7e06685c2475a6b` (`CINEMAHUB — Ticket Detail V1 — Desktop 1440`)
> - **Stitch Thumbnail Screenshot (initial generation — STALE):** `projects/8191594910489949189/files/be7ebd1058ae472aa7c7c2d3dff9d73f` (displays pre-update colors because `stitch:update_screen` only updates `html_code`)
> - **Saved HTML (verified in-place V1 brand-color & shared Header/Footer update):** `projects/8191594910489949189/files/12918604894573079580`
>
> **Architecture & API Sources:** [`../docs/02-architecture/ERD.md`](../docs/02-architecture/ERD.md), [`../openapi/cinema-api.yaml`](../openapi/cinema-api.yaml).

---

## 1. Visual Layout & Design System (`1440px`)

- **Viewport & Container:** `1440px` desktop target (`max-w-[1280px]` container, `px-6`, `py-8`).
- **Brand Palette:** `#FFF9F3` canvas (`body`, `main`), `#261305` Header/Footer & primary text, `#FFFFFF` card surface (`1px solid #DEC0B1`, `rounded-xl`), `#B85200` primary CTA/active selector (`#FFF9F3` bold `700` text, `4.73:1` WCAG AA, `44px` height), `#D56301` brand accent, `#F4B057` secondary accent.
- **Typography & Icons:** `Be Vietnam Pro`, Lucide-style / Material Symbols Outlined. Zero gradients, glassmorphism, neon/glow, or heavy shadows.
- **Structure:**
  1. Shared Authenticated Espresso Header (`72px`, `Vé của tôi` active underline, `Tài khoản` control, white search input, no `Đăng nhập`).
  2. Back navigation `← Quay lại Vé của tôi` + `<h1>` `Chi tiết vé` (`32px / 700 / 40px`, `#261305`).
  3. Two-column grid (`lg:grid-cols-12`, `gap-8`):
     - **Left (`lg:col-span-5`):** Electronic ticket selector (`Vé 1 — Ghế D5`, `Vé 2 — Ghế D6`), selected ticket header & status, non-functional QR placeholder (`Vị trí mã QR vé`), check-in instruction & window note.
     - **Right (`lg:col-span-7`):** Card 1 (`Thông tin đặt vé` — movie, cinema/auditorium, showtime, booking code, seats, payment status, total VND) + Card 2 (`Hủy vé & hoàn tiền` — eligibility rules & `Yêu cầu hủy vé`).
  4. Shared Homepage Espresso Footer (`0px` gap below `<main>`).

## 2. Booking & Multiple Tickets Relationship

- Per `ERD.md`, `core.bookings` (`id`, `booking_code`, `status`, `total_vnd`) links to `core.booking_seats` (`unique(booking_id, seat_id)`) and `core.tickets` (`unique(booking_id, seat_id)`, `qr_token_hash`, `status`, `issued_at`), and each ticket has 0..1 `core.ticket_checkins` (`unique(ticket_id)`).
- Therefore, **1 booking with 2 seats (`D5, D6`) = 2 individual physical tickets**, each with its own `seatId`, `ticket.id`, `Ticket.qrCode`, and independent check-in state.
- **UI Selector:** Displays `Vé 1 — Ghế D5` and `Vé 2 — Ghế D6` (`min-h-[44px]`). Switching the selector updates the ticket header, seat-specific check-in state, and individual ticket QR display in live implementation.

## 3. QR Credential Policy

- QR tickets (`Ticket.qrCode` / `qr_token_hash`) are issued **only** after: payment confirmed (`succeeded`), booking confirmed (`confirmed`), `core.seat_allocations` confirmed, and ticket issuance complete.
- **Static Stitch Policy:** Displays a clearly non-functional dashed placeholder labeled **`Vị trí mã QR vé`** (`qr_code_2` icon) with instruction **`Xuất trình mã QR này tại quầy soát vé.`** (which applies in production only after a genuine backend QR credential is issued). Never embeds realistic scannable QR matrices, raw JWTs, or guest tokens.

## 4. Ticket Status Mapping & Check-In Window

| Customer UI Label | Underlying Backend State (`Ticket`, `ticket_checkins`, `Booking`, `Showtime`) |
|---|---|
| `Vé hợp lệ • Chưa check-in` | `Ticket.status = valid`, no row in `core.ticket_checkins`, `Booking.status = confirmed` |
| `Đã check-in` | `Ticket.status = used` (confirmed via `core.ticket_checkins`) |
| `Đã hủy` | `Ticket.status = cancelled` (`Booking.status = cancelled`) |
| `Không hợp lệ / Đã qua suất` | `showtime` ended without check-in or `Booking.status = expired` |
| `Đang phát hành vé` | `Booking.status = confirmed`, ticket rows not yet issued |
| `Không thể xác minh` | Transient fetch/verification failure |

- **Check-in Window (D-10):** `30 phút trước đến 30 phút sau giờ chiếu` (`[-30, +30]` minutes). Staff scan and verify via `POST /checkins/verify`; customer UI never simulates check-in or exposes staff controls.

## 5. Cancellation Policy & Scope (`POST /bookings/{bookingId}/cancel`)

- **Eligibility (D-07):** `showtime >= now + 120 minutes`, **no ticket** in the booking has been checked in (`Ticket.status != used`), and backend confirms eligibility.
- **Booking-Level Scope:** `POST /bookings/{bookingId}/cancel` cancels the **entire booking** (all tickets in the booking), not individual seats. UI explicitly states *"yêu cầu hủy toàn bộ đơn đặt vé"*.
- **Confirmation Flow & States (Live Implementation):**
  - **Enabled:** Only enabled when backend confirms eligibility (`showtime >= now + 120m` AND no ticket in the booking is `used`).
  - **Disabled / Ineligible:** Button disabled (`disabled`, muted border/text, `cursor-not-allowed`) with explicit reason (`< 120 phút trước suất chiếu` or `đã có vé check-in`).
  - **Confirmation Dialog:** Clicking `Yêu cầu hủy vé` opens a confirmation dialog stating booking-level cancellation scope and simulated refund amount (`190.000 ₫`) — optional reason field if supported (`UNVERIFIED` in current OpenAPI `cancelBooking` requestBody).
  - **Processing:** Disable button, show loading indicator, guard against duplicate submits.
  - **Success:** Update `Booking.status = cancelled`, `Ticket.status = cancelled`, reflect `payment.refunds.status` (`refund_pending` / `refunded` simulated), hide/deactivate QR.
  - **Failure:** Show safe error banner without claiming cancellation succeeded; keep authoritative booking/ticket state intact.

## 6. Authentication & Ownership

- Requires `bearerAuth`. Backend must verify `core.bookings.user_id = current_user.id` on `GET /bookings/{bookingId}`, `GET /tickets/{ticketId}`, and `POST /bookings/{bookingId}/cancel`. Never expose private booking/QR data to unauthenticated or non-owner requests, and never rely on client-supplied user IDs or guest tokens.

## 7. Empty, Loading & Error States

- Documented single-state treatments (never shown simultaneously on the static screen):
  - **Loading:** Skeleton for left QR card and right detail cards (`aria-busy="true"`).
  - **QR not yet issued / Issuance pending:** Neutral status notice instead of QR box; safe refresh control.
  - **Ticket cancelled / Already checked in:** Clear status badge, QR deactivated/hidden or marked used, `Yêu cầu hủy vé` unavailable.
  - **Invalid/expired ticket, Unauthorized (`401`/`403`/`404`), Network error:** Safe generic error without leaking booking/QR details + navigation back to `Vé của tôi` or Login.

## 8. Database & API Alignment (`ERD.md` & `openapi/cinema-api.yaml`)

- **Verified:**
  - Tables: `core.bookings`, `core.booking_seats`, `core.tickets`, `core.ticket_checkins`, `core.seat_allocations`, `payment.payments`, `payment.refunds`.
  - Endpoints: `GET /bookings/{bookingId}`, `POST /bookings/{bookingId}/cancel`, `GET /tickets/{ticketId}`, `POST /checkins/verify` (staff).
- **Contract Gaps (`UNVERIFIED`):**
  1. `GET /bookings/{bookingId}` returns `Booking` (`id`, `status`, `totalVnd`, `expiresAt`) without nested `tickets[]` (`ticketId`, `seatId`, `seatLabel`, `status`, `checkedInAt`), movie/cinema/auditorium/showtime display fields, or `paymentStatus` / `refundStatus` — **UNVERIFIED**.
  2. No dedicated `GET /bookings/{bookingId}/tickets` endpoint exists in `openapi/cinema-api.yaml` to list per-seat ticket IDs for a booking before calling `GET /tickets/{ticketId}` — **UNVERIFIED**.
  3. `POST /bookings/{bookingId}/cancel` defines no request body for cancellation reason — **UNVERIFIED**.

## 9. Responsive, Accessibility, Mock Data & Acceptance Criteria

- **Responsive (`1440px` / `~768px` / `~390px`):** Two-column (`5/7`) stacks vertically below `lg`; ticket selector buttons stay `min-h-[44px]`; zero horizontal overflow; natural Footer placement.
- **Accessibility:** Semantic `<h1>`, `aria-label` on search input, `44px` minimum controls, high contrast `#261305` on `#FFF9F3` and `#FFF9F3` on `#B85200` (`4.73:1`), status communicated by text + badge (not color alone). *(Live keyboard/screen-reader audit pending React build.)*
- **Mock Data (matches My Tickets Card 1):** `Mai` (`2D Phụ đề`), `CINEMAHUB Nguyễn Du — Phòng 01`, `06/12/2026 — 19:30`, `CH-20261206-0002`, `D5, D6 (2 vé)`, `190.000 ₫`, `Đã thanh toán`, `Vé hợp lệ • Chưa check-in`.
- **Acceptance Criteria:**
  1. Exactly 1 new Stitch screen (`4dedb4baa5c0468ca7e06685c2475a6b`), 0 existing screens modified.
  2. Verified in Chrome at `1440px`: `#FFF9F3` canvas, `#261305` Header/Footer & text, `#B85200` active selector (`44px`, `#FFF9F3` `700`, `4.73:1`), `Be Vietnam Pro` `32px/700/40px` H1, `overflowX: false`, `gapBeforeFooter: 0`.
  3. Two ticket selectors (`D5`, `D6`), non-scannable QR placeholder (`Vị trí mã QR vé`), booking-level cancellation wording, and all `UNVERIFIED` API gaps documented.

