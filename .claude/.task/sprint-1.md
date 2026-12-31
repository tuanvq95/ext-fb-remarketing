# Sprint 1: Nền tảng extension và đăng nhập

4–5 ngày. Phụ thuộc: Sprint 0 đạt.

## Task

- [x] **EXT-001** Khởi tạo `package.json`, React, TypeScript, Vite; test runner chạy được.
- [x] **EXT-002** `manifest.json` V3, quyền tối thiểu (`storage`, `identity`, `alarms`, host `graph.facebook.com`, content script trên trang Facebook đã xác định ở S0-10). Thêm `key` để extension ID và redirect URI cố định.
- [x] **EXT-003** Sidebar trong Shadow DOM như repo tham khảo: thu gọn, mũi tên ở mép, bật/tắt bằng icon, gắn lại khi trang SPA gỡ mất.
- [x] **EXT-004** Layout 4 tab (Gửi, Khách hàng, Cài đặt, Lịch sử), chân sidebar trạng thái, message router giữa sidebar và Service Worker.
- [x] **EXT-005** ESLint, Prettier, TypeScript strict.
- [x] **SET-01** Tab Cài đặt: thẻ Chế độ (API/Inbox) và Cấu hình gửi theo `main.md` mục 4; kiểm tra khoảng giá trị.
- [x] **SET-02** Lưu `settings`, điền giá trị mặc định khi thiếu, nút reset có xác nhận.
- [ ] **EXT-007** OAuth bằng `launchWebAuthFlow`, có kiểm tra `state`.
- [ ] **EXT-008** Lấy danh sách Fanpage, chọn Page.
- [ ] **EXT-009** Lấy Page token, lưu vào `chrome.storage.session`.
- [x] **EXT-010** Chuyển `src/graph.js` sang `api/metaApi.ts`, giữ test.
- [ ] **EXT-011** Kiểm tra token, permission, Page task; hiển thị trạng thái kết nối.
- [x] **EXT-012** Xử lý lỗi và rate limit; lỗi 190 thì yêu cầu đăng nhập lại.

**Xong khi:** build được, load được vào Chrome, đăng nhập và chọn Page được, token không xuất hiện trong log hay `storage.local`.

## Ghi chú thực hiện

- Sprint được làm khi Sprint 0 chưa chạy.
- EXT-007, 008, 009, 011 đã có code và test với dữ liệu giả, **chưa đánh dấu xong** vì chưa chạy với Meta thật.
- Chưa khai quyền `alarms`, thêm ở Sprint 2 khi dùng đến.
- Đã kiểm tra trên Chromium với trang giả: load extension, mở sidebar, đổi và giữ cấu hình, gắn lại sidebar khi bị gỡ.
