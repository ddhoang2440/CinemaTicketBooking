# CINEMAHUB — Movie Listing Specification (Customer Desktop 1440px)

> Version: 1.2 (Sidebar + 3-Col Grid Baseline — `71d1f2d4a4204ce08ce8f89e180ec156`) | Scope: Customer-facing Movie Listing (`Danh sách phim`) only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md) v1.7
>
> **Approved Visual Baseline:** Stitch Screen `projects/8191594910489949189/screens/71d1f2d4a4204ce08ce8f89e180ec156` (`CINEMAHUB — Movie Listing (Sidebar + 3-Col Grid) — Desktop 1440`), explicitly selected by the user to supersede the earlier V1/V1.1 top-bar + 6-column layout (`04ec2aabe35b4b30bb72a37d2b830219`, `7a849396d98f4859b51fb0488174c47a`, `c449588ab76740beb14047e3af70e4df` preserved for reference).
>
> Reuses shared components from [`CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md) (Espresso Header, Borderless 4-Track `MovieCard`, Espresso Footer). Do **not** copy Homepage-only sections (Featured Hero, Quick Booking Bar) onto this page.

---

## 1. Page Purpose & User Flows

- **Primary goals:** Discover available movies, switch between `Phim đang chiếu` and `Phim sắp chiếu`, search by title, filter by genre/classification, sort by title/duration, and navigate to movie details or showtimes.
- **Core user flows:**
  1. Category switch (`Phim đang chiếu` ↔ `Phim sắp chiếu`) updates the displayed count and 3-column `MovieCard` grid.
  2. Live/interactive search (`Tìm tên phim...`) + filters (`Thể loại`, `Phân loại`, `Sắp xếp`) narrow the visible list; `Xóa bộ lọc` resets active filters/search.
  3. Clicking a card or `Xem suất chiếu →` / `Xem chi tiết →` navigates to Showtimes or Movie Detail (React implementation).

---

## 2. Desktop Layout (`1440px`)

- **Viewport & Container:** `1440px` desktop target, `max-w-[1280px]` centered container, `24px` horizontal padding (`px-6`).
- **Canvas & Palette:** Cream `#FFF9F3` (`rgb(255, 249, 243)`) primary canvas, Espresso `#261305` (`rgb(38, 19, 5)`) text/header/footer, Burnt Orange `#D56301` primary accents, Amber `#F4B057` restrained accents. Provisional tokens (`#9A4600`, `#F2DFCA`, `#E5D2BC`, `#5C4433`, `#D7C4B0`) remain pending formal approval.
- **Typography & Icons:** `Be Vietnam Pro` only (`>= 12px` labels, full Vietnamese diacritics, zero single-line title `truncate`), Lucide React visual language.

### Exact Top-to-Bottom Structure

1. **Shared Espresso Navigation Header** (`72px`, `#261305`, `CINEMAHUB`, `Phim` active with `2px` `#F4B057` underline, `Rạp chiếu`, `Lịch chiếu`, `Tra cứu vé`, search, `Vé của tôi`, outline `Đăng nhập` on 1 line).
2. **Page Heading (`pt-8 pb-6`):** on `#FFF9F3` Cream canvas:
   - `<h1>` `Danh sách phim` (`32px–36px` bold `#261305`).
   - Concise subtitle: `Khám phá những bộ phim và lựa chọn suất chiếu phù hợp.` (`15px` `#5C4433` provisional).
   - No full-screen Hero, no Quick Booking bar, no marketing/loyalty sections.
3. **Category Switcher & Result Count Bar:**
   - Accessible tab navigation (`role="tablist"`): **`Phim đang chiếu`** (default active: `#261305` bold text with `2px` `#D56301` bottom indicator) and **`Phim sắp chiếu`** (inactive: `#5C4433` medium text, hover `#261305`). Tabs must look like clean navigation tabs, **never** two competing Orange CTA buttons and **never** parallelogram `CommercialSectionHeader`s.
   - Right-aligned verified/mock result count: e.g., `6 phim đang chiếu` (`14px` semibold `#5C4433` provisional).
4. **Main Discovery Workspace (`Sidebar + 3-Column Grid`):**
   - **Left Filter Sidebar:** Vertical filter column (`Tìm tên phim`, `Thể loại`, `Phân loại`, `Sắp xếp`, `Xóa bộ lọc`) on `#FFF9F3` Cream canvas:
     - **Search (`Tìm tên phim`):** Visible label, `Search` icon, placeholder `Tìm tên phim...`, `44px` height.
     - **Genre (`Thể loại`):** Options: `Tất cả thể loại`, `Tình cảm`, `Hài`, `Hành động`, `Hoạt hình`, `Kinh dị`, `Tâm lý`.
     - **Age Classification (`Phân loại`):** Options matching established catalog/seed codes: `Tất cả`, `P`, `C13`, `C18` (do **not** mix incompatible `T13`/`T16`/`T18` codes).
     - **Sort (`Sắp xếp`):** Options: `Mặc định`, `Tên phim A–Z`, `Thời lượng tăng dần`, `Thời lượng giảm dần` (no rating-based sorting).
     - **Reset (`Xóa bộ lọc`):** Clean understated text action (`#9A4600` provisional or `#261305`).
   - **Right Movie Results Grid (`3-column` desktop grid):**
     - `3-column` desktop grid (`2 rows × 3 cards = 6 cards` for the initial dataset, `291 × 436` `2:3` poster frame at `1440px`, aligned poster/title/metadata/action baselines per row).
     - Reuses the exact **Borderless 4-Track `MovieCard`** from `HOMEPAGE_SPEC.md` (`Poster 2:3` `100%` column width labeled `MOVIE POSTER — 2:3`, `Title` `min-h-[44px]` 2-line `#261305`, `Metadata` `#5C4433`, `Action`: `Xem suất chiếu →` for Now Showing; `Xem chi tiết →` for Coming Soon).
     - *Stitch Export Note:* Stitch screen `71d1f2d4a4204ce08ce8f89e180ec156` currently exports `#FFF1E1` canvas in HTML/PNG because `DomOperationEvent` `1f1cb159` did not persist; React implementation must use `#FFF9F3`.
6. **Pagination / Load More Rule:**
   - For the initial 6-film mock dataset, **no pagination control** is rendered.
   - In React/backend integration, render numbered pagination or `Xem thêm` only when total matching records exceed the page size (e.g., `> 12` or `> 18` items).
7. **Shared Espresso Footer** (`#261305`, `CINEMAHUB`, concise service copy, `Khám phá` & `Hỗ trợ` links).

---

## 3. Mock Data Policy (Movie Listing V1)

Reuses the exact 12-film mock dataset from `HOMEPAGE_SPEC.md` v2.3:
- **Phim đang chiếu (default):** `Mai`, `Lật Mặt 7: Một Điều Ước`, `Hành Tinh Cát: Phần Hai`, `Những Mảnh Ghép Cảm Xúc 2`, `Đào, Phở và Piano`, `Cám`.
- **Phim sắp chiếu:** `Deadpool & Wolverine`, `Mufasa: Vua Sư Tử`, `Kính Vạn Hoa`, `Nhím Sonic 3`, `Biệt Đội Sấm Sét`, `Bí Kíp Luyện Rồng`.
- Prototype-only in Stitch; production categories, filters, and counts are strictly backend-authoritative.

---

## 4. Design States (Documented; Default State Rendered Initially)

1. **Default (`Phim đang chiếu`):** Active tab `Phim đang chiếu`, `6 phim đang chiếu`, 6 populated `MovieCard`s.
2. **Coming Soon selected:** Active tab `Phim sắp chiếu`, `6 phim sắp chiếu`, 6 populated `MovieCard`s with `Xem chi tiết →`.
3. **Search with results:** Filtered grid + updated count (`N phim phù hợp`).
4. **Search / Filter with no results (Empty State):** Centered Cream message (`Không tìm thấy phim phù hợp với bộ lọc hiện tại.`) + `Xóa bộ lọc` action.
5. **Active filters:** Visible selected values + enabled `Xóa bộ lọc`.
6. **Loading:** Neutral Cream `#F2DFCA` skeleton placeholders (`2:3` frames + text lines), no shimmer gradients.
7. **Data error:** Concise error banner (`Không thể tải danh sách phim. Vui lòng thử lại.`) + retry action.

---

## 5. Responsive & Accessibility Expectations

- **Responsive:** `2 columns` (`<640px`), `3 columns` (`640–1023px`), `6 columns` (`>=1024px`); filter controls wrap cleanly into 2 columns on tablet and 1 column on mobile (deferred until mobile phase).
- **Accessibility:** Logical `<h1>` → `<h2>`/`<h3>` hierarchy, visible `<label>`s on all filter inputs, `aria-selected` on category tabs, `focus-visible` rings on all controls/links, WCAG AA contrast (`>= 4.5:1`), zero clipped Vietnamese titles.

---

## 6. Acceptance Criteria & Unverified Interactions

- Authoritative Movie Listing Stitch Screen: `71d1f2d4a4204ce08ce8f89e180ec156` (Sidebar + 3-Col Grid); Homepage (`4ad6acf0c6df4e1b95c77822ca5d7717` / historical `98ae0a55142941bd938a0178e27953f7`) untouched; shared Espresso `#261305` Header/Footer & `assets/4571187958114056818` tokens preserved.
- Clear `Danh sách phim` `32px` H1 heading (no Hero, no Quick Booking bar).
- Left filter sidebar (`Tìm tên phim`, `Thể loại`, `Phân loại` `P`/`C13`/`C18`, `Sắp xếp`, `Xóa bộ lọc`) + 3-column, 2-row borderless 4-track `MovieCard` grid (`2:3` labeled placeholders, `<img>` count `0`, aligned row baselines, zero debug labels).
- Accessible 2-tab switcher (`Phim đang chiếu` active by default) + `6 phim đang chiếu` count + no fake pagination.

---

## 7. Baseline Lock & Sign-off Status

- **Approved Movie Listing Baseline:** `projects/8191594910489949189/screens/ee989aedb4874d8683fb40800fdff60e` (`CINEMAHUB — Movie Listing (Sidebar + 3-Col Grid) — Desktop 1440 (Copy)` — `html: files/8325737678911504481` with `#FFF9F3` canvas, `#261305` Header/Footer & `32px / 700 / 40px` H1; `screenshot: files/e3942ef553a24cf2992c0ddca1524d95` `#FFF9F3` rendered prior to H1 HTML update).
- **Earlier Baseline Reference:** `projects/8191594910489949189/screens/71d1f2d4a4204ce08ce8f89e180ec156` (HTML `files/2368764577025378747`, Stitch thumbnail `#FFF1E1`).
- **Visual layout (Sidebar + 3-Column, 2-Row MovieCard grid):** **APPROVED**.
- **Required production background:** `#FFF9F3` (`rgb(255, 249, 243)`).
- **Header/Footer:** `#261305` (`rgb(38, 19, 5)`).
- **Frontend implementation rule:** Must use approved Design System tokens (`assets/4571187958114056818` & `CINEMAHUB_DESIGN_RULES.md` v1.7), including `#FFF9F3` primary canvas and `Be Vietnam Pro` typography.
- **Interactive behavior:** **UNVERIFIED** — live search, genre/rating filtering, sorting, reset button, `Phim đang chiếu` ↔ `Phim sắp chiếu` tab switching, and backend showtime/detail routing remain unverified until React + backend integration.

