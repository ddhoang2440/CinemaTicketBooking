# SHARED UI GUIDE — Hướng dẫn sử dụng Shared Components & Layouts (Frontend)

> Áp dụng cho cả 5 thành viên (TV1–TV5) trên `frontend/`. Tham chiếu quy chuẩn thị giác tại `CINEMAHUB_DESIGN_RULES.md`.

## 1. Quy tắc bắt buộc

- **Không tạo `<header>`, `<footer>` hay logo riêng** trong từng page hoặc feature module.
- **Màu sắc & Typography chuẩn:**
  - Canvas chính: `#FFF9F3` (`Cream`), chữ chính `#261305` (`Espresso`), Header/Footer `#261305`, CTA chính `#B85200` (hover `#9A4600`), accent `#F4B057` (`Amber`).
  - Font: `Be Vietnam Pro` (đã nạp qua `frontend/index.html` và cấu hình mặc định trong `frontend/src/styles/index.css`).
- **Tuân thủ Member-Only Booking:** Không gắn đường dẫn tra cứu vé cho guest trên Header/Footer.

## 2. Danh sách Shared Components & Layouts

| Thành phần | Đường dẫn | Dùng cho ai / Trang nào |
|---|---|---|
| `BrandLogo` | `src/components/brand/BrandLogo.tsx` | Toàn bộ nhóm — dùng khi cần hiển thị logo CINEMAHUB (`variant="on-dark" \| "on-light"`) |
| `Header` | `src/components/layout/Header.tsx` | Được gắn sẵn trong `MainLayout`; tự động nhận trạng thái đăng nhập từ `AuthContext` và active route từ `useLocation()` |
| `Footer` | `src/components/layout/Footer.tsx` | Được gắn sẵn trong `MainLayout` (3 cột + copyright) và `AuthLayout`/`BookingLayout` (`compact`) |
| `MainLayout` | `src/components/layout/MainLayout.tsx` | TV1 (`Profile`), TV2 (`Movies`, `Cinemas`), TV3 (`Showtimes`), TV4 (`My Tickets`, `Ticket Detail`) |
| `AuthLayout` | `src/components/layout/AuthLayout.tsx` | TV1 (`Login`, `Register`, `Verify Email`, `Forgot/Reset Password`) |
| `BookingLayout` | `src/components/layout/BookingLayout.tsx` | TV3 (`Seat Selection`), TV4 (`Checkout`, `Booking Result`) — hỗ trợ `currentStep`, `holdCountdownText`, `backTo` |
| `AdminLayout` | `src/components/layout/AdminLayout.tsx` | TV2 (`Admin Movies/Cinemas`), TV3 (`Admin Showtimes`), TV5 (`Staff Check-in`, `Manager Reports`) |
| `useAuth` / `AuthProvider` | `src/lib/auth/AuthContext.tsx` | TV1 cập nhật session khi login/logout (`setSessionUser`, `logout`); các TV khác đọc `user` |

## 3. Cách gắn vào Router (`src/app/router/index.tsx`)

Mỗi thành viên chỉ cần thay thế `<FeaturePendingPage ... />` bằng page component thật trong `src/features/<module>/` dưới đúng nhánh Layout tương ứng (`MainLayout`, `AuthLayout`, `BookingLayout`, `AdminLayout`).

---

## 4. Shared Admin Design System (`src/components/admin/`)

Áp dụng thống nhất cho toàn bộ màn hình quản trị dưới `AdminLayout` (khởi đầu chuẩn hóa từ `/admin/showtimes`). Tham chiếu `CINEMAHUB_DESIGN_RULES.md` (mục Customer vs Admin vs Staff).

### 4.1 Color Tokens & Typography (`tokens.ts`)

