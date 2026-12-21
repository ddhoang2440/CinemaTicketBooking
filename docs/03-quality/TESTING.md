# TESTING — Chiến lược kiểm thử và chất lượng (3-Service Architecture)

## 1. Yêu cầu gốc

- Unit: Vitest cho module, reducer/query logic, validation, giá và giữ ghế.
- API integration: Vitest + Supertest + **database thật riêng cho test** trên 3 services (`core-service`, `payment-service`, `notification-service`); tối thiểu mỗi endpoint chính có một happy path và một lỗi quyền/validation.
- Component: React Testing Library, ít nhất 2 component trọng tâm như form và seat map.
- E2E: Playwright chạy trên Docker Compose cho các luồng nghiệp vụ chính.
- Security: theo bảng mục 3.1 trong `SECURITY.md`, kết quả test đính kèm báo cáo.
- Coverage thư mục `backend/` (`services/api` theo đề) **ít nhất 60%**; CI chạy toàn bộ kiểm thử mỗi Pull Request.
- Hiệu năng: đo API bằng autocannon, UI bằng Lighthouse; kết quả thực tế ghi vào báo cáo, chưa công bố số liệu cho tới khi đo thật.

## 2. Test Pyramid và Ownership (5 Thành viên trên 3 Dịch vụ)

| Layer            | Công cụ                         | Người chịu trách nhiệm                                                                   | Phải có                                                                               |
| ---------------- | ------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Unit             | Vitest                          | Mọi TV (TV1–TV5)                                                                         | Validation, business rules, tính giá VND, kiểm tra cặp ghế đôi                        |
| API Integration  | Vitest + Supertest + PostgreSQL | TV1–TV5 trên `core-service`; TV4 trên `payment-service`; TV5 trên `notification-service` | CRUD, auth/scope, transaction giữ/phân bổ ghế, webhook HMAC, hoàn tiền, gửi thông báo |
| Component        | React Testing Library           | Mọi TV                                                                                   | Form, seat map, loading/error/empty states                                            |
| E2E              | Playwright                      | TV5 điều phối, tất cả review                                                             | 5 business flows trên Docker Compose                                                  |
| Security         | Vitest/Supertest + checklist    | TV1 điều phối                                                                            | SEC-01..15                                                                            |
| Load/Performance | autocannon, Lighthouse          | TV5 + TV3                                                                                | endpoint SLA (`<200ms` list, `<100ms` seats), bundle `≤250KB` gzip                    |

## 3. Performance Measurement Protocol

- API `GET /api/v1/movies`, `/api/v1/showtimes` (list trên `core-service`): thời gian response **<200ms**.
- API `GET /api/v1/showtimes/{id}/seats` (seat state trên `core-service`): response **<100ms**.

```bash
npx autocannon -c 20 -d 30 http://localhost:4001/api/v1/movies
npx autocannon -c 20 -d 30 http://localhost:4001/api/v1/showtimes/SHOWTIME_ID/seats
```

## 4. Coverage Gate

**Ngưỡng:** statement/line coverage trong `backend/` (`core-service`, `payment-service`, `notification-service` — tương ứng `services/api` theo đề) đạt **≥60%**.

```bash
npm run test
npm run test:coverage
npm run test:e2e
```

### Migration integration tests (BO-01)

`bo01-migrations.integration.test.ts` (core-service) và `payment-migrations.integration.test.ts` (payment-service) chạy trên PostgreSQL thật. Đặt `BO01_TEST_DATABASE_URL` (hoặc fallback `PAYMENT_TEST_DATABASE_URL` / `SH01_TEST_DATABASE_URL`) là URL của role có quyền CREATEDB (database bất kỳ), ví dụ `postgresql://cinema_user:...@localhost:5432/postgres`; mỗi suite tự tạo rồi xoá database riêng của nó. Không đặt biến này thì các suite này được skip, không fail.
Suite core cần toàn bộ migration của `core-service` (Auth, CA-01, SH-01, BO-01) áp dụng được trên database trống; nếu không, suite sẽ FAIL chứ không skip.

### Auth API integration test (ID-02)

`backend/core-service/tests/auth.api.integration.test.ts` chạy toàn bộ auth API trên PostgreSQL thật: suite tự tạo database `auth_api_*`, chạy migrations và seed role, sau đó xóa database đó khi kết thúc. Cấu hình `AUTH_TEST_DATABASE_URL` (hoặc dùng `BO01_TEST_DATABASE_URL` / `SH01_TEST_DATABASE_URL`) bằng URL của PostgreSQL role có quyền `CREATEDB`. Suite không fallback sang `DATABASE_URL`, để tránh ghi hoặc xóa dữ liệu trong database ứng dụng.

Đăng ký phát mã xác thực 6 chữ số; Core chỉ lưu HMAC hash và mã hết hạn sau 15 phút. Endpoint xác thực nhận `verificationCode`. Integration test kiểm tra các hành vi này cùng luồng register/verify/login/refresh/logout, tạo tài khoản Google mới và liên kết tài khoản Google với tài khoản hiện có trên PostgreSQL thật.

