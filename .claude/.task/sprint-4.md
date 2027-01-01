# Sprint 4: Chiến dịch và gửi tự động

Phụ thuộc: Sprint 2, Sprint 3.
Mục tiêu: gửi lần lượt cho toàn bộ khách đã chọn, kèm ảnh, không gửi nhầm và không gửi trùng.

## Điều kiện bắt đầu

- [ ] S0-04 đến S0-08 có kết quả, và cổng quyết định cho phép làm.
- [ ] S0-11 có kết quả và đã chốt tốc độ.
- [x] Người chạy chịu trách nhiệm về rủi ro Page bị hạn chế hoặc khoá (chốt 2027-01-01).

## Đã có sẵn

- Ghi sổ trước khi gửi, giới hạn ngày, cooldown, dừng khi lỗi liên tiếp: [inbox.ts](../../src/background/inbox.ts).
- Điền chữ, xác minh khách, bấm gửi, xác nhận kết quả: [runner.ts](../../src/content/inbox/runner.ts), [dom.ts](../../src/content/inbox/dom.ts). Mới chạy trên trang giả.
- Chọn phần tử trên trang: [picker.ts](../../src/content/inbox/picker.ts).

## Trạng thái

Đã code theo yêu cầu làm trước, khi S0-04, S0-05, S0-07, S0-08 và S0-11 chưa có kết quả. `[x]` nghĩa là đã có test tự động và đã chạy trên Chrome với trang Inbox giả; **chưa gửi tin nào trên Facebook thật**. Cần thử thật:

- S0-04, S0-05: URL có mở đúng hội thoại và có giữ `asset_id` không. Nếu không, sau 5 khách liên tiếp extension chuyển hết sang dò danh sách Inbox, chậm hơn nhiều.
- S0-08: ô soạn có nhận ảnh không. Extension thử lần lượt gán ô chọn file, dán, thả. Nút gỡ ảnh và ảnh đang chờ gửi được nhận theo tên nút phổ biến, chưa thấy trên trang thật.
- S0-11: tốc độ thật. Trang giả tải rất nhanh nên số đo ở đó không dùng được.
- RUN-09: ảnh được đọc lại từ máy ở mỗi khách vì trang tải lại.
- MSG-02: có vùng tin nhắn nhưng không có ô soạn thì coi là bị chặn.
- Dò danh sách: khách chưa có ID chỉ ghép được khi trùng tên và giờ tin cuối lệch không quá 60 giây (INB-04), còn lại là `SKIPPED`.

Lần thử đầu: chọn 1–2 khách đã đồng ý nhận tin, tắt "Tự động bấm gửi", xem đúng người và đủ ảnh rồi mới bật.

## Task

**Chiến dịch**

- [x] **CAM-01** Key `campaigns`: tạo, sửa bản nháp, sao chép, xoá. Mỗi chiến dịch thuộc một Page.
- [x] **CAM-02** Tab Gửi: tên chiến dịch, template, người nhận (đã chọn hoặc toàn bộ khách của Page), nội dung nhập thêm cho `{{custom_text}}`.
- [x] **CAM-03** Chụp lại template và ảnh lúc bắt đầu, để sửa template không ảnh hưởng chiến dịch đang chạy. Hàm dọn ảnh (`src/storage/images.ts`) phải giữ lại ảnh chiến dịch chưa xong đang dùng. Khi đính được ảnh thì bỏ chặn "có ảnh" ở `src/background/inbox.ts` và tab Gửi.
- [x] **CAM-04** Xem trước với từng khách thật, chuyển qua lại được.
- [x] **CAM-05** Bảng xác nhận trước khi chạy: số người nhận, số quá 24 giờ, số bị loại kèm lý do, thời gian dự kiến. Một nút xác nhận, không có ô tick trách nhiệm.

**Điều khiển từ Service Worker**

