# Sprint 3: Khách hàng

Phụ thuộc: Sprint 1. CUS-07 đến CUS-09 cần S0-04 và S0-05 đạt.
Mục tiêu: đồng bộ đủ khách, lọc và chọn nhanh người nhận, có đường dẫn mở đúng hội thoại.

## Đã có sẵn

- Quét API theo trang, tạm dừng, tiếp tục, huỷ, chạy tiếp sau khi worker dừng: [scanner.ts](../../src/background/scanner.ts).
- Chống trùng, không ghi đè dữ liệu sửa tay: [customerService.ts](../../src/services/customerService.ts).
- Danh sách, tìm kiếm, chi tiết, sửa, xoá, Không liên hệ: [CustomerList.tsx](../../src/components/CustomerList.tsx).
- Tự lấy số điện thoại, địa chỉ từ tin của khách; tự đánh dấu khi khách từ chối.
- Quét bằng cách cuộn Inbox: [runner.ts](../../src/content/inbox/runner.ts). Mới chạy trên trang giả. Lần đầu chạy trên Inbox thật thì thử với 1–2 hội thoại và tắt "Tự động bấm gửi".

## Trạng thái

Đã code. `[x]` nghĩa là đã có test tự động hoặc đã xem trên Chrome với dữ liệu giả; **chưa phần nào chạy trên Facebook thật**. Còn lại:

- CUS-01: cần chạy quét với Page thật và đối chiếu số khách.
- CUS-02: có ảnh đại diện, lấy từ dòng Inbox chứ không từ API. Chưa lưu thời gian tạo hội thoại vì chưa thấy API trả về.
- CUS-04: xong ở Sprint 6, có test hai Page; chưa thử với hai Page thật.
- CUS-05: tự đăng nhập lại khi mở trình duyệt chưa thử với Meta thật.
- CUS-09: nút đã có và kiểm tra đúng tên khách, nhưng chưa biết URL có mở đúng hội thoại trên Facebook thật không (S0-05).
- ID Inbox lưu ở trường `threadId` có sẵn, không tạo thêm `inboxId`.
- INB-04: chỉ ghép khi trùng tên và giờ tin cuối lệch không quá 60 giây. Không ghép được thì khách từ Inbox thành bản ghi riêng, nên có thể thấy một người hai lần.

Lần đầu thử trên Inbox thật: bấm Quét ở thẻ "Quét từ Inbox", xem số khách và tên có đúng không, và các hội thoại chưa đọc vẫn còn chưa đọc.

## Task

**Đồng bộ**

- [ ] **CUS-01** Chạy quét với Page thật, đối chiếu số khách. Quét hai lần không tạo trùng.
- [ ] **CUS-02** Lưu thêm ảnh đại diện và thời gian tạo hội thoại nếu API trả về; không có thì hiện chữ cái đầu của tên.
- [x] **CUS-03** Quét bổ sung: dừng khi gặp các hội thoại không thay đổi, và có nút "Quét lại toàn bộ" để không bỏ sót.
- [x] **CUS-04** Nhiều Page: mỗi Page có mốc đồng bộ riêng, lọc danh sách theo Page.
- [x] **CUS-05** Tuỳ chọn tự đồng bộ khi mở trình duyệt, mặc định tắt. Token hết hạn thì báo, không lặp lại.
- [x] **CUS-06** Kết quả quét hiện số khách mới, cập nhật, không đổi, lỗi. Đánh dấu "mới" cho khách của lần quét gần nhất.

**Đọc danh sách Inbox thật** (cấu trúc ở `main.md` mục 7)

- [x] **INB-01** Đã sửa, có test trên trang giả; chưa thử trên Inbox thật. Trước đây hàm `open` trong `runner.ts` bấm vào `a[href]` đầu tiên của dòng. Trên trang thật đó là nút "Chuyển đến thư mục Xong". Phải bấm vào chính dòng hội thoại, không bấm nút bên trong.
- [x] **INB-02** Lấy ID từ `data-maiba-contact-id`, tên từ `thread_title`, giờ từ `data-utime`. Đặt các mẫu này làm mặc định, người dùng không phải tự chọn.
- [x] **INB-03** Quét danh sách chỉ dựng một phần: đọc khi cuộn, nhớ theo ID, không mở hội thoại để tránh đánh dấu đã đọc.
- [x] **INB-04** Ghép ID Inbox với khách API theo tên và giờ tin cuối; chỉ ghép khi khớp duy nhất. Không cần nếu S0-04 cho thấy API đã có ID dùng được.
- [x] **INB-05** Trang giả trong test dựng theo cấu trúc thật, dùng tên và ID bịa. Không đưa dữ liệu khách thật vào test.

**URL Inbox**

- [x] **CUS-07** Module `services/inboxUrl.ts` tạo URL từ Page ID và ID hội thoại; kiểm tra định dạng, chặn ký tự lạ.
- [x] **CUS-08** Lưu `inboxId`, `urlStatus`. Khách chưa xác định được ID thì ghi rõ, không đoán.
- [ ] **CUS-09** Nút "Mở Inbox" trong chi tiết khách; mở xong thì cập nhật `urlStatus`.

**Lọc và chọn**

- [x] **CUS-10** Thẻ khách theo `main.md` mục 4.
- [x] **CUS-11** Lọc theo lần nhắn cuối: trong 24 giờ, 7, 30, 90 ngày, lâu không tương tác, khoảng ngày tự chọn.
- [x] **CUS-12** Kết hợp nhiều bộ lọc: thời gian, số điện thoại, tag, Page, đã/chưa gửi, có/chưa có ID hội thoại.
- [x] **CUS-13** Tag nội bộ: thêm, xoá, gắn cho nhiều khách đang chọn. Quét lại không làm mất tag.
- [x] **CUS-14** Chọn tất cả khách đang lọc, bỏ chọn. Hiện tổng đã chọn, số khách quá 24 giờ, số chưa có ID hội thoại, số bị loại vì Không liên hệ.

**Xong khi:** từ 5.000 khách lọc ra nhóm cần gửi, chọn hết trong một lần bấm; mở đúng hội thoại của khách bất kỳ.

**Test**
- 正常系: quét lần đầu, quét bổ sung, lọc kết hợp, gắn tag hàng loạt.
- 異常系: token hết hạn giữa chừng, lỗi giới hạn truy vấn, khách không có tên, API không còn trả về khách cũ.
- 境界値: 0 khách, 5.000 khách, đúng mốc 24 giờ, đúng ngày đầu và ngày cuối của khoảng lọc.
