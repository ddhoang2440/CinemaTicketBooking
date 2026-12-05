# CINEMAHUB — Checkout Specification (Customer Desktop 1440px)

> Version: 1.1 (Member-Only Checkout Refinement) | Scope: Customer-facing Checkout (`Thanh toán`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md)
>
> **Authoritative Stitch Screen:** `projects/8191594910489949189/screens/732d29ea6b514b1e8ae3343618d56f35` (`CINEMAHUB — Checkout V1 — Desktop 1440`)
> - **Screenshot (initial V1 generation):** `projects/8191594910489949189/files/4ae99a05c4c146e4a35ad957fd84e6cc` (`2560 × 3032`, pre-V1.1 in-place HTML updates)
> - **HTML (verified V1.1 in-place update):** `projects/8191594910489949189/files/1855662503386903587`
>
> **Architecture & API Sources:** [`../docs/02-architecture/ERD.md`](../docs/02-architecture/ERD.md), [`../openapi/cinema-api.yaml`](../openapi/cinema-api.yaml). Note: `docs/02-architecture/DECISIONS.md` was not present in the workspace; historical decisions D-04..D-18 are referenced via `ERD.md` and `openapi/cinema-api.yaml`.

---

## 1. Proposed D-08 Revision — Mandatory Authenticated Booking

> **New Business Decision (Proposed D-08 Revision):** **"Authenticated booking required before seat hold and payment."**

- **Supersedes (for new customer UI flow):** Prior D-08 guest-checkout flow (`Khách vãng lai` + `X-Guest-Session` / `X-Guest-Booking-Token`). Historical D-08 records, existing database columns (`guest_token_hash`), migrations, and past guest booking records **must be preserved** and not silently deleted.
- **New Customer Flow Rules:**
  1. Visitors (signed out) can browse movies, showtimes, and inspect/locally select seats on Seat Selection.
  2. **Authentication is REQUIRED** before submitting a seat-hold request (`POST /seat-holds`).
  3. **Checkout is accessible ONLY to authenticated users.**
  4. **Payment (`POST /payments`) is available ONLY to authenticated users.**
  5. Confirmed tickets belong to the authenticated account (`core.bookings.user_id` -> `core.users.id`).
  6. **Vé của tôi (My Tickets)** displays the authenticated user's bookings.

---

## 2. Authentication Gate & Checkout Access Control

- **Flow:** **Movie Detail (`eeead3928401440e9d6077ac443e41c0`) → Seat Selection (`35db8dbb7f1c4a8bbd169d7146dd98c6`) → [Auth Gate on `Tiếp tục`] → Checkout (`732d29ea6b514b1e8ae3343618d56f35`) → Booking Result**
- **On clicking `Tiếp tục` in Seat Selection:**
  - **If NOT authenticated:** Redirect to Login / Register; temporarily preserve intended movie/showtime/seat context; **do NOT** reserve seats or start the 5-minute countdown. After successful login, restore selection context where possible, **refresh and revalidate seat availability**, and require a successful backend `POST /seat-holds` before entering Checkout.
  - **If authenticated:** Validate seat selection, call `POST /seat-holds`, and navigate to Checkout only after a successful hold response.
- **Checkout Route Guard & Session Expiry:**
  - Never render an actionable payment form when unauthenticated; redirect to Login with a safe return destination, and never expose another user's booking details.
  - If the auth session expires during Checkout, disable `Thanh toán`, preserve only safe non-sensitive state, prompt re-authentication, and re-verify the authoritative hold status after login.
  - Authentication must be enforced by the backend (`bearerAuth`), never inferred solely from a client-side flag.

---

## 3. Approved Layout Anatomy (`1440px`)

- **Viewport & Container:** `1440px` desktop target, `max-w-7xl` (`1280px`) centered container, `px-6` (`24px`) horizontal padding, `overflow-x: hidden` / zero horizontal overflow.
- **Top-to-Bottom Structure:**
  1. **Shared Espresso Header** (`72px`, `#261305`, `CINEMAHUB`, `Phim` active with `2px` `#F4B057` underline, search input, `Vé của tôi`, compact authenticated control `Tài khoản` with `person` icon).
  2. **Page Heading (`pt-8`, `mb-8`):**
     - Back link: `← Quay lại chọn ghế`
     - `<h1>` `Thanh toán` (`Be Vietnam Pro`, `32px / 700 / 40px`, `#261305`)
     - Subtitle: `Kiểm tra thông tin đặt vé, chọn bắp nước tùy chọn và xác nhận thanh toán.`
  3. **Two-Column Workspace (`lg:grid-cols-12`, `gap-8`, `pb-16`):**
     - **Left (`lg:col-span-8`) — Primary Checkout Workflow:**
       1. `Thông tin tài khoản` (authenticated account details; guest/member tabs removed)
       2. `Bắp nước (tùy chọn)` (compact optional concessions list with `- / qty / +` and line subtotal)
       3. `Phương thức thanh toán` (`Thanh toán mô phỏng` card)
     - **Right (`lg:col-span-4`) — Sticky Booking Summary (`Tóm tắt đặt vé`):**
       - Illustrative Seat-Hold status banner
       - Movie, cinema, auditorium, date & time recap
       - Selected seats (`D5, D6 (2 ghế)`)
       - Ticket subtotal (`190.000 ₫`) + Concessions subtotal (`0 ₫`) + Grand total (`190.000 ₫`)
       - Server-authoritative pricing note & full-width `Thanh toán` CTA (`44px`)
  4. **Shared Espresso Footer** (`#261305`, `0px` gap below `<main>`).

