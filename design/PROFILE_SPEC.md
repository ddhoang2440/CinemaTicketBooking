# CINEMAHUB — Profile Specification (Customer Desktop 1440px)

> Version: 1.0 (Profile V1) | Scope: Customer-facing Profile (`Hồ sơ cá nhân`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md)
>
> **Authoritative Stitch Screen:** `projects/8191594910489949189/screens/cdc318393f764cbf9ae63ae33b2bf6c0` (`CINEMAHUB — Profile V1 — Desktop 1440`)
> - **Stitch Thumbnail Screenshot (initial generation — STALE):** `projects/8191594910489949189/files/7152fc1615a34e36938f20ed2e17c250` (displays pre-update Material-3 `#32302C` / `#FEF8F2` / `#BD5700` colors because `stitch:update_screen` only updates `html_code`)
> - **Saved HTML (verified in-place V1 brand-color & shared Header/Footer update):** `projects/8191594910489949189/files/4999880644417400501`
>
> **Architecture & API Sources:** [`../docs/02-architecture/ERD.md`](../docs/02-architecture/ERD.md), [`../openapi/cinema-api.yaml`](../openapi/cinema-api.yaml).

---

## 1. Page Layout & Design Tokens (`1440px`)

- **Viewport & Container:** `1440px` desktop target (`max-w-[1280px]` container, `px-6`, `py-10`).
- **Brand Palette:** `#FFF9F3` canvas (`body`, `main`), `#261305` Header/Footer & primary text, `#FFFFFF` card & input surface (`1px solid #DEC0B1`, `rounded-xl`), `#B85200` primary CTA (`Lưu thay đổi`, `#FFF9F3` bold `700` text, `4.73:1` WCAG AA, `44px` height), `#D56301` brand accent, `#F4B057` accent.
- **Typography & Icons:** `Be Vietnam Pro`, Lucide-style / Material Symbols Outlined. Zero gradients, neon/glow, glassmorphism, or dashboard charts/2FA/banks/devices.
- **Shared Header (Authenticated):** `#261305` (`72px`), `CINEMAHUB` logo, nav links, white `#FFFFFF` search input (`Tìm tên phim...`), `Vé của tôi`, highlighted `Tài khoản` control (dropdown items: `Hồ sơ cá nhân`, `Vé của tôi`, `Đăng xuất`). No `Đăng nhập` button.
- **Two-Column Account Layout (`lg:grid-cols-12`, `gap-8`):**
  - **Left (`lg:col-span-3`):** Compact Account Navigation (`Hồ sơ cá nhân` active, `Vé của tôi`, `Đổi mật khẩu`, divider, `Đăng xuất`).
  - **Right (`lg:col-span-9`):**
    - `<h1>` `Hồ sơ cá nhân` (`Be Vietnam Pro`, `32px / 700 / 40px`, `#261305`), subtitle `Quản lý thông tin tài khoản CINEMAHUB của bạn.`
    - Card 1: `Thông tin cá nhân` (`Họ và tên *`, read-only `Email` + verification badge, `Lưu thay đổi` + `Hủy thay đổi`).
    - Card 2: Compact `Bảo mật tài khoản` (`Đổi mật khẩu` placeholder button).
- **Shared Footer:** Synchronized with Homepage V3 (`4ad6acf0c6df4e1b95c77822ca5d7717`), `0px` gap below `<main>`.

## 2. Profile Fields, Email Verification & Validation

