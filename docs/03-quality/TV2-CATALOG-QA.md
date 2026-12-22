# TV2 — Báo cáo QA & Minh chứng Catalog / Responsive (W1–W4)

- **Thành viên:** TV2 — Nguyễn Bá Quốc Học
- **Phạm vi sở hữu:** `core-service/src/modules/{movies,cinemas,auditoriums,seats}`, `frontend/src/features/{movies,cinemas}`

## 1. Tổng hợp Task & Trạng thái

| Task | Nội dung | PR / Commit | Trạng thái |
|---|---|---|---|
| **CA-01** | 6 Knex migrations (`movies`, `cinemas`, `auditoriums`, `seat_pairs`, `seats`, `users.cinema_id` FK), seed `01_catalog.ts`, test D-15 | PR #4 (`827081d`) | Done |
| **CA-02** | CRUD/Search/Filter/Autocomplete API cho Movies, Cinemas, Auditoriums + middleware `authorize`/`scopeToCinema` + OpenAPI | PR #12 (`7b1fa6b`) | Done |
| **CA-04** | Seat map query service (`GET /api/v1/auditoriums/:id/seats`) + kiểm tra toàn vẹn cặp ghế đôi D-15 | PR #12 (`7b1fa6b`) | Done |
| **CA-03** | Frontend `/movies`, `/movies/:id`, `/cinemas`, `/admin/movies`, `/admin/cinemas`, tách route `React.lazy`, migration W3 metadata & tọa độ rạp | PR #18 (`67b5e74`) | Done |
| **W4 QA** | Bổ sung form Admin W3 & sửa rạp/tọa độ, test component/BE mở rộng, E2E responsive `360/768/1280px`, README từng module | `feature/tv2-week4-catalog-qa` | Hoàn thành |

## 2. Checklist Subtask Nghiệm thu

### SCRUM-35 — Frontend bundle ≤ 250KB gzip & ảnh lazy loading
- [x] Tách bundle theo route với `React.lazy()` + `<Suspense>` trong `frontend/src/app/router/index.tsx`.
- [x] Ảnh poster trong `MovieCard.tsx` khai báo `loading="lazy"` và khung tỉ lệ cố định `aspect-[2/3]` tránh xô lệch bố cục (CLS).
- [x] Kết quả `npm run build` (`vite build`): chunk khởi tạo đạt dưới ngưỡng `250 kB` gzip (các trang TV2 tách riêng `2.46–5.16 kB` gzip).

### SCRUM-43 — Lọc phim theo rạp, ngày, định dạng 2D/3D/IMAX, giờ
- [x] Backend: `GET /api/v1/movies` hỗ trợ `cinemaId`, `date` (`Asia/Ho_Chi_Minh`), `format` (`2D`/`3D`/`IMAX`), `timeFrom`–`timeTo`, `genre`, `isHot`, `ageRating`, `sortBy`/`sortOrder`, `page`/`pageSize <= 100`.
- [x] Frontend: thanh lọc bên trái tại `/movies` đồng bộ URL query params và nút `Xóa bộ lọc`.
- [x] Test: `backend/core-service/tests/ca02-catalog-api.test.ts` + `frontend/src/test/ca03-catalog-ui.test.tsx`.

### SCRUM-53 — Tìm phim có gợi ý khi nhập (autocomplete)
- [x] Backend: `GET /api/v1/movies/autocomplete?q=...&limit=...` ưu tiên khớp tiền tố, loại phim `hidden`/`inactive`, hỗ trợ UTF-8 tiếng Việt.
- [x] Frontend: `MovieAutocompleteInput` debounce 180ms, hỗ trợ phím `ArrowDown`/`ArrowUp`/`Enter`/`Escape`, nút xóa từ khóa và thông báo rỗng.
- [x] Test: `frontend/src/test/ca03-catalog-components.test.tsx` + `ca03-catalog-ui.test.tsx`.

## 3. Checklist Responsive `360px / 768px / 1280px`
- [x] `/movies`: `tests/e2e/catalog-responsive.spec.ts` kiểm tra 0px tràn ngang, đầy đủ label và `loading="lazy"`.
- [x] `/cinemas`: `tests/e2e/catalog-responsive.spec.ts` kiểm tra 0px tràn ngang và form tìm kiếm.
- [x] Toàn bộ label tiếng Việt, không cắt tên phim (`truncate`), dùng đúng bảng màu `CINEMAHUB_DESIGN_RULES.md`.

## 4. Lệnh Kiểm tra
```bash
# Frontend: typecheck + build + unit/component tests
cd frontend && npm run typecheck && npm run build && npm run test

# Backend: catalog migrations, API & seat map tests
cd backend/core-service && npm run test -- tests/ca02-catalog-api.test.ts tests/ca04-seatmap.test.ts tests/catalog-migrations.test.ts

# Linter toàn repo
npm run lint

# Playwright Responsive E2E (khi frontend đang chạy)
npx playwright test tests/e2e/catalog-responsive.spec.ts
```
