# CINEMAHUB — Homepage Specification (Customer Desktop 1440px)

> Version: 2.4 (Commercial Refined V3.4) | Scope: Customer-facing Homepage only (`1440px` desktop-first) | Authoritative Global Rules: [`../CINEMAHUB_DESIGN_RULES.md`](../CINEMAHUB_DESIGN_RULES.md) v1.7
>
> This document defines the **layout and component specification for the Customer Homepage only**. Other pages (Movie Listing, Movie Detail, Seat Map, Checkout, Admin, Staff) must inherit global tokens from `CINEMAHUB_DESIGN_RULES.md`, **not** this Homepage composition.

---

## 1. Page Canvas & Structural Order

- **Target desktop viewport:** `1440px` (`max-w-[1280px]` content container, `24px` horizontal padding).
- **Primary page canvas:** Cream `#FFF9F3` (`rgb(255, 249, 243)`) with Espresso `#261305` typography.
- **Typography:** `Be Vietnam Pro` only (`12px` minimum label size; zero single-line title clipping).
- **Icons:** Lucide React (`16/18/20/24px`, `1.75–2px` stroke; Stitch mockups match visually).
- **Strict bans:** Zero gradients (including poster/hero overlays), zero glassmorphism, zero glow/drop-shadow stacks, zero decorative diagonal stripes, zero unrequested marketing/testimonial/loyalty sections.

### Exact Top-to-Bottom Section Order

1. **Espresso Navigation Header** (`#261305`)
2. **Cream-dominant Featured Hero** (`#FFF9F3` canvas — left film info + right wide horizontal backdrop placeholder)
3. **Horizontal Espresso Quick Booking Bar** (`#261305`, directly below Hero)
4. **Phim đang chiếu (Now Showing)** — `CommercialSectionHeader` + 6 equal `MovieCard`s on Cream
5. **Phim sắp chiếu (Coming Soon)** — `CommercialSectionHeader` + 6 equal `MovieCard`s on Cream (identical `MovieCard` dimensions and layout)
6. **Compact Espresso Footer** (`#261305`)

---

## 2. Image Placeholder Policy (Homepage Initial Design)

Per `CINEMAHUB_DESIGN_RULES.md` §7, **initial Stitch Homepage designs MUST use labeled layout placeholders, never real, downloaded, or AI-generated movie artwork, and never broken image URLs**.

Every placeholder frame must display:
1. **Image role** (e.g., `Hero Backdrop`, `Movie Poster`, `Coming Soon Thumbnail`)
2. **Aspect ratio** (`2:3` for posters/thumbnails; wide horizontal frame for Hero)
3. **Reference sizing** (e.g., `100%` of grid column width at `2:3` aspect ratio for all `MovieCard` posters in both Now Showing and Coming Soon — **no fixed `180px` or `96px` poster widths**; wide horizontal frame for Hero visual)
4. **Movie title** inside or clearly bound to the frame, with verified metadata kept intact outside the frame.

Never stretch a `2:3` portrait poster into the Hero horizontal frame. Verified production posters replace **only** the placeholder regions after layout approval.

---

## 3. Section-by-Section Specification

### 3.1 Espresso Navigation Header
- **Surface & height:** Full-width `#261305` Espresso, `72px` height, `1px` bottom border (`#4A2B13` provisional).
- **Positioning (`sticky` vs `fixed` — pending final approval):**
  - **Recommended: `sticky top-0`** — keeps the header in normal document flow (no `pt-[72px]` main-content offset needed, no overlap with Hero/anchor targets, cleaner responsive drawer stacking). *Drawback:* requires avoiding `overflow: hidden` on ancestor containers (use `overflow-x: clip` instead).
  - *Alternative (`fixed top-0`):* stays pinned regardless of ancestor overflow, but requires synchronized `pt-[72px]` compensation on `<main>` and risks covering anchor scroll targets.
- **Left cluster (`gap: 32px`):**
  - Canonical `BrandLogo` (or labeled proposal pending approval; never duplicated wordmarks).
  - Primary nav (`gap: 8px`, `whitespace-nowrap`): `Phim` (active state with `2px` Amber `#F4B057` bottom underline), `Rạp chiếu`, `Lịch chiếu`, `Tra cứu vé`.
- **Right cluster (`gap: 16px`):**
  - Search input (`208px` width, `40px` height, Cream `#FFF1E1` fill, `Search` icon, placeholder `Tìm tên phim...`).
  - `Vé của tôi` text link (`UserRound` icon, `40px` height).
  - `Đăng nhập` understated outline button (`1px` Cream/40% border, `40px` height, `whitespace-nowrap shrink-0`, adequate min-width so `Đăng nhập` stays on **one single line**, never a competing filled Orange CTA, and **never** add a redundant circular avatar/login icon next to it).
