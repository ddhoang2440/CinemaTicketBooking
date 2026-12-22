# Module `seats` (`core-service`)

- **Phụ trách:** TV2 (Nguyễn Bá Quốc Học — phần sơ đồ ghế vật lý CA-04) & TV3 (trạng thái ghế theo suất chiếu)
- **Schema:** `core.seats`, `core.seat_pairs`

## Chức năng
Cung cấp sơ đồ ghế vật lý của phòng chiếu (`seatId`, `row`, `number`, `seatType`, `couplePairId`, `isActive`) và kiểm tra toàn vẹn dữ liệu bằng `validateSeatMapIntegrity` theo quy tắc **D-15**:
- Không trùng vị trí `(row_label, seat_number)` trong cùng phòng.
- Ghế `couple` bắt buộc có `couple_pair_id`; ghế `standard`/`vip` không được có `couple_pair_id`.
- Mỗi `couple_pair_id` liên kết **đúng 2 ghế** trong cùng một phòng chiếu.

## Endpoints
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/auditoriums/:auditoriumId/seats` | Public | Trả sơ đồ ghế vật lý (`?activeOnly=true\|false`) |

## Kiểm thử
```bash
cd backend/core-service
npm run test -- tests/ca04-seatmap.test.ts tests/catalog-migrations.test.ts
```
