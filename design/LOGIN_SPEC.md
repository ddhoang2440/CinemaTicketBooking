# CINEMAHUB — Login Specification (Customer Desktop 1440px)

> Version: 1.1 (Login V1.1 — Visual Consistency & Brand Color Correction) | Scope: Customer-facing Login (`Đăng nhập`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md)
>
> **Authoritative Stitch Screen:** `projects/8191594910489949189/screens/afdbcd256f8947c1ab8199431f92e6ee` (`CINEMAHUB — Login V1 — Desktop 1440`)
> - **Stitch Thumbnail Screenshot (initial generation — STALE):** `projects/8191594910489949189/files/f6baaedad82a4d85bb8aff7fd3e5888b` (`2560 × 2048` — still displays pre-update Material-3 colors because `update_screen` only updates `html_code`)
> - **Saved HTML (V1.1 verified in-place update):** `projects/8191594910489949189/files/1639513780704171725`

---

## 1. Layout & Shared Design Tokens (`1440px`)

- **Shared Header (Signed-Out):** Espresso `#261305` (`72px`), CINEMAHUB logo, nav (`Phim`, `Rạp chiếu`, `Lịch chiếu`, `Tra cứu vé`), white search input (`#FFFFFF` background, `#261305` text, `Tìm tên phim...`), `Vé của tôi`, outline `Đăng nhập` button (no fake authenticated menu).
- **Centered Auth Card:** `max-w-md` (`448px`) centered card (`#FFFFFF` surface, `rounded-xl`, `p-8`, `1px` `#DEC0B1` border) on `#FFF9F3` Cream canvas, `pageH = 900px`, `gapBeforeFooter = 0px`.
- **H1:** `Đăng nhập` (`Be Vietnam Pro`, `32px / 700 / 40px`, `#261305`), subtitle: `Đăng nhập để tiếp tục đặt vé và quản lý vé của bạn.`
- **Primary CTA:** `Đăng nhập` (`44px` height, `#B85200` background, `#FFF9F3` bold `700` text, `4.73:1` WCAG AA).
- **Shared Footer:** Espresso `#261305`.

---

## 2. Form Fields, Validation & States

- **Fields:**
  - `Email *` (`type="email"`, `autocomplete="email"`, required, RFC email format).
  - `Mật khẩu *` (`type="password"`, `autocomplete="current-password"`, required `minLength: 1`, accessible show/hide toggle `aria-pressed` + `Hiện mật khẩu` / `Ẩn mật khẩu`).
- **Secondary Actions:** `Quên mật khẩu?` → Forgot Password (`/forgot-password`, `POST /auth/forgot-password`); after the generic confirmation, the user follows the emailed one-time link to `/reset-password`. Also show `Chưa có tài khoản? Đăng ký` → Register V1 (`048d8c23d95e4f3b81932bbda84ce177`).
- **Submission & Error States:**
  - Disable submit & prevent duplicate requests while `POST /auth/login` is in-flight.
  - Handle `401` invalid credentials (generic message without leaking email existence), unverified email (guide user to Verify Email flow if enforced by backend), `429` rate limit, network/server failure, and expired attempt.
  - Never display real credentials, JWTs (`accessToken`), or HttpOnly refresh tokens.

---

## 3. Auth API Dependencies & Booking Return Contract

- **Endpoint:** `POST /auth/login` (`openapi/cinema-api.yaml`) → `{ accessToken, expiresInSeconds: 900 }` + HttpOnly refresh cookie (`POST /auth/refresh`, `POST /auth/logout`).
- **Booking Return Flow (Proposed D-08 Revision):**
  - If arriving from Seat Selection (`35db8dbb7f1c4a8bbd169d7146dd98c6`), preserve only an **allowed internal return destination** (never arbitrary external URLs) and safe movie/showtime/seat context.
  - Pre-login selection **does NOT** reserve seats or start the 5-minute countdown.
  - After login succeeds, return to Seat Selection, **refresh live seat availability**, restore only seats still available, and require a successful backend `POST /seat-holds` before Checkout.
  - Otherwise navigate to Homepage (`4ad6acf0c6df4e1b95c77822ca5d7717`).

---

## 4. Responsive, Accessibility & Acceptance Criteria

- **Responsive:** `1440px` desktop (`448px` centered card); `~768px` tablet (`448px` centered card); `~390px` mobile (full-width single-column form with `px-4`, `44px+` touch targets, `0px` horizontal overflow).
- **Accessibility:** Semantic `<h1>`, `<label for="...">`, `*` required indicators, inline errors not by color alone, visible `focus-visible` ring, accessible password toggle.
- **Mockup Limitations:** Static Stitch HTML only; interactive login and rate-limiting are not represented in the mockup. Forgot/reset password is implemented by the application API and frontend.

