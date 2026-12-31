# Sprint 4: Chế độ Inbox (cuộn quét và gửi)

7–9 ngày. Phụ thuộc: Sprint 1 (không cần OAuth), EXT-045, EXT-033–035, EXT-042.

## Điều kiện bắt đầu

- [ ] S0-05, S0-06, S0-10 đạt.
- [ ] Có văn bản của người chịu trách nhiệm Page chấp nhận rủi ro Page và tài khoản quản trị bị khoá vĩnh viễn, ghi rõ cả việc tự động quét và tự động gửi.

## Quy trình

```text
Người dùng mở Inbox, chọn template, bấm Bắt đầu, xác nhận
  └─ Lặp:
       1. Tìm hội thoại đầu tiên CHƯA gửi trong chiến dịch này trong phần danh sách đang hiển thị
       2. Không còn → cuộn danh sách để tải thêm → quay lại 1
       3. Mở hội thoại, xác minh đúng khách
       4. Lưu khách, render template, dán, gửi
       5. Ghi kết quả, nghỉ delaySec
       6. Sang khách tiếp theo
```

Ví dụ: màn hình hiện 10 khách. Xử lý xong khách thứ 10 mà không còn khách chưa xử lý thì cuộn để trang tải thêm.

Không đếm theo vị trí: sau khi gửi, hội thoại nhảy lên đầu danh sách, và danh sách có thể tái sử dụng phần tử khi cuộn. Luôn đánh dấu đã xử lý theo ID hội thoại.

## Task

**Nhận diện và thao tác**

- [ ] **INB-01** `selectors.ts`: danh sách hội thoại, vùng cuộn, tên khách, ô soạn tin, nút gửi, cảnh báo.
- [x] **INB-02** Thẻ "Nhận diện giao diện" trong Cài đặt: Kiểm tra và Chọn lại (`picker.ts`).
- [ ] **INB-03** `filler.ts`: dán nội dung vào ô soạn; ô đang có chữ thì không ghi đè, tạm dừng.
- [ ] **INB-04** Xác minh đúng khách trước khi dán. Không chắc chắn thì `SKIPPED`.
- [ ] **INB-05** Gửi và xác nhận tin đã hiện; không xác nhận được thì `UNKNOWN`. `autoSubmit` tắt thì chờ người dùng bấm.

**Quét**

- [ ] **INB-06** Đọc hội thoại đang hiển thị, lấy ID hội thoại và tên.
- [ ] **INB-07** Cuộn tải thêm; dừng khi hết danh sách (`maxEmptyScrolls`).
- [x] **INB-08** Lưu khách theo `pageId + threadId`, `psid` để trống.
- [ ] **INB-17** Quét bổ sung: bỏ qua `threadId` đã lưu. Nếu lần quét toàn bộ trước đã xong, dừng cuộn sau 30 hội thoại đã biết liên tiếp; có nút "Quét lại toàn bộ".
- [ ] **INB-09** Chế độ "chỉ quét": cuộn và lưu, không gửi. Dùng để xem trước người nhận và chạy thử.

**Vòng lặp và an toàn**

- [ ] **INB-10** Vòng lặp theo quy trình trên, nối với hàng đợi, lịch sử và Do Not Contact của Sprint 3.
- [x] **INB-11** Checkpoint theo chiến dịch; đóng tab hoặc tải lại rồi chạy tiếp không gửi trùng.
- [x] **INB-12** `delaySec`, `batchLimit`, `sessionBreakMin`, `dailyLimit`, đếm ngược hiển thị.
- [x] **INB-13** Nối các nút của UI-01 và sổ đã gửi của UI-02 vào vòng lặp Inbox. Dừng hoặc Kết thúc trong lúc đang gửi: chờ có kết quả, không có thì `UNKNOWN`.
- [ ] **INB-14** Gặp cảnh báo, captcha, giao diện lạ, gửi lỗi liên tiếp: dừng cả đợt, vào `cooldownMin`, không tự chạy tiếp.
- [x] **INB-15** Xác nhận trước mỗi đợt, hiện rủi ro, template, số lượng, thời gian nghỉ.
- [ ] **INB-16** Gửi qua Inbox cho danh sách quét bằng API (khách quá 24 giờ), mở bằng `conversationLink`. Chỉ làm nếu S0-04 đạt.

## Quy tắc

- Tab Inbox phải mở trong suốt đợt gửi.
- Thời gian nghỉ là giá trị cố định người dùng đặt. Không làm phần né hệ thống phát hiện của Meta; nghỉ lâu hơn không bảo đảm Page an toàn.
- Biến không có dữ liệu thì `SKIPPED`; chế độ này thường chỉ chắc có `{{customerName}}`.

**Xong khi:** thử trên Page hoặc tài khoản nội bộ có hơn 10 hội thoại: cuộn tải thêm được, mỗi khách nhận đúng một tin, dừng rồi chạy tiếp không trùng.

**Test:** 正常系 quét và gửi qua nhiều lần cuộn; 異常系 hai khách trùng tên, tin mới đến làm đổi thứ tự, trang tải chậm, giao diện đổi, khách đã chặn Page, đóng tab giữa lúc gửi; 境界値 0 khách, đúng 10 và 11 khách, đúng `batchLimit` và `dailyLimit`.

## Ghi chú thực hiện

- Sprint được làm khi S0-05, S0-06, S0-10 **chưa chạy** và chưa có văn bản chấp nhận rủi ro. Cần có văn bản trước lần chạy thật.
- INB-01, 03–07, 09, 10, 14, 17 đã có code, **chưa đánh dấu xong** vì mới thử trên trang Inbox giả.
- INB-16 (gửi qua Inbox cho danh sách quét bằng API) **chưa làm**, chờ S0-04.
- Selector do người dùng chọn trên trang, không có giá trị mặc định.
- Cảnh báo được nhận ra theo từ khoá trong hộp thoại/alert, chưa đối chiếu với cảnh báo thật của Meta.
- Khách trùng tên giữa hai chế độ bị bỏ qua để tránh gửi hai lần.
- INB-16 đã có code theo cách khác mô tả: không mở bằng `conversationLink` (tải lại trang làm dừng đợt gửi) mà cuộn danh sách, chỉ mở dòng trùng tên khách đã chọn rồi đối chiếu ID/liên kết. Khách từ API chỉ khớp được nếu `link` chứa ID hội thoại Inbox (S0-04).
