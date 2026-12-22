# Module `movies` (`core-service`)

- **Phụ trách:** TV2 (Nguyễn Bá Quốc Học)
- **Schema:** `core.movies` (kết hợp truy vấn `core.showtimes` cho bộ lọc lịch chiếu SCRUM-43)

## Chức năng
Quản lý danh mục phim (CRUD, soft-archive `status = 'hidden'`), tìm kiếm từ khóa, gợi ý tự động autocomplete (SCRUM-53), lọc theo rạp/ngày/định dạng (`2D/3D/IMAX`)/khung giờ (SCRUM-43), lọc theo thể loại (`genre`), phân loại độ tuổi (`ageRating`), nhãn nổi bật (`isHot`), sắp xếp theo allowlist và phân trang (`pageSize <= 100`).

## Endpoints
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/movies` | Public | Danh sách phim có tìm kiếm, lọc đa tiêu chí, phân trang |
| `GET` | `/api/v1/movies/autocomplete` | Public | Gợi ý phim khi nhập `q` (ưu tiên tiền tố, loại phim ẩn) |
| `GET` | `/api/v1/movies/:movieId` | Public | Chi tiết một phim |
| `POST` | `/api/v1/movies` | `manager`, `admin` | Tạo phim mới (gồm metadata W3: `genre`, `director`, `cast`, `formats`, `isHot`, `backdropUrl`, `trailerUrl`) |
| `PATCH` | `/api/v1/movies/:movieId` | `manager`, `admin` | Cập nhật thông tin phim |
| `DELETE` | `/api/v1/movies/:movieId` | `manager`, `admin` | Ẩn phim (soft-archive `status = 'hidden'`) |

## Kiểm thử
```bash
cd backend/core-service
npm run test -- tests/ca02-catalog-api.test.ts
```
