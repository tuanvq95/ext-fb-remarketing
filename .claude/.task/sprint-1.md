# Sprint 1: Giao diện mới và dọn nền

Phụ thuộc: không. Mục tiêu: panel bên trái giống repo mẫu, chỉ còn một cách gửi là Inbox.

## Đã có sẵn

- Sidebar React trong Shadow DOM, 4 tab, nhớ trạng thái: [App.tsx](../../src/App.tsx), [sidebar.tsx](../../src/content/sidebar.tsx).
- OAuth, chọn Page, lưu token: [auth.ts](../../src/api/auth.ts), [connection.ts](../../src/background/connection.ts). Chưa thử với Meta thật (S0-10).
- Lưu cấu hình, kiểm tra khoảng giá trị: [settings.ts](../../src/storage/settings.ts).

## Task

**Giao diện**

- [x] **UI-01** Chuyển panel sang mép trái: `left: 0`, rộng `min(360px, 100vw)`, cao `100vh`, viền và bóng ở bên phải. Trượt ra ngoài bên trái khi thu gọn.
- [x] **UI-02** Nút thu gọn 22×56px ở mép phải panel, đổi chiều mũi tên; khi thu gọn thì sát mép trái màn hình.
- [x] **UI-03** Chuyển hệ màu, chữ, thẻ, nút, công tắc, chip, tab, ô nhập, khung lỗi từ `styles.js` của repo mẫu sang [styles.css](../../src/styles.css).
- [x] **UI-04** Bộ icon SVG, icon cho 4 tab và các nút; icon extension 16/32/48/128 trong manifest.
- [x] **UI-05** Chân panel: chấm trạng thái xanh/vàng/đỏ, nội dung thông báo, phiên bản.
- [x] **UI-06** Panel tự thu gọn khi chọn phần tử trên trang, chọn xong hoặc bấm Esc thì mở lại.

**Dọn nền**

- [x] **BASE-01** Bỏ gửi bằng Send API: phần gửi trong `sender.ts` (nay là [session.ts](../../src/background/session.ts)), POST trong `metaApi.ts`, `eligibility.ts` và test liên quan. Giữ các hàm phiên dùng chung (`setState`, `archive`, tạm dừng, kết thúc, reset).
- [x] **BASE-02** Bỏ chọn chế độ API/Inbox. Tab Khách hàng có hai cách lấy khách: API (chính) và cuộn Inbox (dự phòng).
- [x] **BASE-03** Cấu hình `version: 2` theo `main.md` mục 4: thêm `maxPerHour`, `sendFrom`, `sendTo`, `inactiveDays`; đổi mặc định và khoảng giá trị của `delaySec`, `batchLimit`, `sessionBreakMin`, `dailyLimit`.
- [x] **BASE-04** Chuyển dữ liệu bản 1 sang bản 2: giữ giá trị người dùng đã đặt, khách, template và sổ đã gửi. Phiên gửi API dở dang thì đóng lại.
- [x] **BASE-05** Rà quyền: OAuth chỉ xin quyền cần cho việc đọc; không bỏ quyền nào khi chưa kiểm tra lại việc quét.

## Ghi chú khi làm

- Số trong cấu hình bản 1 đúng bằng mặc định cũ (30 giây, 50 khách, 15 phút, 100 khách/ngày) được đổi sang mặc định mới. Số đã tự đặt khác thì giữ.
- `inactiveDays` đã lưu trong cấu hình, chưa có ô nhập: bộ lọc dùng nó nằm ở Sprint 3.
- Kiểu chip chưa chuyển vì chưa có chỗ dùng; làm cùng template ở Sprint 2.
- Khung giờ gửi được kiểm tra lại ngay trước khi ghi sổ từng khách, không chỉ lúc tính giờ nghỉ.
- BASE-05: giữ đủ 4 quyền OAuth hiện có, chưa kiểm chứng với Meta thật (S0-10).
- **Chưa kiểm tra:** cài bản này lên Chrome với trang Facebook thật, màn hình hẹp hơn 360px, nâng cấp từ dữ liệu thật của bản cũ.

**Xong khi:** so cạnh repo mẫu thấy cùng kích thước và kiểu, chỉ khác bên trái; nâng từ bản cũ không mất dữ liệu; test, lint và build đạt.

**Test**
- 正常系: mở, thu gọn, đổi tab, tải lại trang vẫn nhớ trạng thái; nâng dữ liệu bản 1.
- 異常系: Facebook xoá phần tử panel thì gắn lại; dữ liệu cấu hình hỏng thì về mặc định.
- 境界値: màn hình rộng 360px và hẹp hơn; giá trị cấu hình ở hai đầu khoảng; `sendFrom` bằng `sendTo`.
