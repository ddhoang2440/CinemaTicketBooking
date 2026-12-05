# CINEMAHUB — Design Rules

> Version: 1.7 (Commercial Refined V3.4 — Global Color Correction) | Scope: Google Stitch + Antigravity | Status: Six visual decisions + V3.4 `#FFF9F3` primary canvas approved; official logo, provisional neutral tokens, and production posters pending
>
> This file is the **global design system** source of truth. Read it **before every design-generation or design-to-code task**. Earlier cool-dark/red-charcoal/crimson, v1.0 Espresso-first drafts, and superseded V1/V2/V3.0/V3.1 rules are **OBSOLETE** and must not be reused. Homepage-specific desktop layout rules live separately in [`design/HOMEPAGE_SPEC.md`](design/HOMEPAGE_SPEC.md) so other screens are not forced into homepage templates. Confirmed business and security rules remain authoritative.
>
> **User-approved direction:** Commercial Cinema — Refined; Cream-first background with selected Espresso regions; Be Vietnam Pro; MovieCard text actions; Espresso header; role-adapted Customer/Admin/Staff interfaces. These six decisions are locked unless the user explicitly changes them.

## 1. Product and scope

CINEMAHUB is a Vietnamese cinema ticket booking web application. The target users are customers, cinema staff, and administrators. Start with **desktop at 1440px**; do not create tablet/mobile until instructed. Improve and reuse the existing Stitch project; do not create an unrelated project. Design usable UI, not a generic promotion page or SaaS dashboard. All visible UI text must be natural Vietnamese.

### Priority and conflict resolution

1. Confirmed product/business rules and actual backend contracts.
2. User's latest explicit requests.
3. This `CINEMAHUB_DESIGN_RULES.md` document.
4. Existing approved brand assets and screens (except superseded colors).
5. External inspiration (never authoritative).

If conflicts remain, explain them instead of inventing specifications. Do not claim a screen works or is tested based only on a visual mockup.

## 2. Approved design direction and color system

### Direction: Commercial Cinema — Refined V3.3 (APPROVED)

CINEMAHUB must feel like a credible Vietnamese cinema ticketing product: commercially effective, easy to navigate, confident and restrained. Prioritize authentic movie visuals, useful showtimes, clear booking actions, precise alignment and deliberate typography. It is **not** a decorative retro café website, generic e-commerce landing page, flashy cinema advertisement or SaaS dashboard.