- **Responsive behavior:** Below `1024px`, search input collapses into a mobile/compact trigger; below `768px`, nav links collapse into a `Menu` drawer (mobile layout deferred until instructed).

### 3.2 Featured Hero (Cream-dominant V3)
- **Surface & proportions:** **Cream `#FFF9F3` canvas** (`py-8`, `32px` top/bottom padding) inside the `1280px` 12-column grid (`gap: 32px`, `items-center`). Replaces the superseded full-width Espresso Hero band.
- **Important constraint:** Do **not** impose a fixed `16:9` aspect ratio on the entire Hero container. Maintain balanced desktop height (`~340–400px`) with intentional whitespace, clean rectangular regions, no oversized empty Espresso background, no diagonal separator, no slanted image mask, and no CSS gradient overlays.
- **Left column (5 cols, film info):**
  - Eyebrow label: `PHIM NỔI BẬT` (`12px` semibold, `#9A4600` provisional `5.82:1` or `#261305` on Cream — never low-contrast `#F4B057` text on `#FFF1E1`).
  - Title: Featured movie title matching Card 1 of *Phim đang chiếu* (`Mai`, `40px / 48px` bold, `#261305`).
  - Metadata line: `C18 • 131 phút • 2D • Khởi chiếu 10/02/2026` (`14px`, `#5C4433` provisional `8.12:1` on Cream — no internal QA labels).
  - Synopsis: `Câu chuyện về Mai — người phụ nữ gần 40 tuổi làm nghề massage, tình cờ gặp Dương — chàng trai trẻ đào hoa. Tình yêu đến mang theo những vết thương quá khứ.` (max `448px` width, `15px / 24px`, `#261305`).
  - Actions (`mt-6`, `gap: 24px`): One primary filled CTA `Chọn suất chiếu` (`#B85200` `button.primary.bg`, `#FFF9F3` bold text `4.73:1` WCAG AA, `44px` height, `8px` radius — prototype-only demonstration of the booking journey) + secondary `Xem chi tiết →` (`#261305` bold, hover `#9A4600` provisional).
- **Right column (7 cols, image placeholder):**
  - Wide horizontal backdrop placeholder frame (`w-full`, `min-h-[300px] lg:h-[340px]`, `rounded-lg`, clean rectangular geometry, `#F2DFCA` provisional placeholder surface, `1px` `#E5D2BC` provisional border, zero slanted mask, zero CSS gradient overlay) labeled: `HERO BACKDROP — WIDE HORIZONTAL FRAME` and `Mai`.
- **Responsive behavior:** Stacks vertically (`1 column`) below `1024px` with film info above the horizontal backdrop placeholder.

### 3.3 Horizontal Espresso Quick Booking Bar
- **Placement:** Directly below the Hero (`mt-8`, `32px` top margin), centered inside `1280px` container on Cream `#FFF9F3`.
- **Surface:** `#261305` Espresso card (`rounded-lg`, `p-5` / `20px` padding, `1px` `#4A2B13` provisional border).
- **Controls (12-column horizontal row, `gap: 12px`, `44px` control height, visible labels above each field):**
  1. Label `Phim` (`3 cols`) | Placeholder `Chọn phim` (enabled initially; populated strictly from verified active catalog; seed examples only).
  2. Label `Rạp` (`3 cols`) | Placeholder `Chọn rạp` (disabled initially; **never** put `"Chọn phim trước"` inside the field).
  3. Label `Ngày` (`2 cols`) | Placeholder `Chọn ngày` (disabled initially; **never** put `"Chọn rạp trước"` inside the field; `DD/MM/YYYY`).
  4. Label `Suất chiếu` (`2 cols`) | Placeholder `Chọn suất chiếu` (disabled initially; **never** put `"Chọn ngày trước"` inside the field; no fabricated showtimes).
  5. Primary CTA (`2 cols`): **`Chọn ghế`**, `44px` height, disabled (`aria-disabled="true"`, `cursor-not-allowed`, muted contrast — never styled as active Orange) until all 4 selections are valid.
- **Dependency & Reset Rules:** `Phim → Rạp → Ngày → Suất chiếu → Chọn ghế`. Changing `Phim` clears `Rạp`/`Ngày`/`Suất chiếu`; changing `Rạp` clears `Ngày`/`Suất chiếu`; changing `Ngày` clears `Suất chiếu`.
- **Single Contextual Helper (`12px` below controls):**
  - State 0 (initial): `Chọn phim để bắt đầu đặt vé.`
  - State 1 (movie chosen): `Tiếp theo, chọn rạp chiếu.`
  - State 2 (cinema chosen): `Chọn ngày bạn muốn xem phim.`
  - State 3 (date chosen): `Chọn suất chiếu phù hợp.`
  - State 4 (valid showtime chosen): hide guidance or show concise booking summary.
  - Empty/loading/error examples: `Phim này hiện chưa có rạp chiếu khả dụng.`, `Không có suất chiếu phù hợp với lựa chọn hiện tại.`, `Đang tải lịch chiếu...`, `Không thể tải lịch chiếu. Vui lòng thử lại.`
