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

