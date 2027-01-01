# Sprint 0: Kiểm chứng (Go/No-Go)

Mục tiêu: biết chắc mở đúng hội thoại và gửi được qua Inbox trước khi làm Sprint 4.
Cần Page thật và người có quyền trả lời tin nhắn. Chỉ gửi thử cho tài khoản nội bộ hoặc người đã đồng ý.

## Đã có kết quả (theo người dùng, 2027-01-01)

- [x] **S0-01** Tạo Meta App, gắn Fanpage.
- [x] **S0-02** Lấy được danh sách khách bằng API.
- [x] **S0-03** Gửi bằng Send API: chỉ được với khách trong 24 giờ. Vì vậy bỏ Send API.

## Còn phải làm

- [ ] **S0-04** **ID hội thoại.** Gọi `{page-id}/conversations?fields=id,link,updated_time,participants`. Mở tay 5 hội thoại trên Business Inbox, ghi `selected_item_id` trên URL, rồi so với `data-maiba-contact-id` của dòng đó, `id` (có và không có tiền tố `t_`), ID trong `link` và PSID. Chọn trường khớp cả 5.
  - 2027-01-01: `selected_item_id` trùng `data-maiba-contact-id` (người dùng kiểm tra). Còn phần so với ID từ API.
- [ ] **S0-05** **Mở bằng URL.** Dựng URL theo `main.md` mục 7 cho 5 khách khác, gồm khách cũ nằm sâu trong danh sách và 2 khách trùng tên. Xác nhận mở đúng người.
- [x] **S0-06** **Khách cũ.** Gửi tay từ Inbox cho tài khoản im lặng 2 ngày, 10 ngày, hơn 30 ngày. Ghi lại: còn ô nhập không, gửi được không, thông báo gì.
  - 2027-01-01, khách hơn 30 ngày: người dùng báo vẫn còn ô nhập và **đã gửi tay được**. Người dùng chốt, không cần thử thêm.
- [ ] **S0-07** **Điền và gửi bằng script.** Điền chữ vào ô soạn, bấm gửi, đọc được tin vừa gửi.
- [ ] **S0-08** **Đính ảnh bằng script.** Gán file vào ô chọn ảnh (cách làm của `filler.js`, hàm `attachFiles`). Thử 1 ảnh, 3 ảnh, ảnh kèm chữ. Ghi lại ảnh và chữ thành một hay nhiều tin, và dấu hiệu ảnh đã tải xong.
  - 2027-01-01: bấm "Đính kèm file" mở hộp thoại chọn file của trình duyệt. Script không điều khiển được hộp thoại này, nên phải đưa ảnh vào bằng cách gán vào `input[type=file]`, dán, hoặc kéo thả vào ô soạn.
- [ ] **S0-09** **Số khách.** So số khách API trả về với Inbox; kiểm tra có khách ngoài vai trò trong App.
- [ ] **S0-10** **Đăng nhập trong extension.** Thử `launchWebAuthFlow`, đo thời hạn token.
- [ ] **S0-11** **Tốc độ.** Với 20 khách thử, đo số giây cho từng bước: mở bằng URL, mở bằng cách bấm trong danh sách, điền chữ, tải 1 ảnh và 3 ảnh, xác nhận đã gửi. Tính ra số khách mỗi giờ cho tin chữ và tin có ảnh.

## Cổng quyết định

| Kết quả | Hướng đi |
|---|---|
| S0-04 và S0-05 đạt | Sprint 4 mở hội thoại bằng URL |
| API không có ID dùng được, nhưng `data-maiba-contact-id` mở đúng | Quét Inbox lấy ID và ghép với khách API (INB-04), rồi vẫn mở bằng URL |
| S0-05 không đạt với mọi loại ID | Chỉ dùng cách quét danh sách; bỏ CUS-07 đến CUS-09 |
| S0-06: khách cũ không gửi được | **Dừng và báo lại.** Mục tiêu "gửi toàn bộ khách" không làm được bằng cách này |
| S0-07 không đạt | Dừng, xem lại kiến trúc |
| S0-08 không đạt | Chỉ gửi chữ và link; ảnh để người dùng tự đính |
| S0-11 mở bằng URL đạt 500 khách/giờ | Giữ URL là cách chính |
| S0-11 mở bằng URL dưới 500 khách/giờ | Báo con số thật, chọn giữa URL chậm hơn và bấm trong danh sách |
| S0-09 thiếu khách | Xử lý App Review, hoặc dùng quét bằng cuộn Inbox |
| S0-10 token quá ngắn | Thêm cách dán Page token |

**Xong khi:** mỗi task có kết quả ghi ở dưới. Không ghi token hay thông tin khách.

## Kết quả