- **Design vs. React scope:** Stitch models the initial disabled states, accurate field placeholders, and concise contextual helper; React implements live `/api/v1/showtimes` fetching, upstream-change reset, and keyboard/ARIA announcements.
- **Responsive behavior:** Collapses from 5 horizontal columns (`md:grid-cols-12`) to a stacked 1-column form below `768px`.

### 3.4 Now Showing (`Phim đang chiếu`)
- **`CommercialSectionHeader` (V3.9 Accessible Orange Heading):** Fixed **`240px × 46px`** desktop geometry (`w-[240px] h-[46px]`, `px-6`, `#B85200` background, `#FFF9F3` `22px` `700` `Be Vietnam Pro` horizontal text — `4.73:1` WCAG AA contrast matching primary CTA buttons, no border radius, no shadow, no gradient, static `<h2>` with no pointer cursor/button hover), parallel `16px` slanted edges via `clip-path: polygon(16px 0, 100% 0, calc(100% - 16px) 100%, 0 100%)`, right-aligned `Xem tất cả →` (`14px` bold `#261305` / `#9A4600` provisional, baseline-aligned). No trailing rule, no diagonal stripes.
- **Desktop grid (`1440px`):** `6-column` layout (`lg:grid-cols-6`, `gap: 16px`, equal-height tracks `items-stretch`), `mt-6` (`24px`) below header. **V3.3 Mock Data:** Populated with 6 coherent mock records (4 seed films: `Mai`, `Lật Mặt 7: Một Điều Ước`, `Hành Tinh Cát: Phần Hai`, `Những Mảnh Ghép Cảm Xúc 2`; 2 design-only mock films: `Đào, Phở và Piano`, `Cám`). Production implementation replaces mock records with live backend inventory. Uses the **same reusable borderless 4-track `MovieCard` component** as *Phim sắp chiếu*.
- **Shared `MovieCard` 4-track anatomy (equal height within each row via `flex flex-col h-full` — no enclosing border, no beige fill, no shadow):**
  1. **Poster Track (`2:3`):** `w-full` (`100%` of grid column width), `aspect-[2/3]`, `rounded-lg`, `#F2DFCA` provisional placeholder surface, labeled `MOVIE POSTER — 2:3` + film title.
  2. **Title Track (`mt-3`):** Full Vietnamese title (`15px / 22px` semibold, `#261305`), `min-h-[44px]` 2-line region. **Never** single-line `truncate`.
  3. **Metadata Track (`mt-1`):** `13px / 18px` (`#5C4433` provisional, `8.12:1` on Cream), consistent `min-h-[36px]` track height (`Age • Duration • Format`, e.g., `C18 • 131 phút • 2D`). No internal QA labels in customer UI.
  4. **Action Track (`mt-auto pt-2`):** Baseline-aligned across the row: **`Xem suất chiếu →`** (`13px` bold, `#9A4600` provisional `5.82:1` or `#261305`) as prototype-only visual action. **Never** render filled Burnt Orange buttons beneath MovieCards.
- **Responsive behavior:** `2 columns` (`<640px`), `3 columns` (`640–1023px`), `6 columns` (`>=1024px` / `1440px` target).

### 3.5 Coming Soon (`Phim sắp chiếu`)
- **`CommercialSectionHeader` (V3.9 Accessible Orange Heading):** **Identical** `240px × 46px` parallelogram `CommercialSectionHeader` (`#B85200` background, `#FFF9F3` `22px` `700` title `Phim sắp chiếu`, `clip-path: polygon(16px 0, 100% 0, calc(100% - 16px) 100%, 0 100%)`), right-aligned `Xem tất cả →`.
- **Desktop grid (`1440px`):** **Same `6-column` layout** (`lg:grid-cols-6`, `gap: 16px`, `items-stretch`), `mt-6` (`24px`) below header, using the **same reusable borderless 4-track `MovieCard` component** as *Phim đang chiếu*. **V3.3 Mock Data:** Populated with 6 coherent mock records (1 seed film: `Deadpool & Wolverine`; 5 design-only mock films: `Mufasa: Vua Sư Tử`, `Kính Vạn Hoa`, `Nhím Sonic 3`, `Biệt Đội Sấm Sét`, `Bí Kíp Luyện Rồng`). Production implementation replaces mock records with live backend inventory.
- **Card anatomy (identical 4 tracks to *Phim đang chiếu* — no enclosing border, no beige fill, no shadow):**
  1. **Poster Track (`2:3`):** `w-full` (`100%` of grid column width), `aspect-[2/3]`, `rounded-lg`, `#F2DFCA` provisional placeholder surface, labeled `MOVIE POSTER — 2:3` + film title.
  2. **Title Track (`mt-3`):** Full Vietnamese title (`15px / 22px` semibold, `#261305`), `min-h-[44px]` 2-line region. **Never** single-line `truncate`.
  3. **Metadata Track (`mt-1`):** `13px / 18px` (`#5C4433` provisional), consistent `min-h-[36px]` track height (`Age • Duration • Khởi chiếu: DD/MM/YYYY`, no internal QA labels).
  4. **Action Track (`mt-auto pt-2`):** **`Xem chi tiết →`** (`13px` bold, `#261305`, hover `#9A4600` provisional). **Never** render filled Burnt Orange buttons or fake booking CTAs.
