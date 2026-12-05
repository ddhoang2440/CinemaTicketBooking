# CINEMAHUB — Booking Result Specification (Customer Desktop 1440px)

> Version: 1.1 (Booking Result V1.1 Final Fix) | Scope: Customer-facing Booking Result (`Kết quả đặt vé`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md)
>
> **Authoritative Stitch Screen:** `projects/8191594910489949189/screens/347bf4c260014752b41e44bc5f60ece1` (`CINEMAHUB — Booking Result V1 — Desktop 1440`)
> - **Stitch Thumbnail Screenshot (initial generation — STALE):** `projects/8191594910489949189/files/41d95deffb9c490ebe5b1007a4e31ee3` (displays pre-update Material-3 `#32302C` / `#FEF8F2` / `#BD5700` colors because `stitch:update_screen` only updates `html_code`)
> - **Saved HTML (verified in-place V1.1 update):** `projects/8191594910489949189/files/8960351407602009296`
>
> **Architecture & API Sources:** [`../docs/02-architecture/ERD.md`](../docs/02-architecture/ERD.md), [`../openapi/cinema-api.yaml`](../openapi/cinema-api.yaml).

---

## 1. Purpose & Route Responsibility

- **Purpose:** Communicate the authoritative backend outcome immediately after simulated payment/checkout, confirm whether payment, booking, and ticket issuance succeeded, summarize what was purchased (`Mai`, `D5, D6`, `190.000 ₫`), and direct the authenticated customer to `Vé của tôi` (My Tickets) or `Về trang chủ`.
- **Route Boundary:** Displays booking outcome only. Does **not** duplicate full QR ticket rendering (reserved for Ticket Detail) or booking history management (reserved for My Tickets).

## 2. Approved Visual Composition (`1440px`)

- **Viewport & Container:** `1440px` desktop target (`max-w-7xl` / `1280px` outer container, `px-6` horizontal padding, centered `max-w-[680px]` confirmation stack inside `<main>`).
- **Vertical Hierarchy:**
  1. Shared Authenticated Espresso Header (`72px`)
  2. Top Confirmation Header: restrained `check_circle` icon badge (`48 × 48px`), `<h1>` `Đặt vé thành công!`, supporting message
  3. Single White Summary Card (`#FFFFFF`, `1px solid #DEC0B1`, `rounded-xl`, `p-8`):
     - Booking Reference (`Mã đặt vé`: `CH-20261203-0001`) + single customer-friendly status badge (`Vé đã sẵn sàng`, representing all 3 underlying confirmed statuses)
     - Movie & Showtime recap (`Phim`, `Rạp`, `Suất chiếu`, `Ghế đã đặt`)
     - Payment breakdown (`Vé xem phim`, `Bắp nước`, `Phương thức`, `Tổng đã thanh toán`)
     - Restrained Ticket Access Notice + Email notification note (no fake scannable QR)
     - Actions Row (exactly 2 CTAs: `Xem vé của tôi` primary, `Về trang chủ` secondary)
  4. Shared Espresso Footer (`0px` gap below `<main>`).

## 3. Brand Color Tokens

| Role | HEX | Computed RGB (`1440px`) |
|---|---|---|
| Primary canvas (`body`, `main`) | `#FFF9F3` | `rgb(255, 249, 243)` |
| Header & Footer | `#261305` | `rgb(38, 19, 5)` |
| Main text & H1 | `#261305` | `rgb(38, 19, 5)` |
| Card surface | `#FFFFFF` | `rgb(255, 255, 255)` |
| Card / control border | `#DEC0B1` | `rgb(222, 192, 177)` |
| Primary CTA fill | `#B85200` | `rgb(184, 82, 0)` |
| Primary CTA text | `#FFF9F3` (`700`, `4.73:1`) | `rgb(255, 249, 243)` |
| Secondary accent | `#F4B057` | `rgb(244, 176, 87)` |

Zero gradients, neon/glow, glassmorphism, or full-screen green banners.

## 4. Shared Header & Footer (Authenticated State)

- **Header:** `#261305` (`72px`), `CINEMAHUB` logo, nav (`Phim`, `Rạp chiếu`, `Lịch chiếu`, `Tra cứu vé`), white `#FFFFFF` search input (`Tìm tên phim...`, `#261305` text), `Vé của tôi`, and authenticated outline `Tài khoản` button (`person` icon). **No** signed-out `Đăng nhập` button.
- **Footer:** Synchronized **exactly** with approved Homepage V3 (`4ad6acf0c6df4e1b95c77822ca5d7717`): `#261305` background, `#FFF9F3` text, `CINEMAHUB` + *"Hệ thống đặt vé xem phim trực tuyến."* on the left, `Khám phá` (`Phim đang chiếu`, `Phim sắp chiếu`, `Rạp chiếu`) and `Hỗ trợ` (`Tra cứu vé`, `Vé của tôi`) on the right, `0px` gap below `<main>`.

## 5. Confirmation Hierarchy & Copy

