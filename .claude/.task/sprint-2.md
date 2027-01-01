# Sprint 2: Template có ảnh và link

Phụ thuộc: Sprint 1. Không cần chờ Sprint 0.
Mục tiêu: soạn template đầy đủ như repo mẫu. Tham khảo: `view-template-editor.js`, `templates.js`, `preview.js`, `filler.js`, `service-worker.js`.

## Đã có sẵn

- Thêm, sửa, nhân bản, xoá, bật/tắt: [Templates.tsx](../../src/components/Templates.tsx).
- Biến `{{customerName}}`, `{{phone}}`, `{{address}}`, kiểm tra biến lạ, mã băm nội dung: [templateService.ts](../../src/services/templateService.ts).

## Trạng thái

Đã code. Còn lại:

- Template có ảnh đã gửi được trên trang giả (Sprint 4). Trên Facebook thật còn chờ S0-08.
- TPL-03: bản nhân bản dùng chung ảnh với bản gốc, ảnh chỉ bị xoá khi không còn template nào dùng. Ảnh của chiến dịch đang chạy cũng được giữ lại.
- Cần người dùng thử: cấp quyền rồi tải ảnh từ URL thật.
- File export cấu hình đã kèm ảnh.

## Task

**Ảnh**

- [x] **TPL-01** Tải ảnh từ máy, chọn nhiều file: JPG, PNG, WEBP, GIF, mỗi file tối đa 8MB, tối đa 10 ảnh mỗi template. Số ảnh chỉnh lại theo kết quả S0-08.
- [x] **TPL-02** Nén về JPEG, cạnh dài tối đa 1280px, thử chất lượng 0.85, 0.7, 0.55 đến khi đủ nhỏ. GIF động thành ảnh tĩnh, báo cho người dùng biết.
- [x] **TPL-03** Lưu mỗi ảnh ở key `image:<id>`. Xoá hoặc sửa template thì dọn ảnh không còn dùng; nhân bản thì sao chép ảnh. Không xoá ảnh mà chiến dịch chưa xong đang dùng.
- [x] **TPL-04** Thêm ảnh bằng URL. Service Worker tải ảnh: chỉ http/https, chặn địa chỉ nội bộ, tối đa 8MB, chờ tối đa 15 giây.
- [x] **TPL-05** Trang cấp quyền tải ảnh URL (`optional_host_permissions`); thiếu quyền thì có nút mở trang này.
- [x] **TPL-06** Ảnh nhỏ 2 cột, nút xoá, đếm "3/10 ảnh", báo lỗi khi ảnh không tải được. Sắp lại thứ tự ảnh.

**Nội dung**

- [x] **TPL-07** Màn hình soạn riêng thay cho form nằm trong danh sách; có Huỷ và Lưu, hỏi lại khi bỏ thay đổi.
- [x] **TPL-08** Thêm mô tả, danh sách link (mỗi dòng một link, tối đa 10), vị trí link đầu hoặc cuối tin.
- [x] **TPL-09** Thêm biến `{{date}}`, `{{datetime}}`, `{{custom_text}}`, `{{links}}`, `{{link1}}`…`{{link10}}`. Bấm nút để chèn tại con trỏ.
- [x] **TPL-10** Cho phép template chỉ có ảnh hoặc chỉ có link. Chữ sau khi ghép link tối đa 2000 ký tự.
- [x] **TPL-11** Dòng template hiện đoạn đầu nội dung, số ảnh, số link.

**Xem trước và chống trùng**

- [x] **TPL-12** Khung xem trước cập nhật khi gõ, dùng khách mẫu; hiện chữ, link, ảnh và biến còn thiếu. Tab Gửi dùng lại khung này với khách thật.
- [x] **TPL-13** Mã băm gồm chữ, link và ảnh. Template chỉ có chữ phải ra đúng mã cũ, có test giữ điều này.
- [x] **TPL-14** Template cũ không có trường mới vẫn mở và gửi được.

**Xong khi:** tạo template có chữ, 2 link, 3 ảnh; đóng mở Chrome vẫn còn; xem trước đúng; xoá template thì ảnh không còn chiếm chỗ.

**Test**
- 正常系: tải 1 và nhiều ảnh, ảnh URL, link đầu/cuối/giữa tin, nhân bản.
- 異常系: file không phải ảnh, ảnh hỏng, URL nội bộ, URL không có quyền, hết dung lượng, nội dung chứa HTML (phải hiện như chữ thường).
- 境界値: 10 và 11 ảnh, đúng 8MB, 2000 và 2001 ký tự, 10 và 11 link, template rỗng.
