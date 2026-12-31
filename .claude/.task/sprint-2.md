# Sprint 2: Quét, lưu, sao lưu khách

4–5 ngày. Phụ thuộc: Sprint 1. Logic quét viết theo bản CLI cũ (mô tả ở các task dưới).

## Task

- [x] **EXT-045** `storage.ts`: hai key `settings`, `customers`; ghi tuần tự để không đè nhau; xử lý lỗi quota.
- [x] **EXT-026/027** Upsert theo `pageId + psid`, không ghi đè dữ liệu đã có.
- [ ] **EXT-013/014** Lấy hội thoại, phân trang, lấy thêm trường `link`.
- [ ] **EXT-015/016** Lấy participant và tin nhắn, chuẩn hoá; tính `lastInboundAt` từ tin của khách.
- [x] **EXT-022/023** Viết `services/phone.ts` (số di động Việt Nam, 0 hoặc +84) và test.
- [x] **EXT-017** Quét theo hàng đợi; lưu checkpoint theo trang; chạy tiếp bằng `chrome.alarms`.
- [x] **EXT-018** Tiến độ: đã xử lý, mới, cập nhật, không đổi, lỗi.
- [x] **EXT-019** Pause, Resume, Cancel.
- [x] **EXT-020** Quét bổ sung: chỉ tải tin của hội thoại mới hoặc có thay đổi.
- [x] **EXT-046** Export/Import JSON: kiểm tra syntax, schema, version; xác nhận trước khi ghi đè.

**Xong khi:** quét lần hai báo đúng số khách mới và không trùng; tắt Service Worker giữa chừng rồi chạy tiếp được; export rồi import ra dữ liệu giống hệt.

**Test:** 正常系 quét và quét lại; 異常系 token hết hạn, mất mạng, file import hỏng; 境界値 0 hội thoại, đúng và hơn 100 hội thoại, 5.000 khách.

## Ghi chú thực hiện

- EXT-013 đến 016 đã có code, **chưa đánh dấu xong** vì mới chạy với Graph API giả.
- Trạng thái quét lưu ở key `scanState`, không nằm trong `settings`.
- File export: `settings.export.json`, `customers.export.json` (đã nằm trong `.gitignore`).
- "Thay thế" khi khôi phục vẫn giữ cờ Do Not Contact đã có.
- Chưa thử: tắt Service Worker thật giữa chừng (mới có test khôi phục từ checkpoint), 5.000 khách.
