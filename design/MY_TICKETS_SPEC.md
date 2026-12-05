# CINEMAHUB — My Tickets Specification (Customer Desktop 1440px)

> Version: 1.1 (My Tickets V1.1 Final Fix) | Scope: Customer-facing My Tickets (`Vé của tôi`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md)
>
> **Authoritative Stitch Screen:** `projects/8191594910489949189/screens/28ad72a900dd41dd92c0c317c8c23f99` (`CINEMAHUB — My Tickets V1 — Desktop 1440`)
> - **Stitch Thumbnail Screenshot (initial generation — STALE):** `projects/8191594910489949189/files/572cc2a6344649438e1814f8051dbd5d` (displays pre-update Material-3 `#32302C` / `#FEF8F2` / `#BD5700` colors because `stitch:update_screen` only updates `html_code`)
> - **Saved HTML (verified in-place V1.1 update):** `projects/8191594910489949189/files/4396772299757138633`
>
> **Architecture & API Sources:** [`../docs/02-architecture/ERD.md`](../docs/02-architecture/ERD.md), [`../openapi/cinema-api.yaml`](../openapi/cinema-api.yaml).

---

## 1. Visual Layout & Design Tokens (`1440px`)

- **Viewport & Container:** `1440px` desktop target (`max-w-[1280px]` Header/Footer grid; `max-w-[960px]` centered `<main>` ticket-list container for balanced card proportions, `px-6`, `py-10`).
- **Brand Palette:**
  - Canvas (`body`, `main`): `#FFF9F3` (`rgb(255, 249, 243)`)
  - Header & Footer: `#261305` (`rgb(38, 19, 5)`)
  - Primary text & H1: `#261305` (`rgb(38, 19, 5)`)
  - Card & input surface: `#FFFFFF` (`1px solid #DEC0B1`, `rounded-xl`)
  - Primary CTA (`Xem chi tiết vé`): `#D56301` (`rgb(213, 99, 1)`) fill + `#261305` bold (`700`) text, `44px` height
  - Secondary accent: `#F4B057`
- **Typography & Icons:** `Be Vietnam Pro`, Lucide-style / Material Symbols Outlined icons. Zero gradients, neon/glow, glassmorphism, or dense admin tables.
- **Shared Header (Authenticated):** Identical to Checkout V1.1 (`732d29ea6b514b1e8ae3343618d56f35`) except `Vé của tôi` is active (`#F4B057` text + `2px` `#F4B057` underline): `#261305` (`72px`), `CINEMAHUB` logo, nav links, white `#FFFFFF` search input (`w-56`, `#E5D2BC` border, `#261305` text), and authenticated `Tài khoản` control (no `Đăng nhập` button).
- **Shared Footer:** Synchronized with Homepage V3 (`4ad6acf0c6df4e1b95c77822ca5d7717`), `0px` gap below `<main>`. (`min-h-screen` removed from `<body>` so tall desktop frames do not stretch `<main>` with empty whitespace before Footer.)

## 2. Ticket Category Tabs & Filtering

- **H1:** `Vé của tôi` (`Be Vietnam Pro`, `32px / 700 / 40px`, `#261305`), subtitle: `Xem và quản lý các vé xem phim bạn đã đặt.`
- **Tabs (with counts):**
  1. `Sắp diễn ra (2)` — default active (`2px` `#D56301` bottom border)
  2. `Lịch sử (1)` — past showtime tickets regardless of actual check-in status (avoids falsely labeling unused past tickets as *"Đã xem"*)
  3. `Đã hủy (0)` — cancelled/refunded bookings
- **Search & Filter Controls:**
  - Search by movie title or booking reference (`#ticket-search`, `44px`)
  - Optional showtime date filter (`#date-filter`, `44px`)
  - Reset button (`Đặt lại`, `#reset-filters`)
  - Search scope is strictly restricted to the authenticated user's own bookings.

## 3. Booking Card Structure & Navigation

Each card displays:
- `2:3` poster placeholder (`88 × 132px`)
- Movie title + format pill (`2D Phụ đề` / `2D Lồng tiếng`) + restrained status pill with icon
- Cinema & Auditorium, Showtime date & time (`tabular-nums`), Booking reference (`Mã đặt vé`), Seat IDs & ticket quantity (`Ghế: ...`)
- Total paid (`tabular-nums`, integer VND)
- Primary CTA: `Xem chi tiết vé` (`44px`, `#B85200` fill, `#FFF9F3` bold `700` text, `4.73:1` WCAG AA) -> navigates to Ticket Detail (where scannable QR and cancellation eligibility/confirmation live). **No** scannable QR codes or always-enabled `Hủy vé` buttons on listing cards.

## 4. Status Mapping (Customer Labels vs Backend State)

