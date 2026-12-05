# CINEMAHUB — Seat Selection Specification (Customer Desktop 1440px)

> Version: 1.2 (Seat Selection V1.2 QA & In-Place Refinement) | Scope: Customer-facing Seat Selection (`Chọn ghế`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md)
>
> **Authoritative Stitch Screen:** `projects/8191594910489949189/screens/35db8dbb7f1c4a8bbd169d7146dd98c6` (`CINEMAHUB — Seat Selection (Mai) — Desktop 1440`)
> - **Stitch Thumbnail Screenshot (stale):** `projects/8191594910489949189/files/6036eb3ff978434eb78ca6ff89db21a1` (`2560 × 2568`, pre-`update_screen` snapshot; `stitch:update_screen` does not re-render stored Stitch thumbnails)
> - **Saved HTML (current, verified V1.2 in-place update):** `projects/8191594910489949189/files/16744077664736980162` (`1440px` Chrome render: `pageH = 1040px`, `gapBeforeFooter = 0px`, `pb-14 = 56px` intentional bottom padding)
>
> Reuses shared components from [`CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md) (Espresso Header, Espresso Footer, `Be Vietnam Pro`, Lucide icons). Zero gradients, glassmorphism, neon, or simulated live countdowns.

---

## 1. Page Purpose & Navigation Contract

- **Flow:** **Movie Detail (`eeead3928401440e9d6077ac443e41c0`) → Seat Selection (`35db8dbb7f1c4a8bbd169d7146dd98c6`) → [Authentication Gate on `Tiếp tục`] → Checkout (`732d29ea6b514b1e8ae3343618d56f35`)**
- **Back action:** `← Quay lại chi tiết phim` returns to Movie Detail (`/movies/:id` or `/phim/:slug`).
- **Forward action (`Tiếp tục`) & Authentication Gate (Proposed D-08 Revision):**
  - Signed-out visitors may inspect and locally select seats on Seat Selection, but **must authenticate** before a backend seat hold (`POST /seat-holds`) is created.
  - **If NOT authenticated:** Redirect to Login/Register, temporarily preserve movie/showtime/seat selection context, and **do NOT** reserve seats or start the 5-minute countdown. After successful authentication, restore context where possible, refresh/revalidate live seat availability, and require a successful backend hold before entering Checkout.
  - **If authenticated:** Validate seat selection, submit `POST /seat-holds`, and navigate to Checkout only on a successful hold response.
- **Showtime change rule:** Changing showtime invalidates and clears the current seat selection.

---

## 2. Desktop Layout Anatomy (`1440px`)

- **Viewport & Container:** `1440px` desktop target, `max-w-7xl` (`1280px`) centered container, `24px` horizontal padding (`px-6`).
- **Brand Tokens:** `#FFF9F3` primary canvas, `#261305` Header/Footer/primary text, `#B85200` primary CTA (`Tiếp tục`) & selected seat accent (with `#FFF9F3` bold text, `4.73:1` WCAG AA), `#D56301` brand accent, `#F4B057` secondary accent, `Be Vietnam Pro` typography.
- **Top-to-Bottom Structure:**
  1. **Shared Espresso Header** (`72px`, `#261305`, `CINEMAHUB`, `Phim` active with `2px` `#F4B057` underline).
  2. **Booking Context & Back Action (`pt-6 pb-6`):**
     - `← Quay lại chi tiết phim`
     - `<h1>` `Chọn ghế` (`32px / 700 / 40px`, `#261305`)
     - Illustrative context: `Mai • CINEMAHUB Nguyễn Du • 03/12/2026 • 17:15 • 2D Phụ đề • Phòng 01`
  3. **Two-Column Workspace (`lg:grid-cols-12`, `gap-8`, `pb-16`):**
     - **Left (`lg:col-span-8`) — Seat Map & Legend:** Screen bar labeled `MÀN HÌNH`, rows `A–H` with left/right row labels, center aisle between seats `5` and `6`, and 5-item legend below.
     - **Right (`lg:col-span-4`) — Booking Summary Panel:** `Tóm tắt đặt vé`, movie/cinema/room/date/time recap, selected seats, count, illustrative VND price breakdown, total in VND, 5-minute hold policy note, and full-width `Tiếp tục` CTA (`44px`).
  4. **Shared Espresso Footer** (`#261305`).

---

## 3. Mock Seat Map & Seat State Definitions

- **Rows `A–G` (Standard seats):** `10` seats per row (`1–5`, aisle gap, `6–10`).
- **Row `H` (Couple seats):** `4` linked pairs (`H1-H2`, `H3-H4`, `H5-H6`, `H7-H8`) rendered as connected 2-seat capsules with a link/couple icon.
- **All states in Stitch are illustrative design mock data (never color alone):**
  1. **Ghế trống (Available):** `#FFFFFF` fill, `1px` `#8B7265` border, `#261305` seat label; interactive button.
  2. **Ghế đang chọn (Selected — e.g., `D5`, `D6`):** `#B85200` fill, `2px` `#261305` border, `#FFF9F3` bold label (`4.73:1` WCAG AA, `aria-pressed="true"`).
  3. **Ghế đã bán (Sold — e.g., `E4`, `E5`, `F5`, `F6`, `H3–H4`):** `#E5D8C9` muted fill, `#574237` text + `✕` mark, `disabled` (`cursor-not-allowed`, non-selectable). **Couple seats retain their pair label in every state** (`✕ H3–H4`, `84 × 36px` capsule; never an anonymous `✕`-only pill).
  4. **Ghế đang giữ (Held — e.g., `C7`, `C8`):** `#FFF2E2` fill, dashed `#9A4600` border + lock/clock icon, `disabled` (`cursor-not-allowed`, non-selectable).
  5. **Ghế đôi (Couple):** Wide linked pair capsule (`2` physical seats); clicking either half toggles the complete linked pair.

---

## 4. Selection Rules & Validation

- **Maximum 8 physical seats per booking:** Attempting to exceed `8` physical seats (where a couple pair counts as `2` physical seats) blocks further selection and shows an accessible inline notice (`Tối đa 8 ghế cho mỗi đơn đặt vé.`).
- **Couple seats:** Must be selected/deselected as a complete linked pair (`H1-H2`, etc.); selecting the second half selects the full pair.
- **Unavailable seats (`Sold` / `Held` / `Inaccessible`):** Disabled at DOM/keyboard level; cannot be selected.
- **Pricing:** Displayed VND prices (`95.000 ₫` illustrative in mockup) are for UI illustration only; **actual seat prices and totals are calculated authoritatively by the backend**.

---

## 5. Booking Summary States & Five-Minute Seat Hold Lifecycle

### Booking Summary States
- **Default (0 seats selected):** `Chưa chọn ghế`, `0 ghế`, Total `0 ₫`, **`Tiếp tục` disabled**.
- **Selected (`1–8` physical seats):** Lists selected seat codes, physical seat count, price breakdown, Total in VND, **`Tiếp tục` enabled**.

### Five-Minute Seat Hold Lifecycle (Backend-Authoritative)
> **Critical Rule:** The 5-minute countdown starts **ONLY after the backend successfully creates a seat hold**. Clicking a seat in the UI must **never** start a countdown timer. Static Stitch mockups must **never** display a fake live countdown.

1. **Hold Pending:** User clicks `Tiếp tục`; CTA shows loading/disabled state while `POST /holds` (or booking hold endpoint) executes.
2. **Hold Confirmed:** Backend returns `holdId` + `expiresAt`; app navigates to Checkout where the real 5-minute countdown begins from `expiresAt`.
3. **Hold Conflict (409 / Race condition):** One or more selected seats were taken/held by another user; UI refreshes seat map from backend, clears conflicting seats, displays clear error notice, and lets user reselect.
4. **Hold Expired:** If hold expires before payment completion, selection is invalidated and user must reselect available seats.
5. **Retry / Reselect Flow:** Clear inline banner with `Tải lại sơ đồ ghế` / reselect action.

---

## 6. Empty / Loading / Error States & Accessibility

- **Loading:** Flat `#F2DFCA` seat-map grid skeleton + summary card skeleton (no shimmer gradients).
- **Empty / Closed Showtime:** Clear notice (`Suất chiếu hiện không còn ghế khả dụng hoặc đã ngừng mở bán.`) + `Quay lại chi tiết phim`.
- **Error:** Concise retry banner (`Không thể tải sơ đồ ghế. Vui lòng thử lại.`) + retry button.
- **Accessibility:** Semantic `<h1>` (`Chọn ghế`) → `<h2>` (`Tóm tắt đặt vé`); status never conveyed by color alone (uses `✕`, lock/clock icon, dashed border, `2px` ring, linked capsule); `aria-label` per seat (e.g., `Ghế D5, Trống` / `Ghế đôi H1-H2, Đã bán`); `disabled` / `aria-disabled="true"` on unavailable seats; visible `focus-visible` rings; WCAG AA contrast.

---

## 7. Responsive Behavior (Tablet & Mobile Adaptation)

- **Desktop (`>=1024px`):** 2-column layout (`8` cols Seat Map + `4` cols sticky Summary).
- **Tablet (`640–1023px`):** Seat Map full width above Booking Summary; seat map fits or scrolls horizontally inside an isolated `overflow-x-auto` container with visible row labels and zero page-level horizontal overflow.
- **Mobile (`<640px`):** Compact booking context header; horizontally scrollable seat-map wrapper with `min-w-[600px]` inside `overflow-x-auto` so seat labels (`A1–A10`, `H1-H2`) never clip or break; sticky bottom summary bar showing selected seats, total `₫`, and full-width `44px+` `Tiếp tục` CTA.

---

## 8. Feature Enhancement — Promotion Code (`Mã khuyến mãi`) & Promotion Discovery (V1.4)

- **Persisted Stitch Artifact (`35db8dbb7f1c4a8bbd169d7146dd98c6`):** `htmlCode.name` = `projects/8191594910489949189/files/5795837795710238314` (verified in headless Chrome `1440×900`, zero JS errors, `0px` horizontal overflow).
- **UI Placement:** Inside the right-hand Booking Summary panel (`Tóm tắt đặt vé`), placed between the ticket price breakdown and the final total (`Tổng tạm tính`), separated by `1px` `outline-variant/60` dividers.
- **Controls & Copy:**
  - Header row (`flex items-center justify-between`): Label `Mã khuyến mãi` (`14px` semibold) on the left + compact `#promo-discover-btn` (`Xem ưu đãi`, `12px` semibold `#9A4600`, hover `#261305` underline) aligned to the right.
  - Input `#promo-code`: `44px` height, placeholder `Nhập mã ưu đãi`.
  - Secondary outline button `#promo-apply-btn`: `44px` height, `Áp dụng` (never competes with the primary `#B85200` `Tiếp tục` CTA).
  - Inline status `#promo-status` (`role="status"`): informs the customer that promo list/validation requires backend verification (never hardcodes active promo codes or promises client-side discounts).
  - Breakdown rows: `Tiền vé: 190.000 ₫`, `Giảm giá: 0 ₫`, `Tổng tạm tính: 190.000 ₫` (updates dynamically with seat selection).
- **Promotion Discovery Modal / Drawer Interaction Specification (React scope — not an extra Stitch screen):**
  - **Trigger:** Clicking `Xem ưu đãi` (`#promo-discover-btn`) opens an accessible modal (desktop) / bottom drawer (mobile) with focus trap, `Esc` close, and `aria-labelledby`.
  - **Card Fields (backend-authoritative):**
    - Promotion name & promo code.
    - Discount value (percentage or fixed integer VND, plus max cap if applicable).
    - Minimum-order subtotal and applicable-item conditions (e.g., movie, format, cinema, day-of-week, or seat category).
    - Expiration date (`DD/MM/YYYY HH:mm`).
    - Eligibility status badge (`Đủ điều kiện`, `Chưa đạt điều kiện tối thiểu`, `Hết hạn`, `Không khả dụng`).
    - **`Sử dụng` action:** Enabled only when eligible; fills `#promo-code`, closes the modal/drawer, and triggers/allows backend validation via `Áp dụng`.
  - **Required States:** Loading (`#F2DFCA` flat skeleton), Empty (`Hiện chưa có ưu đãi khả dụng cho suất chiếu này.`), Invalid code, Expired (`Mã đã hết hạn sử dụng.`), and Unavailable/ineligible (with clear reason).
  - **Checkout Revalidation:** Frontend never computes authoritative discounts; backend must validate eligibility, calculate the discount, and **revalidate the final total at Checkout** before payment confirmation.
- **Data / API Gap (`PROPOSED / UNVERIFIED`):** `docs/02-architecture/ERD.md` and `openapi/cinema-api.yaml` currently contain **0 promotion/voucher/coupon tables, fields, or discovery/validation endpoints**. Before production implementation, backend must define promotion schema, listing endpoint (`GET /api/v1/promotions/available`), and server-authoritative validation (`POST /api/v1/promotions/validate`).
