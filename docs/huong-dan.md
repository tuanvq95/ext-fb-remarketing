# Hướng dẫn sử dụng Fanpage Remarketing

> **Rủi ro cần biết:** gửi tin hàng loạt qua Inbox có thể vi phạm chính sách Meta. Page và tài khoản quản trị có thể
> bị hạn chế hoặc khoá. Thấy cảnh báo trên Page thì dừng ngay, không chạy tiếp trong ngày.

## 1. Cài đặt

1. Giải nén `fanpage-remarketing-<phiên bản>.zip` vào một thư mục cố định.
2. Mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked**, trỏ tới thư mục đó.
3. Tải lại trang Facebook, bấm mũi tên ở **mép trái** để mở panel.

**Cập nhật bản mới:**

1. Kết thúc chiến dịch đang chạy.
2. Xuất file sao lưu (bản 0.1.0 thì xuất cả hai file).
3. Chép đè bản mới vào đúng thư mục cũ, bấm **Reload** ở `chrome://extensions`, rồi tải lại trang Facebook.

Không bấm **Remove**: gỡ extension là mất khách, template và sổ đã gửi, sau đó có thể gửi trùng.

Lên từ bản 0.1.0: khách, template và sổ đã gửi được giữ. Hãy xem lại mục **Cấu hình gửi**, vì số bạn từng tự đặt vẫn
giữ nguyên, còn số chưa đổi thì lấy mặc định mới.

## 2. Chuẩn bị

Trong tab **Cài đặt**:

1. **Kết nối:** nhập App ID, **Đăng nhập Facebook**, chọn Fanpage. Lần đầu phải tạo Meta App: làm
   theo mục [Kết nối Meta](../README.md#kết-nối-meta) trong README.
2. **Template tin nhắn:** bấm **Thêm**.
   - Bấm tên biến để chèn, ví dụ `{{customerName}}` là tên khách.
   - Link: mỗi dòng một link. Ảnh: **Tải ảnh từ máy**, tối đa 10 ảnh.
   - Khách thiếu dữ liệu của một biến (ví dụ chưa có địa chỉ) thì bị bỏ qua, không nhận tin thiếu chữ.
3. **Cấu hình gửi:** tốc độ, giới hạn mỗi ngày và khung giờ.

Trong tab **Khách**:

1. Ở **Cách quét** chọn **Bằng API**, bấm **Quét**.
2. Mở Inbox của Page, cuộn danh sách lên đầu, rồi chọn **Từ Inbox** và bấm **Quét**. Bước này lấy ID để mở
   thẳng từng hội thoại khi gửi. Trong lúc quét không chuyển sang Page khác.

## 3. Chạy lần đầu

Làm đúng thứ tự, chưa ổn bước nào thì dừng ở bước đó.

1. Mở một hội thoại trong Inbox. Vào **Cài đặt** → **Nhận diện giao diện Inbox** → **Kiểm tra**.
   Mục nào có dấu ✗ thì bấm **Chọn lại** rồi bấm vào phần tử đó trên trang.
2. Tắt **Tự động bấm gửi**. Ở tab **Khách** chọn 1–2 người đã đồng ý nhận tin.
3. Tab **Gửi**: **Người nhận** chọn **Đã chọn**, bấm **Bắt đầu**, rồi **Xác nhận gửi**.
4. Extension điền sẵn tin. Kiểm tra đúng khách, đúng chữ, đủ ảnh, rồi tự bấm nút gửi của Facebook.
5. Tab **Lịch sử** phải ghi **Đã gửi**.
6. Bật lại **Tự động bấm gửi**, tăng dần: 10, 50, 200, rồi 500 khách. Sau mỗi mức, kiểm tra Page có cảnh báo không.

## 4. Gửi chiến dịch

1. Tab **Khách**: lọc và chọn khách, hoặc bỏ qua để gửi toàn bộ.
2. Tab **Gửi**: chọn template và người nhận. Muốn đổi chữ cho riêng đợt này thì sửa ở mục **Nội dung**, template không
   đổi theo. Xem trước rồi bấm **Bắt đầu**.
3. Đọc bảng xác nhận: số khách, bao nhiêu người bị loại và vì sao, thời gian dự kiến. Đúng thì bấm **Xác nhận gửi**.
4. Giữ tab Inbox mở và không dùng tab đó. Extension tự chuyển qua từng hội thoại.

| Nút | Tác dụng |
|---|---|
| Tạm dừng / Tiếp tục | Dừng rồi chạy tiếp đúng chỗ |
| Bỏ qua khách kế tiếp | Chỉ hiện khi đang có chiến dịch |
| Kết thúc | Đóng chiến dịch, không chạy tiếp được |
| Reset | Xoá tiến độ trên màn hình |

Không nút nào làm khách đã nhận bị gửi lại. Cùng một nội dung thì mỗi khách chỉ nhận một lần; sửa template thì tính là
tin mới.

| Trạng thái | Ý nghĩa |
|---|---|
| Đã gửi | Tin đã hiện trong hội thoại |
| Bỏ qua | Không liên hệ, thiếu dữ liệu, hoặc không tìm thấy khách |
| Bị chặn | Inbox không cho nhập tin với khách này |
| Lỗi | Xem lý do trong **Lịch sử**. Lỗi chắc chắn chưa gửi thì có nút **Gửi lại khách lỗi** trong tab **Gửi** |
| Không rõ | Có thể đã gửi. Bấm **Mở Inbox** để kiểm tra, chưa có thì gửi tay. Extension không tự gửi lại |

## 5. Khi có sự cố

| Hiện tượng | Xử lý |
|---|---|
| "Meta cảnh báo, đã dừng" | Dừng trong ngày, kiểm tra Page. Giảm tốc độ và số khách trước khi chạy lại |
| "Phiên đăng nhập hết hạn" khi quét | **Cài đặt** → **Đăng nhập lại**, rồi **Tiếp tục** |
| "Đã mất đăng nhập Facebook" | Đăng nhập Facebook trong tab Inbox, rồi **Tiếp tục** |
| "Trang Inbox đã đóng hoặc tải lại" | Mở lại Inbox, bấm **Tiếp tục** |
| "Trang đang mở Page khác" | Mở Inbox của đúng Page, bấm **Tiếp tục** |
| "Ô soạn đang có chữ hoặc ảnh" | Gửi hoặc xoá phần đó, rồi **Tiếp tục** |
| "Đã đủ N khách hôm nay" | Bấm **Tiếp tục** vào ngày mai |
| "khách liên tiếp không nhập được tin" | Mở thử một khách. Nếu không có ô nhập, Page có thể đang bị hạn chế: dừng lại |
| "Lỗi liên tiếp" hoặc "Không thấy danh sách hội thoại" | **Cài đặt** → **Nhận diện giao diện Inbox** → **Kiểm tra**, chọn lại mục có dấu ✗ |
| Không tự sửa được nhận diện | Bấm **Chẩn đoán** ở cùng chỗ và gửi file cho người phụ trách. File không có tin nhắn hay tên khách |
| Panel không hiện | Tải lại trang Facebook; kiểm tra extension đang bật |

## 6. Khách không muốn nhận tin

Tab **Khách** → mở khách → tick **Không liên hệ** → **Lưu**. Làm ngay, trước chiến dịch tiếp theo.

Khi quét bằng API, một số câu từ chối như "đừng gửi nữa" được tự đánh dấu, nhưng không bắt được mọi cách nói.

## 7. Sao lưu và chuyển máy

**Cài đặt** → **Sao lưu & khôi phục** → **Xuất file**. Nên làm sau mỗi chiến dịch.

Sang máy mới: cài extension, chọn **Nhập từ file**, xem nội dung, bấm **Nhập**, rồi đăng nhập lại.

- **Gộp:** giữ dữ liệu đang có, chỉ thêm phần còn thiếu.
- **Thay thế:** bỏ dữ liệu đang có của phần đó.
- **Không nhập:** bỏ qua phần đó.

Sổ đã gửi luôn được gộp để không gửi trùng. Không chạy chiến dịch ở hai máy cùng lúc: hai máy không biết nhau đã gửi
cho ai.

File sao lưu có thông tin cá nhân của khách: không gửi cho người ngoài.
