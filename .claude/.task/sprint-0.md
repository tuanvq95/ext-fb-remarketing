# Sprint 0: Kiểm chứng (Go/No-Go)

2–3 ngày. Không phụ thuộc sprint nào. Code CLI cũ đã bỏ; dùng Graph API Explorer và extension ở Sprint 1.

## Task

- [x] **S0-01** Thêm `.gitignore` (`.env`, `data/`, `customers.csv`, `*.export.json`) **trước khi** chạy quét.
- [ ] **S0-02** (EXT-006) Tạo Meta App, gắn Fanpage, lấy Page token bằng Graph API Explorer. Ghi lại permission đã cấp.
- [ ] **S0-03** Gọi Conversations API bằng Graph API Explorer. Đối chiếu số khách với Inbox. Kiểm tra có khách không thuộc vai trò trong App không.
- [ ] **S0-04** Gọi conversations với `fields=id,link,updated_time,participants`. Mở thử `link` của 5 hội thoại, xác nhận đúng khách.
- [ ] **S0-05** Gửi tay từ Inbox cho khách nội bộ đã im lặng 2 ngày, 10 ngày, hơn 30 ngày.
- [ ] **S0-06** Thử content script: mở một hội thoại của tài khoản nội bộ, điền nội dung, bấm gửi, đọc được kết quả.
- [ ] **S0-07** Thử OAuth bằng `chrome.identity.launchWebAuthFlow`: lấy được user token và Page token, đo thời hạn thực tế của cả hai.
- [ ] **S0-08** Gửi một tin qua Send API cho tài khoản nội bộ đang trong 24 giờ.
- [ ] **S0-09** Xác định permission nào cần App Review và thời gian dự kiến.
- [ ] **S0-10** Trên Inbox: đọc được danh sách hội thoại và ID của từng hội thoại, cuộn để tải thêm được. Ghi lại domain của Inbox và xem ID hội thoại có khớp với `link` từ API không.

## Cổng quyết định

| Kết quả | Hướng đi |
|---|---|
| S0-03 không lấy được khách thật | Xử lý quyền hoặc App Review; không được thì chỉ làm chế độ Inbox ([sprint 4](sprint-4.md)) |
| S0-04, S0-05 hoặc S0-06 không đạt | S0-04 không đạt: bỏ INB-16. S0-05 hoặc S0-06 không đạt: bỏ chế độ Inbox; khách quá 24 giờ tiếp cận bằng Custom Audience |
| S0-07 token quá ngắn, không chấp nhận được | Đổi Sprint 1 sang dán Page token |
| Tất cả đạt | Làm Sprint 1–5 |

**Xong khi:** mỗi task có kết quả ghi lại ở cuối file này (không ghi token hay thông tin khách).

## Kết quả
