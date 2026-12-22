# Feature `movies` (`frontend`)

- **Phụ trách:** TV2 (Nguyễn Bá Quốc Học)
- **Layout:** `MainLayout` (khách hàng) & `AdminLayout` (quản trị)

## Chức năng & Routes
| Route | Trang | Mô tả |
|---|---|---|
| `/movies` | `MovieListingPage` | Tab Đang chiếu/Sắp chiếu, autocomplete tiếng Việt (`SCRUM-53`), bộ lọc `SCRUM-43` (rạp, ngày, định dạng, khung giờ, thể loại, độ tuổi, sắp xếp), phân trang, đồng bộ URL params |
| `/movies/:movieId` | `MovieDetailPage` | Chi tiết phim (`genre`, `director`, `cast`, `formats`, `trailerUrl`), lọc suất chiếu 7 ngày giờ Việt Nam, link chỉ đường Google Maps ưu tiên tọa độ rạp, thanh chọn ghế |
| `/admin/movies` | `AdminMoviesPage` | Bảng quản lý danh mục phim, form Tạo/Sửa (`react-hook-form` + `zod`) gồm đầy đủ metadata W3 (`formats`, `isHot`, `backdropUrl`, `trailerUrl`, `genre`, `director`, `cast`), xác nhận ẩn phim |

## Components chính
- `MovieCard`: 4 track không viền, poster `2:3` có `loading="lazy"`, badge `HOT`, không `truncate` tên phim tiếng Việt.
- `MovieAutocompleteInput`: debounce, điều hướng bàn phím (`↑/↓/Enter/Escape`), hỗ trợ tiếng Việt có dấu và trạng thái rỗng.

## Kiểm thử
```bash
cd frontend
npm run test -- src/test/ca03-catalog-ui.test.tsx src/test/ca03-catalog-components.test.tsx
```