- **Success Icon:** Restrained Lucide/Material `check_circle` inside `w-12 h-12 rounded-full` amber-tinted container (`aria-hidden="true"`).
- **H1:** `Đặt vé thành công!` (`Be Vietnam Pro`, `32px / 700 / 40px`, `#261305`).
- **Supporting Message:** `Thanh toán đã được xác nhận. Vé của bạn đã sẵn sàng trong mục Vé của tôi.` — **Only** rendered when BOTH payment confirmation AND ticket issuance are confirmed by the backend.

## 6. Booking Context & Reference Presentation

- **Movie:** `Mai` (`C18 • 2D Phụ đề`)
- **Cinema & Auditorium:** `CINEMAHUB Nguyễn Du — Phòng 01`
- **Showtime:** `03/12/2026 • 17:15`
- **Seats:** `D5, D6 (2 ghế)` (`2` physical seats)
- **Pricing (integer VND, `tabular-nums`):**
  - `Vé xem phim (2 × 95.000 ₫)`: `190.000 ₫`
  - `Bắp nước`: `0 ₫`
  - `Phương thức`: `Thanh toán mô phỏng`
  - `Tổng đã thanh toán`: `190.000 ₫`
- **Booking Reference (`Mã đặt vé`):** `CH-20261203-0001` — clean customer-facing placeholder in the UI (visible `(mẫu minh họa)` suffix removed in V1.1; documented here as illustrative mock data, never a real production booking record or internal access token).
- **Status Badge:** Single customer-friendly badge **`Vé đã sẵn sàng`** shown in the UI when and only when all 3 underlying backend conditions are confirmed (`Payment = succeeded`, `Booking = confirmed`, `Tickets = valid` issued).

## 7. Ticket Access CTAs & QR Policy

- **Primary CTA:** `Xem vé của tôi` (`#D56301` fill, `#261305` `700` text, `44px` height, `focus-visible` outline) -> navigates to authenticated My Tickets.
- **Secondary CTA:** `Về trang chủ` (outline `1px solid #DEC0B1`, `#FFFFFF` fill, `#261305` `600`, `44px` height).
- **QR Policy:** No scannable QR code is generated or displayed on Booking Result V1. Actual QR presentation (`core.tickets.qr_token_hash` / `Ticket.qrCode`) is reserved for Ticket Detail after backend confirmation and ownership verification.

## 8. Payment, Booking & Ticket Status Dependencies

The UI must **never** collapse these three distinct backend states into one assumption:
1. **Payment (`payment.payments.status`):** `initiated` | `succeeded` | `failed` | `refund_pending` | `refunded`
2. **Booking (`core.bookings.status`):** `pending_payment` | `confirmed` | `payment_failed` | `expired` | `cancellation_pending` | `cancelled`
3. **Tickets (`core.tickets.status`):** `valid` | `used` | `cancelled` (issued only after payment confirmation + `core.seat_allocations` confirmation per BO-01).

## 9. Documented Booking Result States (All 7 States)

| State | Trigger Conditions | Required UI Behavior |
|---|---|---|
| **A. Success** | Payment `succeeded`, Booking `confirmed`, Tickets `valid` (issued) | Show `Đặt vé thành công!`, `Thanh toán đã được xác nhận...`, full summary, `Xem vé của tôi` + `Về trang chủ`. |
| **B. Payment Failed** | Authoritative `Booking.status = payment_failed` or `Payment.status = failed` | Clear failure message, no QR, no false confirmation, explain hold may have expired/need rechecking, safe retry only if hold & booking remain valid. |
| **C. Payment Pending** | `Payment.status = initiated` / `Booking.status = pending_payment` | Neutral processing message, no success claims, no QR, disable duplicate submit, poll/recheck `GET /bookings/{bookingId}` safely. |
| **D. Unknown Outcome** | Timeout, browser close, missing callback, or network drop after `POST /payments` | Do not assume success or failure; explain verification is in progress; fetch authoritative booking status; prevent duplicate payment initiation. |
| **E. Hold Expired** | `Booking.status = expired` or 300s seat hold expired before confirmation | Explain held seats are no longer reserved, no QR, CTA back to Seat Selection to create a new hold. |
| **F. Payment Confirmed, Ticket Issuance Pending** | Payment `succeeded`, Booking `confirmed`, but `tickets` not yet issued | Do **not** show *"Vé đã sẵn sàng"*; show neutral processing notice (*"Thanh toán đã được xác nhận, hệ thống đang phát hành vé..."*), status recheck action, never request another payment. |
| **G. Unauthorized / Booking Not Found** | Unauthenticated (`401`), wrong owner (`403`), or invalid `bookingId` (`404`) | Generic safe error, zero booking/seat/PII leakage, redirect/CTA to Login or `Vé của tôi`. |

## 10. Member-Only Authorization & Ownership

- Booking Result is accessible **only** to the authenticated owner (`bearerAuth`, `core.bookings.user_id = current_user.id`).
- Backend must enforce ownership on `GET /bookings/{bookingId}`, `GET /bookings/me`, and `GET /tickets/{ticketId}`.
- Guest checkout (`Khách vãng lai`) and `X-Guest-Booking-Token` are excluded from the new member-only UI flow; historical D-08 database columns (`guest_token_hash`) remain preserved in schema/migrations.
- Never allow sequential or unauthenticated enumeration of booking references.

