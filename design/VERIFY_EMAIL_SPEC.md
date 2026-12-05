# CINEMAHUB — Verify Email Specification (Customer Desktop 1440px)

> Version: 1.1 (Verify Email V1.1 — Visual Consistency & Brand Color Correction) | Scope: Customer-facing Verify Email (`Xác thực email`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md)
>
> **Authoritative Stitch Screen:** `projects/8191594910489949189/screens/7996500c323f4985bf94cc69799d89ab` (`CINEMAHUB — Verify Email V1 — Desktop 1440`)
> - **Stitch Thumbnail Screenshot (initial generation — STALE):** `projects/8191594910489949189/files/df66dcef445e4c3586aa76a25395dd0e` (`2560 × 2048` — still displays pre-update Material-3 colors because `update_screen` only updates `html_code`)
> - **Saved HTML (V1.1 verified in-place update):** `projects/8191594910489949189/files/15969373087391655945`

---

## 1. Verification Mechanism (OpenAPI Contract Verified)

- **Mechanism:** **One-time email verification link / token** (`POST /auth/verify-email` accepting `{ token: string }`, backed by `core.email_verifications` `token_hash`, `expires_at`, `consumed_at`).
- **No 6-digit OTP UI:** `openapi/cinema-api.yaml` does not support OTP codes; therefore no OTP input grid is used.
- **Resend Endpoint Status:** `openapi/cinema-api.yaml` currently does **not** define a `POST /auth/resend-verification` endpoint — the `Gửi lại email xác thực` secondary control is included in the UI spec as **UNVERIFIED** pending backend endpoint support.

---

## 2. Layout & Shared Design Tokens (`1440px`)

- **Shared Header & Footer (Signed-Out):** Identical to Login V1 & Register V1 (`#261305` Espresso, `72px` header, outline `Đăng nhập`, `#FFF9F3` Cream canvas, `pageH = 900px`, `gapBeforeFooter = 0px`).
- **Centered Card (`448px`):**
  - Mail icon badge (`w-14 h-14`, `#FFF2E2` fill, `#F4B057` accent).
  - `<h1>` `Xác thực email` (`Be Vietnam Pro`, `32px / 700 / 40px`, `#261305`).
  - Supporting text: `Chúng tôi đã gửi hướng dẫn xác thực đến email bạn đăng ký.`
  - Info callout: `Vui lòng kiểm tra hộp thư đến hoặc thư mục Spam để nhấp vào liên kết xác thực một lần.`
  - Primary CTA: `Quay lại đăng nhập` (`44px`, `#B85200` fill, `#FFF9F3` bold text, `4.73:1` WCAG AA).
  - Secondary action: `Gửi lại email xác thực` (understated outline button).

---

## 3. Documented UI States & Booking Return Flow

- **Primary Static Visualization:** `Verification pending` (check inbox / spam).
- **Additional States (documented for React implementation):**
  - `Email resent` (confirmation feedback + cooldown; **UNVERIFIED** backend endpoint).
  - `Verification successful` (after `POST /auth/verify-email` returns `200`, guide user to Login `afdbcd256f8947c1ab8199431f92e6ee` — do **not** skip authentication since `/auth/verify-email` does not issue an `accessToken`).
  - `Link/token expired` / `Invalid verification link/token` (clear error + prompt resend or re-login).
  - `Rate-limited resend` (`429`) & `Network/server error`.
- **Booking Return Context:** Preserve safe internal return context from Register; after verification + Login, return to Seat Selection, refresh live seat availability, and require `POST /seat-holds` before Checkout.

---

## 4. Responsive, Accessibility & Acceptance Criteria

- **Responsive & Accessibility:** Matches Login V1 & Register V1 (`448px` card, single-column `390px` mobile, `44px+` buttons, status messages not conveyed by color alone).
- **Mockup Limitations:** Static Stitch HTML only; token consumption (`POST /auth/verify-email`) and resend verification are **UNVERIFIED** in runtime.

