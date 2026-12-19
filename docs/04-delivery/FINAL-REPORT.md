# Báo Cáo Tổng Hợp Đồ Án — Cinema Ticket Booking System (OP-04 / SCRUM-46)

> Tài liệu tổng hợp kỹ thuật phục vụ nghiệm thu và xuất báo cáo PDF (mục 4.1 đề bài).

## 1. Giới thiệu & Phân công (5 thành viên — 160 giờ)

| Mã | Thành viên | Phạm vi sở hữu | Giờ dự toán |
|---|---|---|---:|
| TV1 | Nguyễn Gia Khánh | `core-service` (`auth`, `users`, `roles`), JWT/RBAC, Redis rate limit, `features/auth` | 32 |
| TV2 | Nguyễn Bá Quốc Học | `core-service` (`movies`, `cinemas`, `auditoriums`, `seats`), `features/movies`, `features/cinemas` | 32 |
| TV3 | Đào Duy Hoàng | `core-service` (`showtimes`, `pricing`, `seat-holds`), `features/showtimes`, `features/seats` | 32 |
| TV4 | Nguyễn Huy Hoàng | `core-service` (`bookings`, `concessions`, `tickets`), `payment-service`, `features/{bookings,payments,tickets}` | 32 |
| TV5 | Võ Minh Huy | `core-service` (`checkins`, `reports`), `notification-service`, `features/{checkins,reports,notifications}`, Docker/CI/E2E | 32 |

## 2. Kiến trúc hệ thống (SOA — 3 Backend Services + 1 SPA)

- **Frontend SPA:** React 19, Vite, TypeScript, React Router, TanStack Query 5, Redux Toolkit, Tailwind CSS 4, `react-hook-form` + `zod`. Tuân thủ hệ thống thiết kế `CINEMAHUB_DESIGN_RULES.md` & `SHARED-UI-GUIDE.md`.
- **Backend Services (Express 5 + Node.js 22):**
  1. `core-service` (`:4001`, schema `core`): Auth, Catalog, Showtimes, Seat Holds, Bookings, Tickets, Check-ins, Reports.
  2. `payment-service` (`:4002`, schema `payment`): Mock payment intents, HMAC-SHA256 webhooks, idempotent refunds.
  3. `notification-service` (`:4003`, schema `notification`): Email templates & non-blocking delivery tracking qua Nodemailer + Mailpit.
- **Dữ liệu & Hạ tầng:** PostgreSQL 17 (tách 3 schema `core`, `payment`, `notification`, không FK xuyên schema), Redis 7 (rate limiting), Docker Compose + GitHub Actions CI (`.github/workflows/ci.yml`).

## 3. Các quyết định kỹ thuật & bảo mật đã áp dụng

- **D-05 / D-12:** Giữ ghế nguyên tử `300s`, tối đa `8` ghế vật lý, partial unique index & `FOR UPDATE` chống đặt trùng.
- **D-09 / D-13:** Webhook thanh toán xác thực chữ ký HMAC-SHA256; giao tiếp nội bộ `/internal/*` dùng Signed Service JWT (`iss`, `aud`, `exp`, `scope`).
- **D-10:** Check-in QR chỉ hợp lệ trong cửa sổ `[-30, +30]` phút quanh `starts_at`, ràng buộc `UNIQUE(ticket_id)` chống quét lại, và kiểm tra phạm vi `cinemaId` cho Staff/Manager.
- **D-18:** Tiền tệ lưu và tính bằng số nguyên `VNĐ` (`BIGINT`); thời gian lưu `UTC` và hiển thị theo múi giờ `Asia/Ho_Chi_Minh` (`20/12/2026 19:30`).

## 4. Hướng dẫn chạy & Nghiệm thu

1. **Docker Compose (Fresh clone):**
   ```bash
   cp .env.example .env
   docker compose up -d --build
   node infrastructure/scripts/check-health.mjs
   ```
   Service `db-migrate` tự động chạy Knex migrations cho 3 schema và nạp seed tiếng Việt (`00_roles`, `01_catalog`, `02_demo_users`, `03_showtimes_demo`, `05_concessions`, `01_notification_templates`).
2. **Kiểm thử & Hiệu năng:**
   - `npm run typecheck` & `npm run lint`: Kiểm tra kiểu và quy tắc mã nguồn toàn monorepo.
   - `npm run test`: Chạy Vitest unit & integration tests.
   - `npm run test:e2e`: Chạy Playwright E2E.
   - `npm run perf:bundle`: Xác minh bundle chính frontend `<= 250 KB` gzip.
