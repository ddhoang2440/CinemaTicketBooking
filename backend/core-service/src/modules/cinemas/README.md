# Module `cinemas` (`core-service`)

- **Phụ trách:** TV2 (Nguyễn Bá Quốc Học)
- **Schema:** `core.cinemas`

## Chức năng
Quản lý cụm rạp chiếu phim, tìm kiếm theo tên/địa chỉ, lọc theo thành phố/trạng thái, phân trang, và kiểm tra cặp tọa độ địa lý WGS-84 (`latitude`, `longitude` cùng hợp lệ hoặc cùng `NULL` — `chk_cinemas_coordinates_pair`).

## Endpoints
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/cinemas` | Public | Danh sách cụm rạp có tìm kiếm, lọc `city`/`status`, phân trang |
| `GET` | `/api/v1/cinemas/:cinemaId` | Public | Chi tiết cụm rạp |
| `GET` | `/api/v1/cinemas/:cinemaId/auditoriums` | Public | Danh sách phòng chiếu thuộc cụm rạp |
| `POST` | `/api/v1/cinemas` | `admin` | Tạo cụm rạp mới |
| `PATCH` | `/api/v1/cinemas/:cinemaId` | `admin` | Cập nhật cụm rạp và tọa độ |

## Kiểm thử
```bash
cd backend/core-service
npm run test -- tests/ca02-catalog-api.test.ts
```
