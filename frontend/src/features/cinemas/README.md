# Feature `cinemas` (`frontend`)

- **Phụ trách:** TV2 (Nguyễn Bá Quốc Học)
- **Layout:** `MainLayout` (khách hàng) & `AdminLayout` (quản trị)

## Chức năng & Routes
| Route | Trang | Mô tả |
|---|---|---|
| `/cinemas` | `CinemasPage` | Tìm kiếm rạp theo tên/địa chỉ, lọc theo thành phố, mở rộng xem danh sách phòng chiếu và định dạng hỗ trợ |
| `/admin/cinemas` | `AdminCinemasPage` | Thêm/Sửa cụm rạp (Admin, kiểm tra cặp tọa độ `latitude`/`longitude`), thêm phòng chiếu (Manager/Admin), xem trực quan sơ đồ ghế vật lý CA-04 phân biệt ghế thường / VIP / ghế đôi (D-15) |

## Kiểm thử
```bash
cd frontend
npm run test -- src/test/ca03-catalog-ui.test.tsx src/test/ca03-catalog-components.test.tsx
```