## 11. Notification / Email Behavior

- `ERD.md` defines `notification.notification_templates` (`booking_confirmed`, `ticket_issued`) and `notification.notification_deliveries` (`idempotency_key`, `template_code`, `recipient_email`, `booking_id`).
- UI displays: *"Thông tin vé cũng sẽ được gửi đến email tài khoản của bạn."* without claiming synchronous delivery success and without exposing raw email addresses unnecessarily.
- Ticket access via `Vé của tôi` remains independent of email delivery.

## 12. Backend/API Dependencies & Contract Gaps (`UNVERIFIED`)

- **Verified in `openapi/cinema-api.yaml`:**
  - `POST /bookings` (`createBooking`) -> returns `Booking` (`id`, `status`, `totalVnd`, `expiresAt`)
  - `POST /payments` (`startPayment`, `Idempotency-Key`, `method: "mock"`) -> returns `{ paymentId, status: "initiated", paymentUrl }`
  - `POST /payments/webhook` (`paymentWebhook`, HMAC `x-payment-signature`, `x-payment-timestamp`, `eventId` replay protection)
  - `GET /bookings/{bookingId}` (`getBooking`) -> returns `Booking`
  - `GET /bookings/me` (`myBookings`) -> returns `Booking[]`
  - `POST /bookings/{bookingId}/cancel` (`cancelBooking`, `>=120` min before showtime, no check-in)
  - `GET /tickets/{ticketId}` (`getTicket`) -> returns `Ticket` (`id`, `bookingId`, `showtimeId`, `seatId`, `status`, `qrCode`)
- **Contract Gaps (`UNVERIFIED`):**
  1. `GET /bookings/{bookingId}` (`Booking` schema) does **not** currently return `bookingCode`, movie/cinema/auditorium/showtime display fields, `seats[]`, `concessions[]`, `paymentStatus`, or `tickets[]` / `ticketIssuanceStatus` — **UNVERIFIED** (requires enriched booking detail DTO or joined queries).
  2. No `GET /payments/{paymentId}` endpoint exists in `openapi/cinema-api.yaml` for direct payment status polling — **UNVERIFIED**.
  3. No synchronous notification delivery status field is exposed on `Booking` — **UNVERIFIED**.

## 13. State-Machine & Idempotency Rules

- Frontend must **never** treat URL query params, client-side flags, redirect arrival, or payment button click as authoritative confirmation.
- Duplicate `POST /payments` clicks are guarded via `Idempotency-Key`; duplicate `POST /payments/webhook` callbacks and replayed events are handled idempotently via `eventId` + HMAC + timestamp verification.
- Late payment arriving after 300s hold expiration must trigger backend reconciliation/compensation (refund/void) rather than double-allocating seats.

## 14. Responsive Rules (`1440px` / `768px` / `390px`)

- **Desktop (`1440px`):** `max-w-[680px]` centered card, two-button row side-by-side (`sm:flex-row`), zero horizontal overflow.
- **Tablet (`~768px`):** Header collapses desktop search (`hidden lg:block`), card scales cleanly with `px-6` container padding.
- **Mobile (`~390px`):** Booking code + status pills stack vertically (`flex-col`), action buttons stack full-width (`h-[44px]` touch targets), seat list wraps safely without clipping, footer columns stack cleanly with zero horizontal overflow.

## 15. Accessibility Requirements

- Semantic `<h1>` (`Đặt vé thành công!`), `aria-hidden="true"` on decorative check icon, `aria-label` on search input, high contrast (`#261305` on `#FFF9F3` and `#D56301`, `#FFF9F3` on `#261305`), `44px` minimum CTA height, visible `:focus-visible` outlines, status communicated via text labels (not color alone), and `aria-live="polite"` recommended for pending/polling transitions during implementation. *(Full screen-reader/keyboard audit pending live React build.)*

## 16. Mock-Data Assumptions & Acceptance Criteria

- **Illustrative Context:** `Mai` (`C18`, `2D Phụ đề`), `CINEMAHUB Nguyễn Du — Phòng 01`, `03/12/2026 • 17:15`, `D5, D6 (2 ghế)`, `2 × 95.000 ₫ = 190.000 ₫`, `0 ₫` concessions, `CH-20261203-0001` (illustrative mock booking code). Not a real transaction.
- **Acceptance Criteria:**
  1. Exactly 1 Stitch screen (`347bf4c260014752b41e44bc5f60ece1`), 0 existing screens modified.
  2. Verified in Chrome at `1440px`: `#FFF9F3` canvas, `#261305` Header/Footer & text, `#D56301` CTA (`44px`, `#261305` `700`), `Be Vietnam Pro` `32px/700/40px` H1, `Tài khoản` authenticated header, `overflowX: false`, `gapBeforeFooter: 0`.
  3. All 7 booking states, member-only authorization, QR policy, and `UNVERIFIED` API gaps documented.