- [x] **RUN-01** Hàng đợi và bước hiện tại (`OPENING`, `SENDING`) lưu trong `sendState`. Chuyển vòng lặp ra khỏi content script theo `main.md` mục 7.
- [x] **RUN-02** Mở hội thoại bằng URL. Khách đang mở sẵn thì không tải lại. Quá thời gian chờ hoặc sai người thì đưa vào hàng đợi dự phòng.
- [x] **RUN-03** Trang tải xong thì content script nhận đúng một khách. Chỉ tab của chiến dịch được nhận; trang tải hai lần cũng không gửi hai lần.
- [x] **RUN-04** Người dùng tự chuyển trang hoặc đóng tab thì tạm dừng. Panel trong tab chiến dịch vẫn hiện tiến độ sau mỗi lần tải.
- [x] **RUN-05** Nghỉ giữa khách và giữa phiên, đếm ngược trên panel. Nghỉ dưới 30 giây thì content script đếm, vì `chrome.alarms` không chạy được khoảng ngắn hơn; `chrome.alarms` dùng để chạy tiếp khi worker bị dừng.
- [x] **RUN-06** Khung giờ gửi: ngoài `sendFrom`–`sendTo` thì chờ, tới giờ tự chạy tiếp nếu Chrome và tab còn mở. Hỗ trợ khung qua nửa đêm.
- [x] **RUN-07** Đủ `dailyLimit` thì tạm dừng đến ngày hôm sau, người dùng bấm Tiếp tục.
- [x] **RUN-08** Dự phòng: hết lượt URL thì quét danh sách Inbox một lần cho các khách chưa có ID hoặc URL lỗi. Không tìm thấy thì `SKIPPED`. Khách đã qua bước `SENDING` không được vào hàng đợi này.
- [x] **RUN-09** Hiện tốc độ thật (khách/giờ) và thời gian còn lại. Chờ theo tín hiệu của trang, không dùng khoảng chờ cố định. Đọc trước ảnh một lần cho cả chiến dịch.
- [x] **RUN-10** Giới hạn tốc độ `maxPerHour` theo `main.md` mục 4. Đổi cài đặt khi đang chạy thì áp dụng từ khách kế tiếp.

**Gửi một khách**

- [x] **MSG-01** Xác minh `asset_id`, `selected_item_id` và tên khách. Không khớp thì không gửi, `urlStatus` là `mismatch`, chuyển sang dự phòng.
- [x] **MSG-02** Phân biệt "Inbox không cho nhập tin" (`RESTRICTED`, sang khách kế) với "không nhận ra giao diện" (tạm dừng). 5 khách `RESTRICTED` liên tiếp thì tạm dừng.
- [x] **MSG-03** Ô soạn đang có chữ hoặc ảnh thì không ghi đè, tạm dừng.
- [x] **MSG-04** Đính ảnh: đọc ảnh, tạo file, gán vào ô chọn ảnh. Thêm phần tử "ô chọn ảnh", "ảnh đã đính" vào danh sách nhận diện.
- [x] **MSG-05** Chờ đủ ảnh tải xong mới bấm gửi, tối đa 90 giây. Thiếu ảnh thì không gửi gì, dọn ô soạn, ghi `FAILED`.
- [x] **MSG-06** Kiểm tra lần cuối (đúng khách, chưa bị dừng, không có cảnh báo), ghi `SENDING` và sổ, rồi bấm gửi một lần.
- [x] **MSG-07** Xác nhận cả chữ và số ảnh đã hiện. Tin chỉ có ảnh thì đếm ảnh mới. Không chắc thì `UNKNOWN`.
- [x] **MSG-08** `autoSubmit` tắt: điền sẵn, chờ người dùng bấm gửi.
- [x] **MSG-09** Cảnh báo, captcha, mất đăng nhập, mất mạng: dừng cả chiến dịch. Chỉ cảnh báo của Meta mới đặt cooldown.

**Điều khiển**

- [x] **CTL-01** Tạm dừng, Tiếp tục, Bỏ qua, Kết thúc, Reset theo `main.md` mục 4. Bấm đúp không mở hai chiến dịch.
- [x] **CTL-02** "Gửi lại khách lỗi": chỉ gồm `FAILED` chắc chắn chưa gửi, không gồm `UNKNOWN`.
- [x] **CTL-03** Chạy tiếp sau khi tải lại trang, đóng tab, tắt Chrome.

**Xong khi:** chạy trên Page thật với ít nhất 10 người đã đồng ý nhận tin, có cả khách quá 24 giờ: đúng người, đủ ảnh, mỗi người một lần; dừng giữa chừng rồi chạy tiếp không trùng.

**Test**
- 正常系: chữ, chữ kèm 1 và nhiều ảnh, chỉ ảnh; nhiều phiên; chạy qua khung giờ.
- 異常系: mở nhầm hội thoại, hai khách trùng tên, không có ô nhập, ảnh tải lỗi, tải lại trang ở từng bước, worker dừng khi `SENDING`, mất mạng, cảnh báo của Meta, người dùng chuyển trang.
- 境界値: 0 và 1 khách, đúng `batchLimit`, đúng `dailyLimit`, `maxPerHour` 10 và 1000, 4 và 5 khách `RESTRICTED` liên tiếp, đúng phút đầu và cuối khung giờ.