**Approved brand palette** (the four HEX codes sampled from the user's supplied image):

| Token | HEX | Semantic usage |
| --- | --- | --- |
| `color.cream` | `#FFF9F3` | **Primary canvas** (`rgb(255, 249, 243)`) for customer-facing pages; light content regions (supersedes `#FFF1E1`) |
| `color.amber` | `#F4B057` | Rare secondary accents, not a default surface or button |
| `color.orange` | `#D56301` | Brand accent, text accents & `CommercialSectionHeader` (for filled primary CTAs with `#FFF9F3` text, use `button.primary.bg` `#B85200` for WCAG AA `4.73:1`) |
| `color.espresso` | `#261305` | **Main header**, primary text on Cream, footer and selected dark sections |

### Required surface distribution

- **Customer pages are Cream-first**. Main body background defaults to `#FFF9F3` (`rgb(255, 249, 243)`).
- The customer header is **Espresso** `#261305` (`rgb(38, 19, 5)`), with high-contrast Cream (`#FFF9F3` / `#FFF1E1`) navigation text. Never use Material-3 `#372F25` for Header or Footer.
- Espresso is also appropriate for footer and deliberately chosen high-contrast film sections, **not** as the default page background.
- Do not alternately stack Cream and Espresso bands simply to make the page look interesting. A dark section must serve a clear content/interaction purpose.
- Do not use all four brand colors with equal visual weight. Burnt Orange should remain immediately recognizable as an action color; Amber is used sparingly.
- Preserve authentic movie poster imagery and its natural colors (including colors outside the UI palette) **once verified assets are integrated**; during initial UI design, follow the Image Placeholder Policy in Section 7.

### Supporting neutrals and semantic colors

The four colors above are the **approved brand palette**, not a complete set of UI-state tokens. Light-surface variants, field surfaces, borders, subdued text, hover/focus/disabled states and semantic success/error/warning states may be needed. **Do not invent arbitrary values silently.** Define the smallest necessary supporting tokens, include their exact HEX values, test contrast against the actual surface, and report additions for approval before treating them as permanent design tokens.

- Use Espresso text on Cream surfaces as the default.
- Use Cream text on Espresso surfaces.
- **Primary CTA text on Orange-filled buttons (V3.7 Global Decision):** Use **Cream `#FFF9F3`** (`button.primary.fg`) on accessible **CTA Orange `#B85200`** (`button.primary.bg`, `4.73:1` WCAG AA pass; hover `#9A4600` = `6.18:1`). Raw `#D56301` with `#FFF9F3` is only `3.58:1` (fails WCAG AA `4.5:1` for normal `14px`/`16px` button text), so `#D56301` (`brand.orange`) is retained for brand/navigation/decorative accents while `#B85200` is the required primary CTA fill. (`CommercialSectionHeader` retains `#D56301` with `#261305` bold text `4.77:1`.)
- **Accessible text-link color on Cream (`#FFF9F3`):** Raw `#D56301` text on `#FFF9F3` is only `3.58:1` (fails WCAG AA `>= 4.5:1` for normal text). For Orange-toned text actions on Cream (`Xem suất chiếu`, `Xem tất cả`), use a **provisional UI token** (`#9A4600`, contrast `6.18:1`, pending formal approval — not an approved brand palette expansion) or bold Espresso `#261305` (`17.06:1`) with clear hover/underline/icon affordance.
- **Provisional supporting neutrals:** Any neutral surface, border, or muted-text HEX values used in specs/mockups (such as `#F2DFCA`, `#E5D2BC`, `#5C4433`, `#D7C4B0`, `#371E0B`, `#4A2B13`) are **provisional UI tokens** pending formal approval, not additions to the 4-color brand palette.
- A secondary action should be an accessible text link or understated outline/neutral control, not a second competing Orange CTA.
- Define consistent interactive states across controls (`default`, `hover`, `focus-visible`, `disabled`, `loading`, `empty`, `error`); never silently lock unapproved neutral HEX values as permanent tokens without approval.
- Real semantic statuses must use text/icon/shape as well as color.

### Strict visual bans

No gradient of any kind (including gradient poster overlays), neon/glow, glassmorphism, ornamental diagonal stripes, decorative blur blobs, warm drop-shadow stacks, excessively rounded shapes, arbitrary colored chips, repetitive nested cards or invented marketing claims. Decorative diagonal shapes are prohibited **with one narrowly scoped exception**: the approved true parallelogram `CommercialSectionHeader` (see §7). Do not introduce slanted geometry into Hero, `MovieCard`s, booking bar, buttons, or other components. The chosen Cream and Amber colors are explicitly **allowed**; the old ban on beige/cream no longer applies.

## 3. Accessibility and contrast

- Verify WCAG AA contrast for real text against its actual background (normal text target >= 4.5:1; large text >= 3:1).
- Use Espresso on Orange for ordinary primary-button text; verify contrast in the actual implemented state. Cream on Orange is not the default because its contrast is insufficient for normal-sized text.
- Test all hover, selected, disabled, active, error, success and focus-visible states.
- Provide a clear `focus-visible` ring on both Cream and Espresso surfaces (high-contrast ring + offset, never `outline: none` without a visible replacement).
- Disabled controls and CTAs must be visually distinct (`cursor-not-allowed`, reduced/muted contrast clearly signaling unavailability) and non-interactive (`disabled` / `aria-disabled="true"`).
- Primary desktop form controls and CTA buttons should use at least `40–44px` height; primary touch targets at least `44 x 44 px` when adapting to mobile later.
- Use both text/shape and color to distinguish seat statuses.
- Respect reduced motion; never flash the hold timer.

## 4. Logo and brand asset rules

- Inspect the existing project/repository for an **approved** CINEMAHUB logo first.
- Reuse a **single canonical, reusable asset or component** (`BrandLogo`) with versioned source (SVG preferred) and variants when appropriate.
- Do **not** hard-code letters or draw a separate new logo in every header/card/footer.
- Do not substitute Lucide `Clapperboard`, an emoji, or another generic icon for the brand logo.
- If no approved logo exists, create a clearly labeled **logo proposal** for review; do not silently adopt it as official.
- In customer-facing screens, never show the text `Brand Logo Proposal` or duplicated wordmarks.
- Never stretch the logo or recolor without approval. Do not turn text into raster screenshots to imitate the logo.
- In React, reference a shared `BrandLogo` component or imported logo asset. Do not inline duplicate logo code in each route.

## 5. Typography and Vietnamese language

- **Approved UI typeface: Be Vietnam Pro** for hero headings, page and section titles, movie cards, navigation, forms, buttons, Admin and Staff. Do not introduce Lora or another second display font without explicit user approval.
- Technical fallback fonts may be used only where Be Vietnam Pro is unavailable; verify full Vietnamese glyph support and report unintended fallback.
- Suggested desktop scale: hero 36–44, H1 30–36, H2 24–28, H3 18–22, body 14–16, supporting 13–14, compact labels 12–13 px.
- Line height must accommodate Vietnamese diacritics, including `ắ`, `ậ`, `ỡ`, `ự`, `đ`.
- **Movie title wrapping:** Preserve full Vietnamese movie titles. Allow up to 2 lines with consistent card alignment; do **not** apply single-line `truncate` ellipsis that clips movie titles.
- No decorative uppercase paragraphs, exaggerated tracking, ultra-small metadata (`< 12px`) or mechanically repeated AI marketing copy.
- **Context-specific booking CTA labels:**
  - Bookable `MovieCard` text action: `Xem suất chiếu`
  - Non-bookable / upcoming `MovieCard` text action: `Xem chi tiết`
  - Hero primary CTA: `Chọn suất chiếu`
  - Quick Booking / Showtime transition CTA: `Chọn ghế` (only enabled when required selections are valid; never use vague `Đặt vé ngay` on incomplete flows)
  - Other natural terms: `Phim đang chiếu`, `Phim sắp chiếu`, `Thanh toán`, `Tra cứu vé`, `Vé của tôi`.
- Copywriting should be concise, helpful, and real. No fake testimonials, fake review counts, invented cinema addresses, fabricated partner claims or loyalty program unless documented.

## 6. Iconography — Lucide React

- Official library: https://lucide.dev/icons/ ; React package: `lucide-react`.
- Use official Lucide icons, consistent 16/18/20/24 px sizes and approximately 1.75–2 px stroke width.
- Recommended mapping: `Search`, `MapPin`, `CalendarDays`, `Clock3`, `Ticket`, `Armchair`, `CreditCard`, `ScanLine`, `UserRound`, `Menu`, `ChevronDown`, `ArrowLeft`, `ArrowRight`, `CircleCheck`, `TriangleAlert`, `CircleX`.
- Icons are functional signifiers, not decoration. Avoid placing icons next to every text label.
- Never mix icon families without explicit approval. No emoji or improvised Unicode icons.
- Icon-only controls require accessible names and visible focus indication.
- Stitch mockups should visually match Lucide; actual React code should import named components from `lucide-react`, not repeat hardcoded SVG strings.

## 7. Layout, components and role-adapted design system

- Desktop-first: **1440px**, main content width about **1240–1280px**, consistent margins and column alignment. Do not design tablet/mobile until requested.
- Use a measured spacing scale `4/8/12/16/24/32/48/64` and a 12-column grid where helpful; never force the same layout template onto every page.
- Corner radii generally **4–8px**, larger only when justified by content or interaction.
- Use one canonical reusable `BrandLogo` for the header and approved variants only; no hard-coded per-screen wordmark.
- Shared foundation includes header/navigation, `CommercialSectionHeader`, `MovieCard`, search autocomplete, filters, `ShowtimeSlot`, date selector, seats and seat states, booking summary, checkout/payment status, QR ticket, dialogs, form fields, Admin tables/drawers and Staff verification states.
- Use one dominant Orange filled primary CTA in each decision area; use secondary/tertiary actions as links or understated controls. Do not make every movie card a filled-button advertisement.
- Film posters maintain a consistent **2:3** ratio. Keep copy and actions outside the poster.
- On booking screens, real-time seat/price information is server-authoritative; mockups must not misrepresent implementation.

### Initial Design Phase — Image Placeholder Policy (MANDATORY)

- During initial UI design in Google Stitch, **USE LABELED IMAGE PLACEHOLDERS, NOT REAL OR AI-GENERATED MOVIE IMAGES**.
- Do **not** automatically search, download, generate, or invent external film image URLs.
- Never render broken-image URLs or browser broken-image icons.
- Every image area must use an intentional layout frame displaying:
  - Image role (e.g., `Hero Backdrop`, `Movie Poster`, `Coming Soon Thumbnail`)
  - Exact aspect ratio (`2:3` for posters, wide banner frame for Hero)
  - Reference sizing (e.g., `2:3 • 100% column width` for `MovieCard` posters; wide horizontal frame for Hero — do not hardcode fixed `180px` or `96px` poster widths)
- Never stretch a `2:3` portrait poster into a wide Hero banner.
- Preserve all verified movie metadata (title, age rating, duration, release date/status); replace only the placeholder image regions with verified assets **after** layout approval.

### Quick Booking Dependency, Placeholders & Design vs. React Verification Scope

- Quick Booking flow must strictly follow: `Phim → Rạp → Ngày → Suất chiếu → Chọn ghế`.
- **Placeholder UX rule:** A placeholder describes the expected input value, **never** a prerequisite or error message. Labels (`Phim`, `Rạp`, `Ngày`, `Suất chiếu`) remain visible above each control, and field-specific placeholders (`Chọn phim`, `Chọn rạp`, `Chọn ngày`, `Chọn suất chiếu`) remain unchanged in both enabled and disabled states. Never put `"Chọn phim trước"`, `"Chọn rạp trước"`, `"Chọn ngày trước"`, or `"Chưa chọn đủ thông tin"` inside selector fields.
- Downstream selectors (`Rạp`, `Ngày`, `Suất chiếu`) depend on valid upstream selections; changing an upstream field must clear stale dependent values (`Phim` clears `Rạp`/`Ngày`/`Suất chiếu`; `Rạp` clears `Ngày`/`Suất chiếu`; `Ngày` clears `Suất chiếu`).
- Use **one** concise contextual helper below the booking controls distinguishing guidance (`Chọn phim để bắt đầu đặt vé.`, `Tiếp theo, chọn rạp chiếu.`, `Chọn ngày bạn muốn xem phim.`, `Chọn suất chiếu phù hợp.`), empty results (`Phim này hiện chưa có rạp chiếu khả dụng.`, `Không có suất chiếu phù hợp với lựa chọn hiện tại.`), loading (`Đang tải lịch chiếu...`), and server/validation error (`Không thể tải lịch chiếu. Vui lòng thử lại.`).
- Never fabricate cinema names, dates, or showtimes. `Chọn ghế` remains visibly disabled (never styled as an active Orange CTA) until all 4 selections are valid.
- **Static UI Design (Stitch) vs. React Implementation Verification:**
  - *Design spec / Stitch:* Models visual hierarchy, `44px` control heights, accurate field labels/placeholders, initial disabled states, and at least one concise contextual helper.
  - *React implementation (verified later):* Enforces live `/api/v1/showtimes` filtering, real-time upstream state clearing, DOM keyboard tab order, `aria-disabled` / `aria-live` announcements, and server-authoritative hold timers.

### Shared Header, Footer & Role-Adapted Layouts (Standardized)

- **Canonical BrandLogo (`frontend/src/components/brand/BrandLogo.tsx`):** Every Header, Footer, and Layout MUST reuse `<BrandLogo />`. Never substitute Material `movie` or Lucide `Film` icons for the brand mark.
- **Standard Header (`frontend/src/components/layout/Header.tsx`):**
  - `sticky top-0 z-50`, `#261305` Espresso background, `h-[72px]`, `border-b border-[#4A2B13]`, `max-w-[1280px]` inner container.
  - Primary nav (`Phim`, `Rạp chiếu`, `Lịch chiếu`) with dynamic `border-b-2 border-[#F4B057]` active underline from router pathname (never hardcoded). Omit guest `Tra cứu vé` per Member-Only Booking.
  - Responsive search (`Tìm tên phim...` on `lg:`, expandable trigger below `lg:`), auth actions (`Đăng nhập` + `Đăng ký` when unauthenticated; `Vé của tôi` + avatar dropdown `Hồ sơ cá nhân` / `Vé của tôi` / `Đăng xuất` when authenticated), and mobile `Menu` drawer (`< 768px`).
- **Standard Footer (`frontend/src/components/layout/Footer.tsx`):**
  - `#261305` Espresso, `border-t border-[#4A2B13]`, `max-w-[1280px]`, 3 columns (`BrandLogo` + description, `Khám phá`, `Hỗ trợ`), and bottom copyright bar `© 2026 CINEMAHUB`. **Do not invent fake phone numbers, emails, or social links.**
- **Four Shared Layouts:** `MainLayout` (public/member pages), `AuthLayout` (login/register/verify), `BookingLayout` (seat selection/checkout/result with stepper + hold timer), and `AdminLayout` (role-scoped sidebar for Staff/Manager/Admin). See [`docs/02-architecture/SHARED-UI-GUIDE.md`](docs/02-architecture/SHARED-UI-GUIDE.md).

### CommercialSectionHeader — Commercial Refined V3.2 (APPROVED)

- Restores the true **equal-width parallelogram** heading with parallel slanted left and right edges (replaces V3.1 one-sided trapezoid, V3.0 rounded rectangle, and V1/V2 `32px × 2px` underline).
- **Exact desktop geometry (identical for every section):**
  - Width: **`240px`** (fixed desktop width — do **not** size by text length).
  - Height: **`46px`**.
  - Left and right slant offset: **`16px`** (`clip-path: polygon(16px 0, 100% 0, calc(100% - 16px) 100%, 0 100%)`).
  - Burnt Orange `#D56301` background, Espresso `#261305` bold text (`4.77:1` WCAG AA contrast), `Be Vietnam Pro`, `22px`, `font-weight: 700`.
  - No border radius, no shadows, no gradients.
  - Text stays completely horizontal (never use `transform: skew()`) with adequate internal padding (`px-6`) so letters never touch the slanted edges.
- **Interaction semantics:** Static heading (`<h2>`), **not** a button (no pointer cursor, no click behavior, no button hover states).
- **Strict bans:** No decorative diagonal stripes, no trailing decorative rules, no generic vertical orange accent bar.
- **Alignment & CTA balance:** Right-aligned `Xem tất cả →` independent text action (`#9A4600` provisional or `#261305` on Cream), baseline-aligned with the heading and aligned to the content grid.
- Apply the exact same `240 × 46px` parallelogram `CommercialSectionHeader` to *Phim đang chiếu* and *Phim sắp chiếu*. This is the **only** component permitted to use slanted edge geometry.

### MovieCard — Text Action, Classification Eligibility & Row Alignment V3.2 (APPROVED)

- **Shared 4-track anatomy & equal geometry:** Both *Phim đang chiếu* and *Phim sắp chiếu* use the **same reusable borderless `MovieCard` component** with 4 aligned tracks: (1) `Poster` (`100%` column width, `2:3` ratio, no enclosing border, no beige fill, no shadow), (2) `Title` (`15px / 22px`, `font-weight: 600`, consistent `44px` 2-line track across each row, never single-line `truncate`), (3) `Metadata` (consistent starting vertical position & track height so missing metadata never shifts actions), and (4) `Text Action` (aligned at the bottom baseline via `mt-auto` / equal-height grid tracks).
- **Mock Data Policy for Stitch Prototyping (V3.3 APPROVED):**
  - Complete, internally consistent **mock data** is explicitly approved during Google Stitch design and prototyping to evaluate realistic full-grid layouts (e.g., 6 populated Now Showing cards and 6 populated Coming Soon cards).
  - Prioritize existing repository seed film/cinema records first; add internally consistent design-only mock records only where seed data is insufficient to fill the layout.
  - Keep all mock records internally consistent (same movie across Hero, Now Showing, and Quick Booking must share identical title, rating, duration, format, release date, and synopsis).
  - Do **not** display internal QA/debug labels (`Ví dụ dữ liệu seed`, `Chưa xác nhận lịch chiếu`, `Vị trí poster — Chưa có dữ liệu`, `Dữ liệu mẫu`, `Mock Data`, `Placeholder 5/6`) inside populated customer-facing `MovieCard`s.
  - Mock showtimes and booking CTAs (`Chọn suất chiếu`, `Xem suất chiếu →`, `Chọn ghế`) in Stitch are **prototype-only** visual demonstrations — never claim they represent live backend availability, and never connect mock showtimes to real bookings or payments. Production data remains strictly backend-authoritative.
  - For **Now Showing** mock cards, use `Xem suất chiếu →`; for **Coming Soon** mock cards, use `Xem chi tiết →`; for empty capacity slots when demonstrating unpopulated states, use neutral non-interactive placeholders (`Vị trí poster — Chưa có dữ liệu`).
- Main booking transitions can still use **filled Orange primary buttons** (`Chọn ghế`, `Tiếp tục`, `Thanh toán`) as appropriate for that step when eligibility is verified.

### Customer vs Admin vs Staff (APPROVED)

**Customer:** Cream-first, Espresso header, film imagery emphasized, restrained commercial accents, booking-first hierarchy. Use spacious but not wasteful sections.

**Admin:** Same brand palette and Be Vietnam Pro, but tighter information density, structured tables, forms, filters, validation and clear permissions. Orange is reserved for genuinely primary operations; do not copy marketing cards or hero imagery into Admin.

**Staff:** Same tokens, but prioritize fast QR checking, legible verification messages, current showtimes and direct actions. State information must be explicit, not communicated only by color. Do not create a separate unrelated identity.

Role-specific component variants may differ in density and interaction hierarchy, **not** in arbitrary fonts, brand colors, logo or icon library. Admin and Staff light/dark surface choices must be made intentionally and documented; do not assume Espresso canvas everywhere simply because the header is Espresso.

## 8. Cinema-specific business rules (must not be redesigned away)

- Seat hold duration: **300 seconds**, server-authoritative expiration.
- Maximum **8 seat IDs** per booking.
- Couple seats sold/selected as complete pairs.
- Seat state and category are separate dimensions; sold/held seats unavailable.
- Showtime scheduling must observe a **15-minute auditorium buffer**.
- Prices in **integer VND**, server-calculated; format cleanly for customers (e.g., `90.000 ₫` or `90.000 VND`) with clear breakdown.
- Customer-facing dates and times must use Vietnamese `DD/MM/YYYY` and `HH:mm` formatting. Never expose internal technical strings (`Asia/Ho_Chi_Minh`, DB table/column names, or API identifiers) in customer-facing UI or footers.
- Payment is **simulated**, not a real banking integration.
- QR ticket must appear **only after successful payment confirmation and ticket issuance**.
- Cancellation only at least **120 minutes before showtime**, with no completed check-in; refund behavior must match implemented backend.
- Do not promise loyalty points, SMS, bank linking, App Store apps, certifications, official partnerships or real-time stock unless implemented and verified.

## 9. Reference research and originality

When browsing is available, inspect current public experiences for **patterns**, not literal copying:

- Galaxy Cinema: https://www.galaxycine.vn/ — Vietnam-specific film/showtime taxonomy.
- CGV Vietnam: https://www.cgv.vn/ — cinema discovery and metadata presentation.
- Fandango: https://www.fandango.com/ — booking journey and showtime discoverability.
- MUBI: https://mubi.com/ — film editorial hierarchy and restrained presentation.
- IMDb: https://www.imdb.com/ — scannable film metadata and search.

Document which sites were actually accessible and what was learned. Do not claim research happened if browsing is unavailable. Do not copy branded imagery, proprietary UI, exact layouts, or competitor logos. Use your own composition and CINEMAHUB design system.

## 10. Anti-AI-slop acceptance criteria

Reject screens that contain:

- Generic huge landing-page hero, repeated 3-card feature rows or filler testimonials.
- Long promotional copy without task value.
- Duplicate brand logos, broken posters, mismatched card dimensions.
- Multiple competing Orange CTAs in one section; a filled CTA on every MovieCard despite the approved text-action pattern.
- A card inside a card inside a card without functional reason.
- Tiny Vietnamese labels, clipped diacritics, misaligned columns, overflowing text.
- Fake status badges and interactions that imply backend functionality not present.
- Unnecessary trendy gradients, blur/glow, decorative chips, random illustrations.
- Generic vertical accent bar on every SectionHeader, repetitive diagonal stripes, slanted geometry outside the approved `CommercialSectionHeader` exception, and dark blocks introduced merely to alternate with Cream.

Prefer thoughtful human-made composition: measured spacing, precise typography, meaningful hierarchy, concise copy, task-focused layout, consistent brand application.

## 11. Screen production process (Antigravity → Stitch MCP)

1. **Read this file in full** before designing.
2. Confirm connected Stitch MCP availability and inspect current projects/screens. If unavailable, stop tool-driven execution and report the missing connection; do not pretend it is connected.
3. Identify the target CINEMAHUB Stitch project. If none was supplied and several candidates exist, do not overwrite an unrelated project.
4. Audit existing logo, screens, assets and design system; record issues and contradictions.
5. Create/update a reusable token/component foundation using the **Cream-first Commercial Refined V3** color allocation, canonical Espresso header, `CommercialSectionHeader`, `MovieCard` text action, and labeled image placeholders.
6. **First delivery only:** Desktop homepage at 1440px per [`design/HOMEPAGE_SPEC.md`](design/HOMEPAGE_SPEC.md), plus movie listing and movie detail if asked. Do not prematurely create 30 pages or force other pages to copy Homepage-only sections.
7. Generate/edit actual Stitch screens via supported tools; do not substitute static images when editable design screens are required.
8. Read back/view the resulting screen when supported. Verify Cream-first backgrounds (including Cream-dominant Hero), Espresso header/footer, Be Vietnam Pro, Lucide icons, `CommercialSectionHeader`, equal 6-column `MovieCard`s without enclosing borders, `2:3` placeholder frames, CTA hierarchy, no gradients/diagonal masks and no broken imagery.
9. Report screens actually created/updated, what was verified, and unresolved items. Do not say "done" without tool evidence.
10. Do not overwrite source code or push changes to a repository unless separately requested.

## 12. Desktop homepage definition of done

For full layout dimensions, responsive rules, and section-by-section constraints, follow [`design/HOMEPAGE_SPEC.md`](design/HOMEPAGE_SPEC.md). High-level checklist:

- One canonical logo only (or explicitly identified pending approval).
- **Espresso header**: `Phim`, `Rạp chiếu`, `Lịch chiếu`, `Tra cứu vé`, search, `Vé của tôi`, outline `Đăng nhập`.
- **Cream-dominant Featured Hero**: wide horizontal composition on Cream `#FFF9F3` with left film metadata + `Chọn suất chiếu` CTA + `Xem chi tiết →` and right labeled wide-banner placeholder (never an oversized dark Espresso band, diagonal separator, or stretched portrait).
- Quick Booking bar directly below Hero: horizontal Espresso `#261305` bar with `Phim → Rạp → Ngày → Suất chiếu → Chọn ghế`, visible field labels, field-specific placeholders (`Chọn phim`, `Chọn rạp`, `Chọn ngày`, `Chọn suất chiếu`) preserved in disabled states, one concise contextual helper, and disabled `Chọn ghế` initially (with prototype-only mock options documented).
- Now Showing & Coming Soon both use the `240 × 46px` true parallelogram `CommercialSectionHeader` (parallel `16px` slanted edges), the same 6-column grid at `1440px`, and the same reusable borderless 4-track `MovieCard` (`100%` column width, `2:3` labeled placeholder frames, `44px` 2-line title track, consistent metadata track, `mt-auto` aligned text actions: `Xem suất chiếu →` for Now Showing, `Xem chi tiết →` for Coming Soon, populated with coherent mock data and zero internal QA labels in customer UI).
- Footer has only verified customer-facing content; no `Asia/Ho_Chi_Minh`, no invented awards or loyalty.
- Typography fully Vietnamese and readable; no horizontal overflow at 1440px.
- Cream-first canvas, Espresso header/footer, accessible Orange primary CTAs, no gradients, no glow, no broken imagery.

## 13. Handoff/report format

Always deliver a concise Vietnamese summary:

1. What was actually changed (project and screen identifiers).
2. Which design rules were verified (palette, logo, icons, typography, UX).
3. Issues remaining and items needing approval.
4. Next recommended **single** screen or step.

No fabricated links, performance claims, screenshots, assets or test results.

## 14. Decisions, unresolved items and change control (v1.7 — Commercial Refined V3.4)

### Six confirmed decisions (do not reinterpret)

1. Style: **Commercial Cinema — Refined**.
2. Background: **Cream as primary canvas; selected Espresso regions**.
3. Typeface: **Be Vietnam Pro**, with no routine second-font pairing.
4. Movie cards: **Text action**, not a filled primary button per card.
5. Customer header: **Espresso**.
6. Customer/Admin/Staff: **one design system, purpose-specific layout variants**.

### Still pending (not permission to invent)

- Approved final CINEMAHUB logo source and logo variants.
- Precise supporting neutral surfaces, border colors, focus/hover/disabled colors and semantic status token values.
- Which optional sections genuinely need an Espresso dark surface; whether Admin/Staff canvas should be predominantly light or more neutral.
- Production poster assets, verified film counts and any business-facing claims.
- Final responsive breakpoints and role-specific mobile navigation; desktop-first remains in force.

When any of these become material, create a small proposal with an example, advantages, drawbacks and accessible contrast checks; request approval before making an irreversible brand decision.

### V3.9 Change Record (Promotion Discovery & Homepage Heading Color Fix)

1. **Seat Selection (`35db8dbb7f1c4a8bbd169d7146dd98c6`, `htmlCode` `5795837795710238314`):** Added compact `Xem ưu đãi` button (`#promo-discover-btn`, `#9A4600` text) right-aligned on the `Mã khuyến mãi` header row and documented the Promotion Discovery modal/drawer interaction specification (backend-loaded promotions, name/code, discount value, conditions, expiration, eligibility status, `Sử dụng` fill action, empty/loading/invalid/expired/unavailable states, and Checkout revalidation) in `design/SEAT_SELECTION_SPEC.md`. Preserved seat grid (`74` buttons) and 5-minute hold rules unchanged.
2. **Homepage (`4ad6acf0c6df4e1b95c77822ca5d7717`, `htmlCode` `6758911513281017154`):** Updated both `CommercialSectionHeader` headings (`Phim đang chiếu`, `Phim sắp chiếu`) from `#D56301` / `#261305` to `#B85200` / `#FFF9F3` (`4.73:1` WCAG AA, matching primary CTAs since `#FFF9F3` on `#D56301` is only `3.58:1`), preserving `240×46px` parallelogram geometry, `Be Vietnam Pro` `22px/700`, and static `<h2>` semantics.

### V3.8 Change Record (Three Feature Enhancements — Promotions, Cinema Directions & Trending Interactions)

1. **Seat Selection (`35db8dbb7f1c4a8bbd169d7146dd98c6`, `htmlCode` `13751442121302029883`):** Added `Mã khuyến mãi` section (`#promo-code` with `Nhập mã ưu đãi`, secondary `Áp dụng` button `#promo-apply-btn`, inline `#promo-status`) and summary lines (`Tiền vé`, `Giảm giá`, `Tổng tạm tính`) without inventing active promo codes. **API/DB Gap (`UNVERIFIED`):** `ERD.md` & `cinema-api.yaml` have 0 promotion/voucher tables or validation endpoints.
2. **Movie Detail (`eeead3928401440e9d6077ac443e41c0`, `htmlCode` `7399172613883218837`):** Added compact cinema location row inside each showtime card (`location_on` + `Địa chỉ chi tiết: Đang cập nhật từ hệ thống`, optional `Bật vị trí để xem khoảng cách`, and `Chỉ đường` Google Maps `target="_blank"` link). **API/DB Gap (`UNVERIFIED`):** `cinemas` has `address`/`city` only; no `latitude`/`longitude` or distance API exists.
3. **Homepage (`4ad6acf0c6df4e1b95c77822ca5d7717`, `htmlCode` `9889451232917352864`):** Added restrained `HOT` badge (`bg-[#B85200] text-[#FFF9F3]`, `12px` bold, `local_fire_department` icon, static, no animated fire) on 2 Now Showing cards (`Mai`, `Lật Mặt 7: Một Điều Ước` — visual mock state) plus restrained `180ms` poster hover border (`#9A4600`), `prefers-reduced-motion: reduce`, and Quick Booking selection sync (`.is-qb-selected` `#B85200` `2px` ring). **API/DB Gap (`UNVERIFIED`):** `ERD.md` & `cinema-api.yaml` have 0 `isHot`/`trendingScore`/sales analytics fields or endpoints.

### V3.7 Change Record (Global Orange CTA Text Color Update — All 12 Screens)

1. **Neutral CTA Text `#FFF9F3` on Accessible Orange `#B85200`:** Per user decision to use Neutral `#FFF9F3` text on orange-filled CTAs across CINEMAHUB, updated `button.primary.fg` from `#261305` to `#FFF9F3` and `button.primary.bg` from `#D56301` to `#B85200` (`4.73:1` WCAG AA pass; hover `#9A4600` = `6.18:1`), since `#FFF9F3` on raw `#D56301` is only `3.58:1` (fails WCAG AA `4.5:1`). `brand.orange` (`#D56301`) remains unchanged for brand accents and `CommercialSectionHeader` (`#261305` text = `4.77:1`).
2. **All 11 Screens with Orange CTAs Updated In-Place + Design System Synced:** Updated `Homepage`, `Movie Detail` (also fixed pre-existing unclosed `<style>`/`</script>` typo), `Seat Selection` (`D5`, `D6`, `Tiếp tục`), `Checkout`, `Login`, `Register`, `Verify Email`, `Booking Result`, `My Tickets`, `Ticket Detail` (`Vé 1 — Ghế D5`), and `Profile` (`Lưu thay đổi`), plus `assets/4571187958114056818` (`CINEMAHUB — Commercial Refined V3.2`). `Movie Listing` has 0 orange-filled CTAs (outline buttons only) and required no HTML edit.

### V3.6 Change Record (Auth UI V1.1 Visual Consistency & Brand Color Correction)

1. **Cross-Screen Token Standardization:** Corrected persisted HTML inconsistencies across Login (`afdbcd256f8947c1ab8199431f92e6ee`), Register (`048d8c23d95e4f3b81932bbda84ce177`), and Verify Email (`7996500c323f4985bf94cc69799d89ab`) so all three share identical `#261305` Espresso Header (`72px`) with white `#FFFFFF` search input (`#261305` text), `#FFF9F3` Cream canvas, `#FFFFFF` `448px` card with `1px solid #DEC0B1` border, `#FFFFFF` `44px` inputs with `1px solid #DEC0B1` border, `#D56301` primary CTA with `#261305` bold (`700`) text (`44px` height), and `#261305` Espresso Footer.
2. **Stitch Thumbnail Limitation:** Verified that `stitch:update_screen` (`updateMask: ["html_code"]`) updates saved HTML in-place (`1639513780704171725`, `6161356273248365345`, `15969373087391655945`) without regenerating Stitch gallery thumbnails (`f6baaedad82a4d85bb8aff7fd3e5888b`, `d22678d9dd24444d8fa6119067366ddb`, `df66dcef445e4c3586aa76a25395dd0e`), which remain **STALE** pre-update captures; visual QA must inspect the rendered persisted HTML in headless Chrome at `1440px`.

### V3.5 / Proposed D-08 Revision Change Record (Member-Only Booking Flow & Auth UI)

1. **Authenticated Booking Required Before Seat Hold & Payment (PROPOSED):** Updated the customer booking flow so that signed-out visitors may browse movies/showtimes and locally select seats, but **authentication is required** before calling `POST /seat-holds`, entering Checkout, or initiating payment. Guest checkout (`Khách vãng lai`) is deprecated for the intended new customer UI flow; tickets belong to the authenticated account (`Vé của tôi`). Historical D-08 guest-booking rules, database columns (`guest_token_hash`), migrations, and existing records must be preserved until backend/team alignment is completed.
2. **Shared Header Auth States & Auth Screens:** Signed-out state shows the outline `Đăng nhập` button; signed-in state shows a compact `Tài khoản` control with user icon and dropdown indicator (`Hồ sơ cá nhân`, `Vé của tôi`, `Đăng xuất`). Auth specs live in [`design/LOGIN_SPEC.md`](design/LOGIN_SPEC.md), [`design/REGISTER_SPEC.md`](design/REGISTER_SPEC.md), and [`design/VERIFY_EMAIL_SPEC.md`](design/VERIFY_EMAIL_SPEC.md).

### V3.4 Change Record (Global Color Correction)

1. **Primary Canvas `#FFF9F3`:** Updated the approved primary customer-page canvas from `#FFF1E1` to `#FFF9F3` (`rgb(255, 249, 243)`) per user-supplied swatch, with verified contrast (`#261305` `17.06:1`, `#5C4433` `8.63:1`, `#9A4600` `6.18:1`).
2. **Header & Footer `#261305` Enforcement:** Explicitly prohibited Material-3 `#372F25` (`bg-inverse-surface`) substitution on Espresso Header and Footer.

### V3.3 Change Record (added on top of V3.2)

1. **User-Approved Mock Data Policy:** Permitted full 6-card mock population in both *Phim đang chiếu* and *Phim sắp chiếu* plus coherent Hero & Quick Booking prototype options during Stitch design, reusing seed records first and keeping internal QA/mock labels out of customer-facing `MovieCard`s.
2. **Prototype-Only Booking Boundaries:** Clarified that `Chọn suất chiếu`, `Xem suất chiếu →`, and Quick Booking options in Stitch are design-time UX demonstrations only, while production data remains strictly backend-authoritative.

### V3.2 Change Record (superseded V1/V2/V3.0/V3.1 rules)

1. **True Parallelogram `CommercialSectionHeader`:** Replaced V3.1 one-sided trapezoid (`polygon(0 0, 100% 0, calc(100% - 16px) 100%, 0 100%)`) with a fixed `240 × 46px` true parallelogram (`clip-path: polygon(16px 0, 100% 0, calc(100% - 16px) 100%, 0 100%)`) having equal dimensions, parallel `16px` slanted edges, horizontal `22px` `700` Espresso text, no border radius, and no button semantics.
2. **Movie Classification Eligibility:** Clarified that catalog `ACTIVE` status or past release date alone does not prove bookable future showtimes; unverified screening status must use `Xem chi tiết →` / non-bookable indicators rather than active booking CTAs.
3. **Strict `MovieCard` Alignment Tracks:** Enforced 4 aligned vertical tracks (`Poster`, `Title`, `Metadata`, `Action` via `mt-auto` / equal-height grid tracks) across every row of both Now Showing and Coming Soon.

### Change management

The latest explicit user decision takes precedence over earlier drafts. If a Stitch/Antigravity prompt asks for a conflicting prior style, **do not combine styles**: follow this v1.5 document (and [`design/HOMEPAGE_SPEC.md`](design/HOMEPAGE_SPEC.md) for the Homepage) and report the conflict. Do not claim a generated design has passed review unless it was actually inspected.
