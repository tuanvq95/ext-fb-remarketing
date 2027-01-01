# Sprint 5: Lịch sử, sao lưu và nhận diện giao diện

Phụ thuộc: Sprint 2, Sprint 4. Mục tiêu: các phần còn thiếu so với repo mẫu.

## Đã có sẵn

- Danh sách phiên và lịch sử từng khách: [History.tsx](../../src/components/History.tsx).
- Xuất/nhập hai file, kiểm tra cấu trúc, Gộp hoặc Thay thế: [Backup.tsx](../../src/components/Backup.tsx), [backup.ts](../../src/services/backup.ts).
- Chọn và kiểm tra phần tử: [Selectors.tsx](../../src/components/Selectors.tsx).

## Trạng thái

Đã code và test tự động, chưa thử trên Facebook thật. Đã chạy trên Chrome với trang Inbox giả: xuất file 73 MB (5.000 khách, 50 ảnh), xoá hết dữ liệu, nhập lại thì dữ liệu giống hệt.

Các điểm đã chốt khi làm:

- File sao lưu là `version: 3`. File cấu hình (bản 1, 2) và file khách hàng (bản 1) cũ vẫn nhập được.
- **Gộp** giữ dữ liệu đang có và chỉ thêm phần thiếu. Với cấu hình, mục đang trống hoặc đúng bằng mặc định thì lấy từ file.
- Sổ đã gửi luôn được gộp dù chọn cách nào, kể cả khi chọn Không nhập khách.
- Thay thế khách vẫn giữ cờ Không liên hệ của khách còn trong danh sách.
- Các phần được ghi trong một lần: lỗi hoặc hết dung lượng thì dữ liệu cũ còn nguyên. Thiếu ảnh thì phải chọn Không nhập ở phần Template.
- Không nhập được khi đang quét hoặc gửi, kể cả đang tạm dừng. Nhập làm đổi App ID hoặc Page thì phải đăng nhập lại.
- Xoá lịch sử xoá cả chiến dịch đã chạy, giữ bản nháp và sổ đã gửi; không xoá được khi còn phiên chạy.
- Lịch sử giữ 20 lần gửi gần nhất của mỗi khách. Khách đã bị xoá thì không còn dòng chi tiết.
- Báo cáo chẩn đoán chỉ có tên thẻ và thuộc tính. Nhãn nào không thuộc danh sách nhãn đã biết thì bị ẩn.

Cần thử trên Inbox thật: **Kiểm tra trên trang này** và **Tải báo cáo chẩn đoán**.

## Task

**Lịch sử**

- [x] **HIS-01** Danh sách theo chiến dịch: số gửi thành công, lỗi, bỏ qua, bị hạn chế, không rõ, còn lại.
- [x] **HIS-02** Bấm vào chiến dịch để xem từng khách: thời gian, trạng thái, lý do, nút mở Inbox.
- [x] **HIS-03** Lọc theo trạng thái, chiến dịch; tìm theo tên khách, template, lỗi; "Xem thêm" từng 50 dòng.
- [x] **HIS-04** Xuất JSON phần đang lọc. Xoá lịch sử có xác nhận, không đụng sổ đã gửi.

**Sao lưu**

- [x] **BAK-01** Một file JSON: cấu hình, template kèm ảnh, khách, tag, sổ đã gửi, chiến dịch; tuỳ chọn kèm lịch sử. Không có token.
- [x] **BAK-02** Xem nội dung file trước khi nhập; chọn từng phần: Gộp, Thay thế, Không nhập. Thay thế phải xác nhận.
- [x] **BAK-03** Nhập được hai file bản 1. File sai hoặc nhập lỗi giữa chừng thì giữ nguyên dữ liệu cũ.
- [x] **BAK-04** Hiện dung lượng đang dùng. Không cho nhập khi đang chạy chiến dịch.

**Nhận diện giao diện**

- [x] **SEL-01** Kiểm tra hiện từng mục: tìm thấy, không thấy, chưa kiểm tra được kèm việc cần làm.
- [x] **SEL-02** Thử lại phần tử vừa chọn, không khớp thì không lưu.
- [x] **SEL-03** Reset nhận diện; phần nâng cao để sửa, tải xuống, nhập JSON.
- [x] **SEL-04** Chẩn đoán: báo cáo cấu trúc trang, không gồm nội dung tin nhắn và tên khách.

**Quản lý dữ liệu**

- [x] **DAT-01** Reset cấu hình, giữ template, kết nối và phần tử đã chọn.

**Xong khi:** xuất ở máy này, nhập ở máy khác thì có đủ khách, tag, template, ảnh và sổ đã gửi, và chạy lại không gửi trùng.

**Test**
- 正常系: xuất rồi nhập đủ dữ liệu, lọc và xuất lịch sử.
- 異常系: file hỏng, sai phiên bản, thiếu ảnh, hết dung lượng khi nhập, JSON nhận diện sai.
- 境界値: không có lịch sử, 5.000 khách, 50 và 51 dòng, file nhiều ảnh.