- **Responsive behavior:** `2 columns` (`<640px`), `3 columns` (`640–1023px`), `6 columns` (`>=1024px` / `1440px` target).

### 3.6 Compact Espresso Footer
- **Surface:** Full-width `#261305` Espresso (`py-10` / `40px`, `1px` `#4A2B13` provisional top border).
- **Content (`max-w-[1280px]`, `flex-row` on desktop, `gap-8`):**
  - Left: `CINEMAHUB` wordmark + concise customer-facing summary (e.g., `Hệ thống đặt vé xem phim trực tuyến.`).
  - Right (`gap: 48px`): Two compact link groups — `Khám phá` (`Phim đang chiếu`, `Phim sắp chiếu`, `Rạp chiếu`) and `Hỗ trợ` (`Tra cứu vé`, `Vé của tôi`).
- **Prohibited content:** Do **not** display seed cinema locations as verified real-world coverage, no `Asia/Ho_Chi_Minh`, no DB/API identifiers, no internal implementation details, no fabricated social links, awards, or loyalty/promotional claims.

---

## 4. Accessibility & Wrapping Summary (Homepage)

- **Contrast:** All text on `#FFF9F3` >= `4.5:1` (`#261305` `17.06:1`, `#5C4433` provisional `8.63:1`, `#9A4600` provisional link `6.18:1`); Cream `#FFF9F3` text on `#B85200` primary CTA and `CommercialSectionHeader` (`4.73:1` WCAG AA).
- **Note on provisional tokens:** `#9A4600`, `#F2DFCA`, `#E5D2BC`, `#5C4433`, `#D7C4B0`, `#371E0B`, and `#4A2B13` are **provisional UI tokens** pending formal approval, not additions to the 4-color brand palette (`#FFF9F3`, `#261305`, `#D56301`, `#F4B057`).
- **Keyboard & Focus:** Every nav item, search input, Quick Booking selector, `Chọn ghế` button, `MovieCard` link, and footer link supports visible `focus-visible` ring and logical tab order (verified in React).
- **Vietnamese Diacritics & Wrapping:** `line-height` >= `1.375` on titles/body; `0` single-line `truncate` on movie titles.
- **Spacing Rhythm:** Strictly `8px`-based scale (`8 / 12 / 16 / 20 / 24 / 32 / 40 / 48px`).

---

## 5. Feature Enhancement — `HOT` Movie Badge & Interactive Highlighting (V2.5)

- **Persisted Stitch Artifact (`4ad6acf0c6df4e1b95c77822ca5d7717`):** `htmlCode.name` = `projects/8191594910489949189/files/6758911513281017154` (verified in headless Chrome `1440×900`, zero JS errors, `0px` horizontal overflow).
- **`HOT` Badge (Now Showing only, visual mock state):**
  - Applied solely to 2 eligible Now Showing cards (`Mai` and `Lật Mặt 7: Một Điều Ước`) at top-left (`top-2.5 left-2.5`) inside `.poster-frame`.
  - Accessible contrast: `#B85200` fill with `#FFF9F3` bold `12px` (`text-xs`) text (`4.73:1` WCAG AA), plus static `local_fire_department` (`14px`) icon (no animated flame, no pulsing/glowing effects).
- **Restrained Card Hover, Focus & Quick Booking Selection Sync:**
  - Hovering `.movie-card` transitions `.poster-frame` border to `#9A4600` (`180ms ease`), honoring `@media (prefers-reduced-motion: reduce)`.
  - Selecting a movie in Quick Booking (`#qb-movie`) toggles `.is-qb-selected` on the matching `.movie-card[data-movie-slug]`, applying a `#B85200` `2px` ring without layout shift.
- **Data / API Gap (`PROPOSED / UNVERIFIED`):** `docs/02-architecture/ERD.md` and `openapi/cinema-api.yaml` currently have **0 `isHot`, `trendingScore`, or recent ticket sales analytics fields/endpoints**. Production `HOT` designation must be backed by server-computed rules or admin flag.