- **`Họ và tên *` (`fullName`):** Editable (`minLength: 1` per `PATCH /users/me`), trimmed before submit; illustrative value `Nguyễn Văn A`.
- **`Email` (`email`):** Read-only (`readOnly`, `#F8F3ED` surface) because `PATCH /users/me` does not support email changes; illustrative value `thanhvien@example.com`.
- **Phone Number (`Số điện thoại`):** **Not included** in Profile V1 because `core.users` (`ERD.md`) and `UserProfile` / `PATCH /users/me` (`openapi/cinema-api.yaml`) do **not** define a phone column or field (**UNVERIFIED**).
- **Email Verification Status:** UI displays `Đã xác thực` / `Chưa xác thực` strictly from authoritative backend state (`core.users.verified_at`). *(Note: `UserProfile` schema in `openapi/cinema-api.yaml` does not yet include `verifiedAt` — marked **UNVERIFIED**).*
- **Form States (Live Implementation):**
  - **Validation:** Reject empty/whitespace-only `fullName` with inline error message (`Vui lòng nhập họ và tên`).
  - **Unsaved Changes:** `Hủy thay đổi` resets `fullName` to last saved backend value; optional unsaved-changes guard on route leave.
  - **Saving:** Disable `Lưu thay đổi`, show loading indicator, prevent duplicate `PATCH /users/me`.
  - **Success / Failure:** Show accessible confirmation banner (`Thông tin cá nhân đã được cập nhật.`) or safe error banner without losing user input.

## 3. Password & Security (`Bảo mật tài khoản`)

- **API Audit:** `openapi/cinema-api.yaml` currently defines **no** `POST /auth/change-password` (or equivalent authenticated password-change endpoint).
- **UI Behavior:** Per design rules, `Đổi mật khẩu` is rendered as a **design-only placeholder** button/nav link in Profile V1 (**UNVERIFIED** backend dependency). No unsupported 2FA, connected banks, subscriptions, payment card storage, or device management sections are included.

## 4. Navigation & Authorization

- **Account Navigation:** `Hồ sơ cá nhân` (current), `Vé của tôi` (My Tickets), `Đổi mật khẩu` (UNVERIFIED flow), `Đăng xuất` (`POST /auth/logout`). Matches Header `Tài khoản` dropdown (`Hồ sơ cá nhân`, `Vé của tôi`, `Đăng xuất`).
- **Authentication & Ownership:** Requires valid `bearerAuth` session. Signed-out visitors redirect to Login. Backend derives user identity exclusively from verified JWT (`GET /users/me`, `PATCH /users/me`), never trusting client-supplied `userId`, and never exposing passwords, hashes, or session secrets.

## 5. Responsive, Accessibility, API/DB Dependencies & Acceptance Criteria

- **Responsive (`1440px` / `768px` / `390px`):** Left sidebar stacks above main content below `lg`; form inputs and `44px` buttons remain full-width/accessible; zero horizontal overflow; natural Footer placement.
- **Accessibility:** Semantic `<h1>`, explicit `<label for>` associations, `aria-current="page"` on active nav item, high contrast (`#261305` on `#FFF9F3` and `#FFF9F3` on `#B85200` `4.73:1`), visible focus states, status badges paired with icons/text.
- **API/DB Dependencies:**
  - **Verified:** `core.users` (`id`, `email`, `password_hash`, `full_name`, `status`, `verified_at`), `GET /users/me` (`getMe`), `PATCH /users/me` (`updateMe`, `{ fullName }`), `POST /auth/logout` (`logout`).
  - **Gaps (`UNVERIFIED`):** `POST /auth/change-password`, `UserProfile.verifiedAt`, and `phone` field on `core.users` / `UserProfile`.
- **Mock Data:** `Nguyễn Văn A`, `thanhvien@example.com` (illustrative only).
- **Acceptance Criteria:**
  1. Exactly 1 new Stitch screen (`cdc318393f764cbf9ae63ae33b2bf6c0`), 0 existing screens modified.
  2. Verified in Chrome at `1440px`: `#FFF9F3` canvas, `#261305` Header/Footer & text, `#B85200` CTA (`44px`, `#FFF9F3` `700`, `4.73:1`), `Be Vietnam Pro` `32px/700/40px` H1, `emailReadOnly: true`, `overflowX: false`, `gapBeforeFooter: 0`.
  3. Unsupported features (`phone`, `change-password`, `UserProfile.verifiedAt`) clearly marked `UNVERIFIED`.

