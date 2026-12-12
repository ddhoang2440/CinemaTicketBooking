# CINEMAHUB — Verify Email Specification (Customer Desktop 1440px)

> Version: 1.1 (Verify Email V1.1 — Visual Consistency & Brand Color Correction) | Scope: Customer-facing Verify Email (`Xác thực email`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md)
>
> **Authoritative Stitch Screen:** `projects/8191594910489949189/screens/7996500c323f4985bf94cc69799d89ab` (`CINEMAHUB — Verify Email V1 — Desktop 1440`)
> - **Stitch Thumbnail Screenshot (initial generation — STALE):** `projects/8191594910489949189/files/df66dcef445e4c3586aa76a25395dd0e` (`2560 × 2048` — still displays pre-update Material-3 colors because `update_screen` only updates `html_code`)
> - **Saved HTML (V1.1 verified in-place update):** `projects/8191594910489949189/files/15969373087391655945`

---

## 1. Verification Mechanism (Runtime API)

- **Mechanism:** One-time 6-digit email verification code (`POST /auth/verify-email` accepts `{ verificationCode }`), stored as a keyed hash in `core.email_verifications` and valid for 15 minutes.
- **Resend:** `POST /auth/resend-verification` accepts `{ email }`, replaces any outstanding code, and returns a generic response that does not reveal whether the account exists or needs verification. Requests share the authentication rate limit.

---

## 2. Layout & Shared Design Tokens (`1440px`)

- **Shared Header & Footer (Signed-Out):** Identical to Login V1 & Register V1 (`#261305` Espresso, `72px` header, outline `Đăng nhập`, `#FFF9F3` Cream canvas, `pageH = 900px`, `gapBeforeFooter = 0px`).
- **Centered Card (`448px`):**
  - Mail icon badge (`w-14 h-14`, `#FFF2E2` fill, `#F4B057` accent).
  - `<h1>` `Xác thực email` (`Be Vietnam Pro`, `32px / 700 / 40px`, `#261305`).
  - Supporting text: `Chúng tôi đã gửi hướng dẫn xác thực đến email bạn đăng ký.`
  - Info callout: `Kiểm tra hộp thư đến hoặc thư mục Spam, sau đó nhập mã xác thực gồm 6 chữ số.`
  - Primary CTA: `Quay lại đăng nhập` (`44px`, `#B85200` fill, `#FFF9F3` bold text, `4.73:1` WCAG AA).
  - Secondary action: `Gửi lại email xác thực` (understated outline button).

---

## 3. Documented UI States & Booking Return Flow

- **Primary Static Visualization:** `Verification pending` (check inbox / spam).
- **Additional States (documented for React implementation):**
  - `Email resent` (generic confirmation; the previous code is invalidated).
  - `Verification successful` (after `POST /auth/verify-email` returns `200`, guide user to Login `afdbcd256f8947c1ab8199431f92e6ee` — do **not** skip authentication since `/auth/verify-email` does not issue an `accessToken`).
  - `Code expired` / `Invalid code` (clear error + prompt resend or re-login).
  - `Rate-limited resend` (`429`) & `Network/server error`.
- **Booking Return Context:** Preserve safe internal return context from Register; after verification + Login, return to Seat Selection, refresh live seat availability, and require `POST /seat-holds` before Checkout.

---

## 4. Responsive, Accessibility & Acceptance Criteria

- **Responsive & Accessibility:** Matches Login V1 & Register V1 (`448px` card, single-column `390px` mobile, `44px+` buttons, status messages not conveyed by color alone).
- **Mockup Limitations:** Static Stitch HTML only; OTP submission and resend behavior are implemented by the application API and frontend.

