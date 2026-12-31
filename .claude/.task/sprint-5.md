# Sprint 5: Kiểm thử và bàn giao

2–3 ngày. Phụ thuộc: Sprint 3, và Sprint 4 nếu có làm.

## Task (EXT-047)

- [ ] Kiểm thử toàn luồng: đăng nhập, quét, lọc, gửi, chạy lại.
- [x] Dữ liệu 5.000 khách: tốc độ danh sách và dung lượng storage.
- [x] Service Worker restart khi đang quét và đang gửi.
- [x] Chống gửi trùng: sau Dừng, Kết thúc, Reset, tải lại trang, đóng tab lúc đang gửi, export rồi import, hai tab cùng mở — chạy lại không khách nào nhận cùng nội dung lần hai.
- [x] Bảo mật: quyền manifest, token, log, file export, XSS từ tên khách và nội dung.
- [x] Đối chiếu tiêu chí nghiệm thu trong `main.md` mục 9.
- [x] Hướng dẫn cài đặt, sử dụng, xử lý khi token hết hạn hoặc giao diện đổi.
- [x] Build production, đóng gói.

**Xong khi:** mọi tiêu chí nghiệm thu đạt, không còn lỗi gửi nhầm hoặc gửi trùng.

## Kết quả

Mọi kiểm thử dùng Graph API giả và trang Facebook giả. **Chưa kiểm thử với Meta thật**, nên mục toàn luồng chưa đánh dấu.

| Hạng mục | Kết quả |
|---|---|
| 5.000 khách, 20 lịch sử mỗi người | 12,2 MB; đã thêm `unlimitedStorage` |
| Thời gian mỗi tin (nghỉ 5 giây) | Trước sửa ~15 giây, sau sửa ~5,3 giây |
| Tắt Service Worker lúc quét, lúc nghỉ, lúc đang gửi | Quét đủ 30/30; 6 khách nhận đúng 1 tin; tin dở là `UNKNOWN` |
| Hai tab cùng Bắt đầu | Chỉ một phiên |
| Tên khách chứa mã HTML | Hiển thị dạng chữ |
| Token | Không nằm trong `storage.local`, không ghi log |
| `npm audit` | 0 lỗ hổng |

Còn lại: content script chạy trên trang Facebook đọc được dữ liệu khách trong `storage.local`.

### Tiêu chí nghiệm thu (`main.md` mục 9)

| Tiêu chí | Tình trạng |
|---|---|
| Cài extension, đổi và giữ cấu hình | Đạt |
| Chế độ API: đăng nhập, quét, gửi | Đạt với dữ liệu giả, chờ Meta thật |
| Chế độ Inbox: cuộn, quét, gửi | Đạt với trang giả, chờ Inbox thật |
| Không trùng, dừng rồi chạy tiếp, Do Not Contact | Đạt |
| Tìm, lọc, sửa, xoá khách; lịch sử | Đạt ở mức code, chưa thử tay hết trên trình duyệt |
| Export/Import | Đạt |
| Các nút điều khiển | Đạt |
