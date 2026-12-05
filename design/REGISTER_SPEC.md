# CINEMAHUB — Register Specification (Customer Desktop 1440px)

> Version: 1.1 (Register V1.1 — Visual Consistency & Brand Color Correction) | Scope: Customer-facing Register (`Tạo tài khoản`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md)
>
> **Authoritative Stitch Screen:** `projects/8191594910489949189/screens/048d8c23d95e4f3b81932bbda84ce177` (`CINEMAHUB — Register V1 — Desktop 1440`)
> - **Stitch Thumbnail Screenshot (initial generation — STALE):** `projects/8191594910489949189/files/d22678d9dd24444d8fa6119067366ddb` (`2560 × 2104` — still displays pre-update Material-3 colors because `update_screen` only updates `html_code`)
> - **Saved HTML (V1.1 verified in-place update):** `projects/8191594910489949189/files/6161356273248365345`

---

## 1. Layout & Shared Design Tokens (`1440px`)

- **Shared Header (Signed-Out):** Identical to Login V1.1 (`#261305` Espresso, `72px`, white `#FFFFFF` search input with `#261305` text, `Vé của tôi`, outline `Đăng nhập`).
- **Centered Auth Card:** `max-w-md` (`448px`) centered card (`#FFFFFF` surface, `1px` `#DEC0B1` border) and `#FFFFFF` inputs (`44px`, `1px` `#DEC0B1` border) on `#FFF9F3` Cream canvas, `pageH = 1060px`, `gapBeforeFooter = 0px`.
- **H1:** `Tạo tài khoản` (`Be Vietnam Pro`, `32px / 700 / 40px`, `#261305`), subtitle: `Đăng ký tài khoản CINEMAHUB để đặt vé và quản lý lịch sử của bạn.`
- **Primary CTA:** `Đăng ký` (`44px` height, `#B85200` background, `#FFF9F3` bold `700` text, `4.73:1` WCAG AA).
- **Secondary Link:** `Đã có tài khoản? Đăng nhập` → Login V1 (`afdbcd256f8947c1ab8199431f92e6ee`).

---

## 2. Form Fields, Validation & Scope Boundaries

- **Fields (aligned with `POST /auth/register` in `openapi/cinema-api.yaml` & `core.users` in `ERD.md`):**
  1. `Họ và tên *` (`fullName`): Required, `minLength: 1`.
  2. `Email *` (`email`): Required, `format: email`.
  3. `Mật khẩu *` (`password`): Required, **`minLength: 12`** (`Mật khẩu tối thiểu 12 ký tự.` helper text — directly from `openapi/cinema-api.yaml` line 989; no invented special-character rules), with accessible show/hide toggle.
  4. `Xác nhận mật khẩu *` (`confirm_password`): Client-side match check against `password`, with accessible show/hide toggle.
- **Explicitly Excluded:** No mandatory phone number, DOB, address, gender, membership tier, paid subscription, social login, or mandatory promotional consent.

---

## 3. Auth API Dependencies & Post-Registration Flow

- **Endpoint:** `POST /auth/register` (`openapi/cinema-api.yaml`) → returns `201` with `UserProfile` (does **not** issue `accessToken`; account starts unverified with `users.verified_at = NULL`).
- **Duplicate Email:** Handle conflict/validation response cleanly without leaking unnecessary account details in sensitive contexts.
- **Post-Registration Flow:** Navigate to Verify Email V1 (`7996500c323f4985bf94cc69799d89ab`) while safely preserving any internal booking return context (`Seat Selection` movie/showtime/seats). Never assume the newly registered user is already authenticated or holds seats.

---

## 4. Responsive, Accessibility & Acceptance Criteria

- **Responsive & Accessibility:** Matches Login V1 (`448px` card, single-column `390px` mobile, `44px+` controls, semantic `<h1>`, `aria-pressed` password toggles, inline errors not by color alone).
- **Mockup Limitations:** Static Stitch HTML only; form submission, duplicate-email error handling, and navigation to Verify Email are **UNVERIFIED** until implemented in React.