---

## 4. Design Tokens & Illustrative Booking Context

- **Brand Palette:** `#FFF9F3` primary canvas, `#261305` Header/Footer/primary text, `#B85200` primary CTA (`Thanh toán`) + `#FFF9F3` bold (`700`) text (`4.73:1` WCAG AA), `#D56301` brand accent, `#F4B057` secondary accent, `#E5D2BC` (provisional light border token). Zero gradients, glassmorphism, neon/glow, or promotional hero banners.
- **Illustrative Booking Context (Mock Data):**
  - **Movie:** `Mai` (`C18`, `2D Phụ đề`) | **Cinema:** `CINEMAHUB Nguyễn Du — Phòng 01` | **Showtime:** `03/12/2026 • 17:15`
  - **Selected Seats:** `D5, D6` (**2 physical seats**) | **Unit Price:** `95.000 ₫` | **Ticket Subtotal:** `190.000 ₫`

---

## 5. Account Information Section (`Thông tin tài khoản`)

- **Heading & Copy:** `Thông tin tài khoản` — *"Thông tin vé sẽ được liên kết với tài khoản của bạn."* (All guest-only copy and `Khách vãng lai` / `Tài khoản thành viên` tabs removed.)
- **Fields:**
  - `Họ và tên *` (`account-name`): Prefilled from user profile when available (`Nguyễn Văn A` illustrative), editable (`1–120` chars).
  - `Email *` (`account-email`): Prefilled from authenticated account (`thanhvien@example.com` illustrative), **read-only** identity display; verification status must reflect actual `users.verified_at` (do not imply verified status without actual verification).
  - `Số điện thoại (tùy chọn)` (`account-phone`): Optional (`maxLength: 30`), neutral empty input when absent; never mandatory.
- **Security:** Never expose JWTs, refresh tokens, or sensitive account identifiers in the UI.

---

## 6. Concessions, Pricing & Simulated Payment

- **Concessions (`Bắp nước (tùy chọn)`):** `Bắp rang` (`55.000 ₫`), `Nước ngọt` (`35.000 ₫`), `Combo bắp + nước` (`80.000 ₫`); default quantity `0`; optional (`0 ₫` allowed); accessible `-`/`+` controls (`0–20`); backend `GET /concessions` & `POST /bookings` remain authoritative.
- **Pricing:** Integer VND only (`190.000 ₫`, `0 ₫`), zero decimals, no arbitrary fees/taxes; backend determines final `total_vnd`.
- **Payment Method (`Thanh toán mô phỏng`):** Maps to `POST /payments` (`method: "mock"`). Explicitly states demo flow only — no real charge, no bank card fields, no real QR bank instructions.

---

## 7. Five-Minute Seat Hold & Payment States

- **Hold Lifecycle (300s):** Created by backend (`POST /seat-holds`) **before** Checkout loads. Never resets to `5:00` on page load or refresh. Static UI displays an illustrative banner only (no fake live countdown).
- **Documented States:** `Hold valid`, `Hold approaching expiry`, `Hold expired` (disable `Thanh toán`, return to Seat Selection), `Session expired` (disable `Thanh toán`, reauthenticate, recheck hold), `Payment processing` (idempotency guard), `Payment success` (navigate to Booking Result only after backend confirmation), `Payment failure` (recheck hold before retry), `Unknown payment outcome` (query authoritative status, avoid duplicate payments).
- **`Thanh toán` CTA Enablement:** Enabled only when authenticated, required account/contact fields valid, hold active & unexpired, server-confirmed price valid, and payment not processing.

---

## 8. Database & API Impact Assessment (Proposed D-08 Revision)

| Component | Current Contract (`ERD.md` / `cinema-api.yaml`) | Required Backend Change (DO NOT modify in this task) |
|---|---|---|
| `POST /seat-holds` | Allows `bearerAuth` OR `guestSession` (`X-Guest-Session`) | **Requires update:** Enforce `bearerAuth` only for new customer seat holds; deprecate `guestSession` for hold creation. |
| `POST /seat-holds/{holdId}/confirm` | Allows `bearerAuth` OR `guestSession` | **Requires update:** Enforce `bearerAuth` (or internal service JWT). |
| `POST /bookings` | Allows `bearerAuth` OR `guestSession`; `core.bookings` uses owner XOR (`user_id` or `guest_token_hash`) | **Requires update:** Require `bearerAuth` and bind `core.bookings.user_id` for new bookings; **preserve** `guest_token_hash` column & historical records. |
| `POST /payments` | Allows `bearerAuth` OR `guestSession` | **Requires update:** Require `bearerAuth` and verify `booking.user_id === auth.userId`. |
| `GET /concessions`, `GET /tickets/{ticketId}` | `GET /concessions` public; `GET /tickets/{ticketId}` owner/guest token | Keep `GET /concessions` public; restrict new ticket lookups to authenticated owner (`user_id`). |
| Historical Guest Data | `core.bookings.guest_token_hash`, `X-Guest-Booking-Token` | **Preserve** schema columns, migrations, and existing guest booking records for backward compatibility / audit. |