| Customer UI Label | Underlying Backend State (`Booking`, `Ticket`, `Showtime`) |
|---|---|
| `Sắp diễn ra` | `Booking.status = confirmed`, `Ticket.status = valid` (tickets issued), `showtime > now` |
| `Đã check-in` | `Ticket.status = used` (via `core.ticket_checkins`) |
| `Đã qua suất chiếu` *(Lịch sử)* | `showtime <= now` with `Ticket.status = valid` (not checked in) or `used` |
| `Đang xử lý hủy` | `Booking.status = cancellation_pending` |
| `Đã hủy` | `Booking.status = cancelled`, `Ticket.status = cancelled` |
| `Đã hoàn tiền` *(when applicable)* | `Payment.status = refunded` (`payment.refunds.status`) |

Payment status (`payment.payments.status`) is never conflated with ticket status (`core.tickets.status`).

## 5. Booking Reference & Date/Status Consistency (Mock Data)

- Current reference date: `04/12/2026`.
- Approved Booking Result sample `CH-20261203-0001` (`Mai`, `03/12/2026 — 17:15`, `D5, D6`, `190.000 ₫`) is **past** relative to `04/12/2026` and therefore belongs under **`Lịch sử (1)`**, **not** falsely labeled upcoming.
- Default **`Sắp diễn ra (2)`** tab illustrates two coherent future-dated upcoming bookings:
  1. `Mai` (`2D Phụ đề`), `CINEMAHUB Nguyễn Du — Phòng 01`, `06/12/2026 — 19:30`, `CH-20261206-0002`, `D5, D6 (2 vé)`, `190.000 ₫`
  2. `Lật Mặt 7: Một Điều Ước` (`2D Lồng tiếng`), `CINEMAHUB Cầu Giấy — Phòng 03`, `08/12/2026 — 20:00`, `CH-20261208-0003`, `F8 (1 vé)`, `95.000 ₫`

## 6. Authentication, Ownership & Cancellation Policy

- **Auth Gate:** Authenticated users only (`bearerAuth`). Signed-out users redirect to Login with safe internal return path; zero private bookings rendered while signed out. Backend derives user from verified JWT (`core.bookings.user_id`), never trusting a client-supplied user ID. Never expose `guestAccessToken`.
- **Cancellation Rules (D-07):** Eligible only when `showtime >= now + 120 minutes`, no ticket checked in (`Ticket.status != used`), and backend confirms eligibility. Detailed cancellation action lives in Ticket Detail; listing cards show cancellation/refund status when relevant and never imply cancellation succeeded without backend confirmation.

## 7. Empty, Loading & Error States

- **No bookings yet / No upcoming tickets:** Centered empty card with `Khám phá phim` CTA.
- **No search results:** Clear message + `Đặt lại` filter button.
- **Loading:** Accessible skeleton cards with `aria-busy="true"`.
- **Failed to load:** Safe retry banner (`Thử lại`).
- **Session expired / Unauthorized (`401`/`403`):** Clear auth prompt redirecting to Login.

## 8. Responsive & Accessibility Requirements

- **Responsive (`1440px` / `~768px` / `~390px`):** Card metadata & CTA stack vertically below `md`; booking codes wrap safely; `44px` touch targets; zero horizontal overflow; natural Footer placement.
- **Accessibility:** Semantic `<h1>`, `role="tablist"` tabs with keyboard support and clear active indicator, accessible input/select labels, status conveyed via icon + text (not color alone), visible `:focus-visible` outlines. *(Live keyboard/SR audit pending React implementation.)*

## 9. API/Database Dependencies & Gaps (`UNVERIFIED`)

- **Verified:** `GET /bookings/me` (`myBookings`, `bearerAuth`), `GET /bookings/{bookingId}`, `POST /bookings/{bookingId}/cancel`, `GET /tickets/{ticketId}`, and `ERD.md` (`core.bookings`, `core.booking_seats`, `core.tickets`, `core.ticket_checkins`, `payment.refunds`).
- **Contract Gaps (`UNVERIFIED`):**
  1. `GET /bookings/me` currently returns `Booking[]` (`id`, `status`, `totalVnd`, `expiresAt`) without `bookingCode`, movie title/poster/format, cinema/auditorium, `showtimeStart`, `seats[]`, `ticketCount`, `ticketStatus`, `checkInStatus`, or `refundStatus` — **UNVERIFIED**.
  2. Server-side pagination (`page`/`limit`/`total`), tab filtering, and search query params on `GET /bookings/me` are not defined in `openapi/cinema-api.yaml` — **UNVERIFIED**.

## 10. Acceptance Criteria

1. Exactly 1 new Stitch screen (`28ad72a900dd41dd92c0c317c8c23f99`), 0 existing screens modified.
2. Verified in Chrome at `1440px`: `#FFF9F3` canvas, `#261305` Header/Footer, `#B85200` CTA (`44px`, `#FFF9F3` `700`, `4.73:1`), `Be Vietnam Pro` `32px/700/40px` H1, `overflowX: false`, `gapBeforeFooter: 0`.
3. Consistent future dates under `Sắp diễn ra`, no fake QR codes, no always-enabled `Hủy vé` on cards, and all `UNVERIFIED` API gaps documented.