| Token / Mục đích | Giá trị | Ghi chú |
|---|---|---|
| Canvas (`ADMIN_COLORS.canvas`) | `#F8F9FA` | Nền vùng nội dung chính |
| Surface (`ADMIN_COLORS.surface`) | `#FFFFFF` | Thẻ thống kê, bảng, filter, drawer |
| Sidebar (`ADMIN_COLORS.sidebar`) | `#20252B` | Thanh điều hướng cố định `220px` trên desktop |
| Active Nav (`ADMIN_COLORS.sidebarActive`) | `#343B43` | Mục đang chọn trên sidebar |
| Primary Text (`ADMIN_COLORS.textPrimary`) | `#1F2933` | Tiêu đề, nội dung chính |
| Secondary Text (`ADMIN_COLORS.textSecondary`) | `#697586` | Nhãn phụ, mô tả, metadata |
| Border (`ADMIN_COLORS.border`) | `#E5E7EB` | Viền card, input, table |
| Brand Accent (`ADMIN_COLORS.accent`) | `#A65D42` | Nút hành động chính (`hover: #8F4F37`) |

- **Typography:** Font `Be Vietnam Pro`, heading trang `24px` semibold, tiêu đề bảng/drawer `16–18px` semibold, nội dung bảng `14px`, metadata `12–13px`, số liệu dùng `tabular-nums`.
- **Class chuẩn có sẵn:** `ADMIN_FIELD_CLASS` (input/select `h-10`), `ADMIN_BTN_PRIMARY_CLASS`, `ADMIN_BTN_SECONDARY_CLASS`, `ADMIN_BTN_COMPACT_CLASS` (nút thao tác trong bảng `h-8`).

### 4.2 Danh sách Shared Admin Components (`@/components/admin`)

| Component | Trách nhiệm | Ghi chú sử dụng |
|---|---|---|
| `AdminPageHeader` | Tiêu đề trang, mô tả ngắn, slot nút hành động chính | Đặt đầu trang; chỉ truyền `action` khi role được phép |
| `AdminStatCard` | Thẻ thống kê gọn (`label`, `value`, `hint`, `icon`) | Chỉ hiển thị số liệu thật từ backend, không tự bịa metric |
| `AdminStatusBadge` | Pill trạng thái ngữ nghĩa (`neutral`, `success`, `warning`, `info`, `danger`) | Luôn đi kèm nhãn tiếng Việt rõ ràng |
| `AdminTableShell` | Khung bảng dữ liệu: skeleton tải lần đầu, làm mờ khi refresh (`isRefreshing`), trạng thái rỗng, phân trang theo `meta`, và slot `mobileCards` | Dùng `desktopTable` cho `md+` và `mobileCards` cho `< md` |
| `AdminDrawer` | Ngăn kéo trượt bên phải (`role="dialog"`, phím `Escape`, sticky header/footer, hỗ trợ `onSubmit`) | Dùng cho Tạo / Sửa / Cấu hình ngay trên trang, không tách route mới |
| `AdminConfirmDialog` | Hộp thoại xác nhận (`role="alertdialog"`, `tone="neutral" \| "danger"`) | Bắt buộc cho thao tác đổi trạng thái hoặc hủy dữ liệu |
| `AdminToast` | Thông báo nổi góc dưới phải (`fixed bottom-5 right-5`) | Không đẩy bố cục trang khi xuất hiện/biến mất |

### 4.3 Quy chuẩn Responsive & Chống giựt giao diện

- **Desktop (`1280px`, `1440px`, `1920px`):** Sidebar cố định `220px`, nội dung `max-w-[1440px]`, bảng hiển thị đầy đủ các cột và nút thao tác không bị cắt ngang.
- **Tablet & Mobile (`< 1024px` / `< 768px`):** Sidebar thu gọn thành drawer; `AdminTableShell` tự chuyển từ `<table>` sang `mobileCards` để không phát sinh tràn ngang toàn trang.
- **Stability:** `html { scrollbar-gutter: stable; }` giữ cố định độ rộng viewport khi chuyển giữa trang ngắn và trang dài; dùng `isRefreshing` thay vì unmount bảng khi lọc/phân trang.

