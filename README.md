# Fanpage Remarketing (nội bộ)

Chrome Extension quản lý khách đã nhắn tin cho Fanpage và gửi tin khuyến mãi theo template.
Kế hoạch và tiến độ: [.claude/.task/main.md](.claude/.task/main.md).
Hướng dẫn cho người dùng: [docs/huong-dan.md](docs/huong-dan.md).

## Trạng thái

Đã có: chế độ API (đăng nhập, quét, gửi trong 24 giờ), chế độ Inbox (quét và gửi trên trang), quản lý khách,
template, lịch sử, sao lưu.
**Chưa chế độ nào được kiểm chứng với Meta thật.** Chế độ Inbox mới chạy trên trang giả.

## Cài đặt

Cần Node.js 22.13 trở lên.

```bash
npm install
npm run build     # ra thư mục dist/
npm test
npm run lint
npm run package   # test, build rồi đóng gói zip vào release/ (Windows)
```

1. Mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked**, trỏ tới `dist/`.
2. Mở Facebook (tải lại tab đang mở), bấm mũi tên ở mép phải hoặc icon extension.

Extension ID cố định: `ejfghcnnhdnnmbcliamphahjkiibgmnp`.

## Kết nối API (chế độ API)

1. Tạo Meta App, thêm Facebook Login.
2. Khai báo redirect URI `https://ejfghcnnhdnnmbcliamphahjkiibgmnp.chromiumapp.org/`.
3. Bật luồng đăng nhập phía client (implicit); tắt "Require app secret" cho API.
4. Trong tab Cài đặt: nhập App ID, **Đăng nhập Facebook**, chọn Fanpage.

Quyền xin: `pages_show_list`, `pages_messaging`, `pages_read_engagement`, `pages_manage_metadata`.
Token chỉ nằm trong `chrome.storage.session`, đóng Chrome là phải đăng nhập lại.

Không nhập App Secret vào extension. Không commit dữ liệu khách.

## Quét khách

Tab **Khách hàng** → **Bắt đầu quét**. Lần sau chỉ thêm khách mới và cập nhật hội thoại có tin mới.
Có Tạm dừng, Tiếp tục, Huỷ. Gặp lỗi mạng, rate limit hoặc hết phiên đăng nhập thì tự tạm dừng.
Tin nhắn mới đến trong lúc quét có thể làm lệch phân trang; hội thoại bị sót sẽ được lấy ở lần quét sau.

## Gửi tin

1. Tab **Cài đặt**: tạo template, chỉnh thời gian nghỉ và giới hạn.
2. **Gửi thử trước:** tab **Khách hàng** chọn một tài khoản nội bộ, sang tab **Gửi**, tick "Chỉ gửi khách đã chọn".
3. Tab **Gửi**: xem số khách đủ điều kiện và nội dung, bấm **Bắt đầu**.

| Nút | Tác dụng |
|---|---|
| Dừng / Tiếp tục | Tạm dừng rồi chạy tiếp đúng chỗ |
| Bỏ qua | Bỏ khách kế tiếp trong hàng đợi |
| Kết thúc | Đóng phiên, lưu vào Lịch sử |
| Reset | Xoá tiến độ phiên |

- Chỉ gửi được khách nhắn trong 24 giờ, tính theo **lần quét gần nhất**. Hãy quét trước khi gửi.
- Khách đã nhận một nội dung thì không nhận lại, kể cả sau Reset. Sửa nội dung template thì tính là tin mới.
- Trạng thái "Không rõ": mất mạng giữa lúc gửi. Kiểm tra trong Inbox, extension không tự gửi lại.
- Meta chặn hoặc giới hạn: cả đợt dừng và phải chờ hết thời gian cooldown.

## Chế độ Inbox

> Tự động gửi trên Inbox vi phạm điều khoản Meta. Page và tài khoản quản trị có thể bị **khoá vĩnh viễn**.
> Cần người chịu trách nhiệm Page chấp nhận bằng văn bản trước khi chạy thật.

**Chuẩn bị**

1. Tab **Cài đặt**: chọn chế độ Inbox, tạo template.
2. Mở Inbox của Page, mở một hội thoại.
3. Mục **Nhận diện giao diện**: bấm **Chọn** cho từng phần tử (dòng hội thoại trước, rồi tên trong dòng;
   với nút gửi hãy gõ vài chữ cho nút hiện ra, chọn xong thì xoá), sau đó **Kiểm tra trên trang này**.

