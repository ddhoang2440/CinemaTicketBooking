# CINEMAHUB — Movie Detail Specification (Customer Desktop 1440px)

> Version: 1.1 (Movie Detail V1.1 — Final Refinement & Baseline) | Scope: Customer-facing Movie Detail (`Chi tiết phim`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md) v1.7
>
> **Authoritative Stitch Screen:** `projects/8191594910489949189/screens/eeead3928401440e9d6077ac443e41c0` (`CINEMAHUB — Movie Detail (Mai) — Desktop 1440`)
> - **Persisted HTML (V1.1):** `projects/8191594910489949189/files/3199608832426902826` (release date removed; verified at `1440px`)
> - **Stored Stitch Screenshot (V1 — stale):** `projects/8191594910489949189/files/81dd502db0a84cb1ae303f25a6c2ab36` (`update_screen` updated HTML in-place without re-rendering screenshot; still shows V1 `Khởi chiếu: 10/02/2026` which is superseded by HTML V1.1)
>
> Reuses shared components from [`CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md) (Espresso Header, `2:3` Poster Placeholder, Espresso Footer). Do **not** include Homepage-only sections (Featured Hero carousel, Quick Booking bar).

---

## 1. Page Purpose & User Flows

- **Primary goals:** Present complete, non-duplicated movie information (`Mai`), allow trailer preview only when a verified trailer URL exists, enable showtime discovery by cinema and date, and transition the customer into **Seat Selection** (`Chọn ghế`) for a chosen showtime.
- **Core user flow:**
  1. Customer arrives from Homepage or Movie Listing (`/movies/:id` or `/phim/:slug`).
  2. Reviews movie poster (`2:3`), title (`H1`), age rating (`C18`), duration (`131 phút`), format (`2D`), genre, director, cast, synopsis, and optional trailer trigger (`Xem trailer`).
  3. Selects a cinema filter (default `Tất cả rạp`) and date pill.
  4. Selects an available showtime pill (illustrative selected example: `17:15` at `CINEMAHUB Nguyễn Du`); unavailable showtimes (`22:10 (Hết suất)`) are disabled and non-interactive.
  5. Clicks primary CTA **`Chọn ghế`** (`#B85200` fill, `#FFF9F3` bold text, `4.73:1` WCAG AA) to navigate to **Seat Selection**.

---

## 2. Desktop Layout (`1440px`) & Exact Brand Tokens

- **Viewport & Container:** `1440px` desktop target, `max-w-7xl` (`1280px`) centered container, `24px` horizontal padding (`px-6`).
- **Brand Tokens (Strict):**
  - Primary canvas (`body`, `main`): `#FFF9F3` (`rgb(255, 249, 243)`)
  - Header / Footer / Booking summary bar / Primary text: `#261305` (`rgb(38, 19, 5)`)
  - Primary CTA (`Chọn ghế`): `#B85200` (`rgb(184, 82, 0)`) fill with `#FFF9F3` bold text (`4.73:1` WCAG AA, `44px` height, `8px` radius)
  - Secondary accent: `#F4B057` (Header active nav underline)
  - Supporting surfaces: `#F2DFCA` / `#E5D2BC` / `#FFFFFF` / `#5C4433` (provisional neutrals; strictly flat — zero gradients, glassmorphism, or glow)
- **Typography & Icons:** `Be Vietnam Pro` only (`>= 12px` labels, full Vietnamese diacritics), Lucide-style icons.

### Exact Top-to-Bottom Structure

1. **Shared Espresso Navigation Header** (`72px`, `#261305`, `CINEMAHUB`, `Phim` active with `2px` `#F4B057` underline, `Rạp chiếu`, `Lịch chiếu`, `Tra cứu vé`, search input, `Vé của tôi`, outline `Đăng nhập`).
2. **Breadcrumb (`pt-6`):** `Phim / Mai`
   - `Phim` is a navigation link to **Movie Listing**.
   - `Mai` is the current page indicator (non-clickable text, not a navigation link).
3. **Movie Information (`pt-6 pb-10`, 2-column layout):**
   - **Left (`280px`):** `2:3` flat poster placeholder labeled `MOVIE POSTER — 2:3` + `Mai` (`<img>` count `0` in design prototype).
   - **Right (structured metadata, zero duplication):**
     - `<h1>` `Mai` (`Be Vietnam Pro`, `36px`, `font-weight: 700`, `line-height: 44px`, `#261305`).
     - Single metadata line: `C18` badge • `131 phút` • `2D` (unverified release date removed from V1.1).
     - Structured credits: `Thể loại: Tình cảm, Tâm lý`, `Đạo diễn: Trấn Thành`, `Diễn viên: Phương Anh Đào, Tuấn Trần, Hồng Đào`.
     - Concise synopsis.
     - **Trailer button (`Xem trailer`):** Opens trailer modal/player **only when a verified trailer URL exists**; if unavailable, renders a disabled or clear placeholder state rather than a broken action.
4. **Showtime Discovery (`border-t #E5D2BC pt-8 pb-16`):**
   - `<h2>` `Lịch chiếu` (`24px`, `font-weight: 700`, `#261305`).
   - Cinema `<select>` (`Tất cả rạp`, `CINEMAHUB Nguyễn Du`, `CINEMAHUB Vincom Đồng Khởi`, `CINEMAHUB Landmark 81`) + Date selector pills.
   - **Showtime Date Handling (Production Rules):**
     - Dates must be generated dynamically in the cinema's local timezone **`Asia/Ho_Chi_Minh`**.
     - Display Vietnamese weekday and date labels (e.g., `Thứ 5 04/12`); **do not hard-code `"Hôm nay"` in React** (`Hôm nay 03/12` in Stitch is an illustrative snapshot for Dec 3, 2026 only).
     - Past dates must not be selectable.
     - Changing the selected date clears any previously selected showtime that is not valid for the new date.
   - **Showtimes grouped by Cinema:** Flat bordered cinema blocks (`CINEMAHUB Nguyễn Du`, `CINEMAHUB Vincom Đồng Khởi`) with format (`2D Phụ đề`) and showtime pills.
   - **Booking Action Bar (`#261305` Espresso strip):** Displays selected showtime summary (`Suất chiếu đã chọn: ...`) and primary CTA **`Chọn ghế`**.
5. **Shared Espresso Footer** (`#261305`, `CINEMAHUB`, `Khám phá`, `Hỗ trợ`).

---

## 3. Showtime Selection States

1. **Default:** No showtime selected; summary bar prompts the customer to choose a showtime; `Chọn ghế` CTA is **disabled** (`disabled` / `aria-disabled="true"`).
2. **Selected (illustrated in Stitch mockup: `CINEMAHUB Nguyễn Du • 17:15`):** Exactly one showtime selected with distinct active styling (`#261305` fill, `#FFF9F3` text, `#D56301` ring); summary displays cinema, date, time, and format; `Chọn ghế` CTA is **enabled**.
3. **Unavailable (`22:10 (Hết suất)`):** Visually muted, `disabled`, `cursor-not-allowed`; cannot be focused/activated by mouse or keyboard to trigger `Chọn ghế`; clearly labeled unavailable.
4. **No Showtimes (Empty State):** Helpful Cream notice (`Không có suất chiếu phù hợp cho rạp/ngày đã chọn.`) + reset filter action; zero fabricated available sessions; `Chọn ghế` **disabled**.
5. **Loading & Error States:** Accessible flat `#F2DFCA` skeleton placeholders (`2:3` poster + lines + pills, no shimmer gradients) while loading; concise error banner (`Không thể tải thông tin phim hoặc suất chiếu. Vui lòng thử lại.`) with retry action on failure. Never display all states simultaneously in the static mockup.

---

## 4. Booking Business Rules & Integration Contract

- **No Seat Reservation on Showtime Selection:** Selecting a showtime on Movie Detail does **not** reserve or lock any seat.
- **Navigation to Seat Selection:** Clicking `Chọn ghế` navigates to Seat Selection (e.g., `/booking/:showtimeId` or `/chon-ghe/:showtimeId`) with the selected `showtimeId` (plus movie/cinema/date/time context).
- **Backend Authority & Seat Hold Boundary:**
  - Actual seat availability must be fetched from the backend API on Seat Selection; never display fabricated real-time seat counts on Movie Detail.
  - The **5-minute seat hold** begins **only after a successful backend seat-hold request** for selected seat(s) in Seat Selection — never when selecting a showtime on Movie Detail.
  - **Seat limits & couple seats (enforced in Seat Selection & backend):** Maximum **8 seats** per booking; couple seats must be selected as a linked pair.
- **Mock-Data Limitations:** Movie metadata (`Mai`, `C18`, `131 phút`, `2D`, credits) and sample showtimes (`14:30`, `17:15`, `19:45`, `22:10`, `15:00`, `18:20`, `20:45`) are design-time mock records only. Interactive filtering, date switching, trailer playback, and `Chọn ghế` routing remain **UNVERIFIED** until React + backend integration.

---

## 5. Responsive & Accessibility Expectations

- **Responsive:** On tablet/mobile (deferred implementation phase), Movie Info stacks vertically (`2:3` poster above `<h1>` & metadata); date pills scroll horizontally without page overflow; cinema `<select>` spans `100%`; showtime pills wrap cleanly (`>= 44px` height); Booking Action Bar remains accessible without overlapping footer.
- **Accessibility:** Semantic `<main>`, `<h1>` (`Mai`) → `<h2>` (`Lịch chiếu`) → `<h3>` (cinema names); visible/accessible `<label>` on `<select>`; `aria-pressed` or radio-group semantics on date/showtime buttons; `disabled` / `aria-disabled="true"` on unavailable controls; visible `focus-visible` rings; WCAG AA contrast (`>= 4.5:1`).

---

## 6. Feature Enhancement — Cinema Address, Directions & Distance (V1.2)

- **Persisted Stitch Artifact (`eeead3928401440e9d6077ac443e41c0`):** `htmlCode.name` = `projects/8191594910489949189/files/7399172613883218837` (verified in headless Chrome `1440×900`, zero JS errors, `0px` horizontal overflow).
- **UI Placement:** Compact location metadata row inside each cinema's showtime card header (`CINEMAHUB Nguyễn Du`, `CINEMAHUB Vincom Đồng Khởi`), keeping the existing showtime grid and bottom `Chọn ghế` bar unchanged.
- **Elements & Copy:**
  - Location icon (`location_on`) + neutral address placeholder: `Địa chỉ chi tiết: Đang cập nhật từ hệ thống` (no fabricated street numbers).
  - Optional distance trigger (`my_location`): `Bật vị trí để xem khoảng cách` (toggles explanatory note `(Cần tọa độ rạp xác thực và quyền vị trí trình duyệt)` — never fabricates distances like `3,2 km`).
  - Secondary Google Maps link (`directions`): `Chỉ đường` (`target="_blank"`, `rel="noopener noreferrer"`), querying the cinema name until verified coordinates are available.
- **Data / API Gap (`PROPOSED / UNVERIFIED`):** `docs/02-architecture/ERD.md` (`cinemas` table) and `openapi/cinema-api.yaml` (`Cinema` schema) include `address` and `city`, but have **no `latitude`, `longitude`, or distance/routing endpoint**. Production distance calculation requires verified cinema coordinates and browser geolocation consent handling.
