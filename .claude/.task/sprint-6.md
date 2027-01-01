# Sprint 6: Kiểm thử và bàn giao

Phụ thuộc: Sprint 1–5.

## Task

- [ ] **QA-01** Toàn luồng với Page thật: kết nối, quét, lọc, tạo template có ảnh, gửi, xem lịch sử.
- [ ] **QA-02** Chạy thử nhỏ trước: 10 người đã đồng ý, rồi 50, 200, 500 khách. Đo tốc độ ở từng mức. Kiểm tra trạng thái Page sau mỗi bước, có cảnh báo thì dừng.
- [x] **QA-03** Chống gửi trùng: sau Tạm dừng, Kết thúc, Reset, tải lại trang, đóng tab lúc đang gửi, tắt Chrome, xuất rồi nhập.
- [x] **QA-04** Dữ liệu lớn: 5.000 khách, 20 template có ảnh, chiến dịch 1.000 người nhận. Panel vẫn mượt.
- [x] **QA-05** (làm cùng CUS-04) Nhiều Page: không gửi nhầm Page.
- [x] **QA-06** Bảo mật: quyền manifest, token, log, file sao lưu, tên khách hoặc nội dung chứa HTML.
- [x] **QA-07** Nâng cấp từ bản 0.1.0 có dữ liệu thật: không mất khách, template, sổ đã gửi.
- [x] **QA-08** Cập nhật [README](../../README.md) và [hướng dẫn sử dụng](../../docs/huong-dan.md): bỏ phần Send API, thêm ảnh, chiến dịch, rủi ro. Ghi rõ [PLAN.md](../../docs/PLAN.md) là bản cũ.
- [x] **QA-09** Đối chiếu tiêu chí nghiệm thu ở `main.md` mục 11.
- [x] **QA-10** Tăng phiên bản, build, đóng gói zip.

**Xong khi:** mọi mục ở `main.md` mục 11 đạt, hoặc mục không đạt được ghi rõ lý do.

## Kết quả

Ngày 2027-01-01, bản 0.2.0. `[x]` nghĩa là đạt với test tự động và Chrome chạy trang Inbox giả. **QA-01 và QA-02 cần Page thật nên chưa làm được.**

| Mục | Kết quả |
|---|---|
| QA-03 | 7 khách, lần lượt: Tạm dừng, tải lại trang và đóng tab ngay sau khi bấm gửi, đóng tab lúc đang mở khách, tắt hẳn Chrome, rồi Reset và chạy lại. Mỗi khách nhận đúng 1 tin. 3 khách bị ngắt đúng lúc gửi được ghi `UNKNOWN`. Chạy lại thì cả 7 bị loại vì đã nhận |
| QA-04 | 5.000 khách, 25.000 dòng lịch sử, 20 template với 60 ảnh, chiến dịch 1.000 người. Mở Lịch sử 0,5 giây, tab khác dưới 0,25 giây, gõ tìm dưới 0,03 giây, bảng xác nhận 1 giây. Khoảng 4,2 giây mỗi khách với 3 ảnh; đây là trang giả nên **không** dùng làm số đo tốc độ thật |
| QA-05 | Khách trùng tên và trùng ID ở hai Page không bị lẫn. Sửa lỗi: đang dò danh sách Inbox mà trang chuyển sang Page khác thì giờ dừng lại, trước đây lưu nhầm khách |
| QA-06 | Manifest chỉ xin quyền cần dùng; tên, tag, lỗi chứa HTML chỉ hiện thành chữ; `npm audit` không có lỗi. Sửa lỗi: thông báo lỗi của Meta có chép lại token thì token bị che |
| QA-07 | Cài bản 0.1.0 trong `release/`, tạo dữ liệu bằng chính bản đó, chép đè bản mới. Khách, template, sổ đã gửi, giới hạn ngày còn nguyên; khách đã nhận không bị gửi lại. Sửa lỗi: phiên gửi dở của 0.1.0 giờ được đóng lại. Chưa thử với dữ liệu thật của người dùng |
| QA-08 | README và hướng dẫn viết lại; PLAN.md có ghi chú là bản cũ |
| QA-10 | `release/fanpage-remarketing-0.2.0.zip` |

### QA-09: đối chiếu `main.md` mục 11

4 mục đạt, 6 mục chờ Facebook thật: chạy trên Facebook và Business Inbox, kết nối Meta, mở đúng hội thoại, gửi chữ kèm ảnh, 500 khách/giờ, tạm dừng rồi chạy tiếp.

### QA-02: số đo trên Page thật

Chờ 30 phút và kiểm tra trạng thái Page trước khi lên mức tiếp theo. Có cảnh báo thì dừng.

| Số khách | Ngày | Đã gửi / Lỗi / Không rõ / Bị chặn | Khách/giờ | Trạng thái Page |
|---|---|---|---|---|
| 10 | | | | |
| 50 | | | | |
| 200 | | | | |
| 500 | | | | |
