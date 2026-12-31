# Sprint 3: Quản lý khách, template, gửi trong 24 giờ

6–8 ngày. Phụ thuộc: Sprint 2.

## Task

- [x] **EXT-028/029** Danh sách khách.
- [x] **EXT-030** Tìm theo tên, PSID, số điện thoại; lọc có/chưa có số, địa chỉ, đã liên hệ.
- [x] **EXT-031/032** Chi tiết, sửa tên, số, địa chỉ, ghi chú; Do Not Contact; xoá.
- [x] **EXT-033/034** Template CRUD, nhân bản, bật/tắt, đặt trong tab Cài đặt.
- [x] **EXT-035** Render `{{customerName}}`, `{{phone}}`, `{{address}}`; cảnh báo biến thiếu.
- [x] **EXT-036** Tạo chiến dịch, chọn người nhận, áp `batchLimit`, `dailyLimit`.
- [x] **EXT-037/038** Kiểm tra Do Not Contact, đã gửi trong chiến dịch, cửa sổ 24 giờ.
- [x] **EXT-039** Hàng đợi gửi tuần tự, checkpoint.
- [x] **UI-01** Tab Gửi theo mẫu ở `main.md` mục 4: Bắt đầu, Dừng/Tiếp tục, Bỏ qua, Kết thúc, Reset; bật/tắt nút đúng theo trạng thái; bấm đúp không mở hai vòng gửi; mỗi lúc chỉ một tab được gửi.
- [x] **UI-02** Sổ đã gửi (`sentLedger`) và mã băm nội dung; kiểm tra ngay trước mỗi lần gửi. Kết thúc, Reset, xoá lịch sử, xoá khách, import không làm mất sổ.
- [ ] **EXT-040** Send API với `messaging_type: RESPONSE`. `metaApi.ts` cần thêm POST.
- [x] **EXT-041** Ghi `SENDING` trước; `UNKNOWN` khi timeout; POST gửi tin **không** tự retry.
- [x] **EXT-042** Lịch sử gửi.

**Xong khi:** chạy lại cùng chiến dịch không gửi trùng; khách quá 24 giờ là `RESTRICTED`; luôn phải xem trước và xác nhận.

**Test:** 正常系 gửi một và nhiều khách; 異常系 timeout, worker dừng khi `SENDING`, token hết hạn; 境界値 đúng mốc 24 giờ, 0 người nhận, tin dài tối đa, đúng `batchLimit`.

## Ghi chú thực hiện

- EXT-040 (Send API) đã có code, **chưa đánh dấu xong** vì chưa gửi qua Meta thật.
- Sổ đã gửi lưu ở key riêng `sentLedger`, được kèm trong file export khách hàng.
- Lịch sử phiên ở key `sendSessions`; mỗi khách giữ 20 bản ghi liên hệ gần nhất.
- Giới hạn ngày và cooldown ở key `sendGuard`, Reset không xoá.
