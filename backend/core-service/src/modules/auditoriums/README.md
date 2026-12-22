# Module `auditoriums` (`core-service`)

- **Phụ trách:** TV2 (Nguyễn Bá Quốc Học)
- **Schema:** `core.auditoriums`

## Chức năng
Quản lý phòng chiếu thuộc từng cụm rạp, kiểm tra định dạng hỗ trợ (`2D`, `3D`, `IMAX`, `4DX`), chặn trùng tên phòng trong cùng rạp (`409 CONFLICT`), và kiểm tra phạm vi cụm rạp bằng `scopeToCinema` (Manager chỉ quản lý rạp được phân công, Admin quản lý toàn hệ thống).

## Endpoints
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/cinemas/:cinemaId/auditoriums` | Public | Liệt kê phòng chiếu của rạp |
| `GET` | `/api/v1/auditoriums/:auditoriumId` | Public | Chi tiết phòng chiếu |
| `POST` | `/api/v1/auditoriums` | `manager` (đúng rạp), `admin` | Tạo phòng chiếu mới |
| `PATCH` | `/api/v1/auditoriums/:auditoriumId` | `manager` (đúng rạp), `admin` | Cập nhật phòng chiếu |

## Kiểm thử
```bash
cd backend/core-service
npm run test -- tests/ca02-catalog-api.test.ts
```