Chạy bằng `npm run test --workspace=@cinema/core-service -- tests/auth.api.integration.test.ts`. Nếu không có test database URL, suite được skip. Core API, auth service và database không bị mock; chỉ outbound HTTP tới Notification Service được stub để test không gửi email thật.

### Booking → payment → refund integration test (BO-05)

`backend/core-service/tests/bo05-booking-payment.integration.test.ts` chạy `core-service` và `payment-service` thật trong cùng một tiến trình (mỗi app một cổng ngẫu nhiên, gọi nhau qua HTTP thật) trên một database mới có migration của cả schema `core` và `payment`; không mock service nào (sự cố `payment-service` được giả lập bằng cách cho server trả `503`). Suite đi hết chuỗi giữ ghế → đặt vé → thanh toán → webhook ký HMAC → vé QR → hủy → hoàn tiền và đối chiếu trạng thái tiền và ghế ở cả hai schema:

- Cùng một webhook gửi 5 lần đồng thời chỉ được xử lý một lần; mã QR trả cho khách khớp hash lưu ở `core.tickets` (CT-07).
- Thanh toán thất bại: không phát hành vé, không giữ chỗ.
- Thanh toán đến sau khi hold hết hạn: đơn `expired`, payment `refunded` kèm refund `hold_expired_compensation`, ghế được giữ lại bởi thành viên khác (CT-08).
- Hủy vé (CT-10), kể cả khi `payment-service` tạm ngừng: đơn ở `cancellation_pending`, thử lại thì hoàn tiền đủ (`customer_cancelled`) và ghế bán lại được.
- Khách chưa đăng nhập bị từ chối (`401`) vì đặt vé là member-only (D-08 revised).

Dùng chung biến `BO01_TEST_DATABASE_URL` (không có thì suite được skip). Chạy bằng `npm run test --workspace=@cinema/core-service -- tests/bo05-booking-payment.integration.test.ts`.

## 5. ID-05 — Security, Google Login & Coverage Evidence

Google login dùng Google Identity Services ở trình duyệt và chỉ gửi `idToken` đến `POST /api/v1/auth/google`. Core xác minh chữ ký, audience, thời hạn và `email_verified` bằng `google-auth-library`; refresh token tiếp tục chỉ nằm trong cookie HttpOnly/Secure. Đặt cùng Web Client ID vào `GOOGLE_CLIENT_ID` (core-service) và `VITE_GOOGLE_CLIENT_ID` (frontend). Không cấu hình ID thì endpoint trả `503 GOOGLE_LOGIN_UNAVAILABLE` và nút Google không hiển thị. Migration `20261213000000_add_google_identity_to_users.ts` thêm `google_sub` nullable, unique; tài khoản Google mới được gán role customer.

### Security test mapping

| Tiêu chí                                                                                                                    | Kiểm thử                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Google JWT, email chưa xác minh, liên kết tài khoản và refresh hash                                                         | `backend/core-service/tests/auth.google.test.ts`                                                                                    |
| Sai thông tin đăng nhập, payload injection/XSS, CORS allowlist, CSRF, cookie refresh/logout, rate limit                     | `backend/core-service/tests/auth.contract.test.ts`                                                                                  |
| IDOR/ownership, JWT hết hạn/sai audience/refresh, service scope, chữ ký webhook, CORS, idempotency và payload injection/XSS | `backend/payment-service/tests/security.contract.test.ts`                                                                           |
| IDOR theo booking/hold/cinema và RBAC                                                                                       | `backend/core-service/tests/bo02-bookings.integration.test.ts`, `sh03-holds.integration.test.ts`, `users-staff.integration.test.ts` |
| Service JWT và validation của Notification API                                                                              | `backend/notification-service/tests/delivery.api.test.ts`                                                                           |

### Coverage run — 2026-12-13

| Service      | Statements/lines | Kết quả                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------ | ---------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Payment      |           63.52% | Đạt ngưỡng 60%; 9 passed, 44 integration tests skipped do thiếu test database URL                                                                                                                                                                                                                                                                                                                                                                                              |
| Notification |           75.27% | Đạt ngưỡng 60%; 23 passed, 5 integration tests skipped do thiếu test database URL                                                                                                                                                                                                                                                                                                                                                                                              |
| Core         |  Chưa có số liệu | Coverage run vẫn chưa xuất báo cáo: 6 test files failed, 11 failed, 167 passed, 98 skipped. Các focused auth suites và migration integration pass trên PostgreSQL thật (27 auth tests; 12 M0 tests; 23 BO-01 migration tests). Một số suite hiện còn lỗi RBAC/API 401 thay vì kết quả mong đợi, customer journey thiếu trạng thái `confirmed`, và SH-02 seat-hold assertion. Không coi coverage gate toàn backend là đã đạt cho tới khi suite hoàn tất và có báo cáo coverage. |

Chạy lại từng service bằng `npm run test:coverage --workspace=@cinema/core-service`, `npm run test:coverage --workspace=@cinema/payment-service` và `npm run test:coverage --workspace=@cinema/notification-service`. Chạy migration Google trước khi kiểm tra trên database: `npm run db:migrate:latest --workspace=@cinema/core-service`.
