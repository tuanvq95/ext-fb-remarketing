# Hướng dẫn sử dụng Fanpage Remarketing

> File khách hàng chứa thông tin cá nhân: không gửi cho người ngoài, không commit.

## Cài đặt

1. Giải nén file `fanpage-remarketing-<phiên bản>.zip` vào một thư mục cố định.
2. Mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked**, trỏ tới thư mục đó.
3. Tải lại trang Facebook, bấm mũi tên ở mép phải để mở sidebar.

**Cập nhật bản mới:** xuất backup, chép đè vào đúng thư mục cũ, bấm **Reload** ở `chrome://extensions`.
Không bấm **Remove**: gỡ extension là mất dữ liệu và mất sổ đã gửi.

## Dùng hằng ngày (chế độ API)

1. **Cài đặt**: đăng nhập Facebook, chọn Fanpage (lần đầu xem mục "Kết nối API" trong README).
2. **Khách hàng**: **Bắt đầu quét**.
3. **Gửi**: chọn template, xem trước, **Bắt đầu**. Giữ Chrome mở.
4. **Lịch sử**: xem kết quả.

Chế độ Inbox: xem mục "Chế độ Inbox" trong README. Chế độ này có thể khiến Page bị khoá vĩnh viễn.

## Khi có sự cố

| Hiện tượng | Xử lý |
|---|---|
| "Phiên đăng nhập hết hạn" | **Cài đặt** → Đăng nhập lại, rồi bấm **Tiếp tục** |
| "Meta chặn hoặc giới hạn gửi" | Dừng gửi trong ngày, kiểm tra cảnh báo trên Page |
| "Không có khách nào đủ điều kiện" | Quét lại; khách quá 24 giờ hoặc đã nhận nội dung này thì không gửi được |
| Kết quả "Không rõ" | Mở Inbox kiểm tra; nếu chưa nhận thì gửi tay |
| "Đã đủ N khách hôm nay" | Bấm **Tiếp tục** vào ngày mai |
| Inbox: không thấy danh sách, ô soạn, nút gửi | Facebook đổi giao diện: **Nhận diện giao diện** → **Chọn** lại |
| Inbox: "Ô soạn đang có chữ" | Xoá chữ trong ô rồi **Tiếp tục** |
| Sidebar không hiện | Tải lại trang Facebook; kiểm tra extension đang bật |

## Khách yêu cầu không nhận tin

**Khách hàng** → mở khách → tick **Không liên hệ** → **Lưu**. Nên làm ngay, trước đợt gửi tiếp theo.

Khi quét bằng API, một số câu từ chối được tự đánh dấu, nhưng không bắt hết được mọi cách nói.

## Sao lưu

**Cài đặt** → **Dữ liệu** → xuất cả hai file, ít nhất sau mỗi đợt gửi.