**Chạy thử lần đầu**

1. Bấm **Chỉ quét**, sang tab **Khách hàng** chọn một tài khoản nội bộ.
2. Tắt **Tự động bấm gửi**, ở tab **Gửi** tick **Chỉ gửi khách đã chọn**.
3. Bấm **Bắt đầu**: extension dán sẵn nội dung, bạn kiểm tra đúng khách rồi tự bấm gửi.
4. Lịch sử của khách phải ghi `SENT`. Nếu ghi `UNKNOWN` thì chọn lại "Vùng chứa các tin nhắn".

**Lưu ý**

- **Chỉ quét** lưu danh sách mà không gửi. Dòng không có liên kết thì phải mở ra để lấy ID, hội thoại sẽ
  bị đánh dấu đã đọc.
- Cuộn danh sách lên đầu trước khi chạy, giữ tab hiển thị.
- Tải lại hoặc đóng tab thì đợt gửi tạm dừng, bấm **Tiếp tục** để chạy tiếp.
- Ô soạn đang có chữ, không xác minh được khách, hoặc Facebook hiện cảnh báo thì dừng.
- Dòng đang hiện đúng nội dung sắp gửi được coi là đã gửi.

## Thông tin khách

Khi quét bằng API, extension gợi ý số điện thoại và địa chỉ từ tin của khách; hãy kiểm tra rồi tick
**đã xác nhận**. Khách nhắn các câu như "đừng gửi nữa", "stop" được tự đánh dấu **Không liên hệ**, kèm ghi chú.

## Sao lưu

Tab **Cài đặt** → **Dữ liệu**. Khôi phục có hai cách: **Gộp** (giữ dữ liệu hiện có, điền chỗ trống) hoặc
**Thay thế** (vẫn giữ cờ Do Not Contact). File khách hàng chứa thông tin cá nhân.

## Review: hạn chế và đề xuất

### Chặn tiến độ

| Vấn đề | Đề xuất |
|---|---|
| Sprint 0 chưa làm: chưa biết Meta có cho đăng nhập, đọc hội thoại, hay thao tác trên Inbox không | Làm S0-02 đến S0-10 **trước Sprint 2** |
| App loại Business có thể dùng "Facebook Login for Business" (`config_id` thay cho `scope`) | Kiểm tra khi tạo Meta App, sửa `src/api/auth.ts` nếu cần |
| Domain Inbox chưa xác định; manifest đang khai 3 domain Facebook | Chốt ở S0-10 rồi bỏ domain thừa |

### Cần bổ sung trước khi gửi thật

| Vấn đề | Đề xuất | Sprint |
|---|---|---|
| Nhận diện từ chối nhận tin chỉ theo một số cụm từ và chỉ khi quét bằng API | Vẫn cần người kiểm tra Inbox và tick **Không liên hệ** | - |
| Chrome làm chậm timer ở tab chạy nền, đợt gửi Inbox có thể kéo dài hơn cấu hình | Giữ tab hiển thị | - |
| Chưa biết trình soạn của Facebook có nhận nội dung dán từ extension, và URL có chứa ID hội thoại | Chạy thử lần đầu theo mục "Chế độ Inbox" | 4 |
| Khách trùng tên giữa hai chế độ bị bỏ qua | Ghép bản ghi bằng liên kết hội thoại sau khi kiểm chứng S0-04 | 4 |
| Khách yêu cầu xoá dữ liệu: sổ đã gửi vẫn giữ PSID | Cho phép xoá hẳn khỏi sổ theo yêu cầu, hoặc lưu mã băm của PSID | 3 |

### Giới hạn chấp nhận

- Chống gửi trùng chỉ đúng trong một máy; không biết tin nhân viên gửi tay.
- Một khách quét ở cả hai chế độ có thể thành hai bản ghi.
- Chế độ Inbox vi phạm điều khoản Meta, Page có thể bị khoá vĩnh viễn.
- API chỉ trả khoảng 20 tin gần nhất mỗi hội thoại (chưa kiểm chứng lại).

### Tài liệu

- Ước lượng 25–33 ngày công chưa tính phần nút điều khiển, sổ đã gửi và các đề xuất trên.
- `docs/PLAN.md` mô tả bản CLI cũ, nên xoá hoặc ghi rõ là đã thay thế.
