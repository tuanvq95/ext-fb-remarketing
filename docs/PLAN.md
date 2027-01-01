# Plan: Tool nội bộ quét khách và gửi tin khuyến mãi cho Fanpage

> **Bản cũ, đã được thay thế.** File này mô tả công cụ CLI và cách gửi bằng Send API, không còn dùng.
> Kế hoạch hiện tại: [.claude/.task/main.md](../.claude/.task/main.md).

## 1. Kết luận trước

- Quét danh sách khách: làm được bằng Meta Graph API.
- Gửi cho khách trong 24 giờ: làm được bằng Send API.
- Gửi cho khách quá 24 giờ: **API không cho phép**. Chỉ còn cách tự động hoá giao diện Inbox trên trình duyệt, và **chưa xác minh được là gửi được**. Sprint 0 quyết định phần này.

## 2. Rủi ro và blocker

| Mức | Nội dung | Xử lý |
|---|---|---|
| Blocker | Inbox có thể chặn gửi cho khách quá hạn | Gửi tay thử ở Sprint 0 |
| Nghiêm trọng | Tự động hoá Inbox vi phạm điều khoản Meta: Page và tài khoản quản trị có thể bị **khoá vĩnh viễn** | Người chịu trách nhiệm Page xác nhận bằng văn bản trước Sprint 3 |
| Cao | Khách nhận tin quảng cáo không mong muốn, chặn hoặc báo cáo Page | Danh sách không liên hệ, nội dung có cách từ chối |
| Cao | API có thể chỉ trả về người có vai trò trong App | Kiểm tra ở Sprint 0, nếu vậy cần App Review |
| Trung bình | Giao diện Facebook thay đổi làm hỏng phần gửi | Gom selector vào một file, dừng ngay khi không nhận ra giao diện |
| Trung bình | API chỉ trả khoảng 20 tin gần nhất mỗi hội thoại | Chấp nhận thiếu số điện thoại trong tin cũ |

## 3. Kiến trúc

```text
CLI
 |
Node.js 24 ── SQLite (khách, chiến dịch, lịch sử gửi)
 |                |
 |                +── Export CSV
 +── Graph API: quét khách, gửi tin trong 24 giờ
 +── Trình duyệt (Playwright): gửi tin quá 24 giờ (chỉ khi Sprint 0 đạt)
```

Tool chỉ chạy khi cần, không đồng bộ nền.

## 4. Quy tắc nghiệp vụ

- Định danh khách: `pageId + psid`.
- Chạy quét lại: chỉ thêm khách mới; khách cũ chỉ cập nhật thời gian tương tác, không ghi đè dữ liệu đã sửa tay.
- Mỗi khách nhận mỗi chiến dịch tối đa một lần.
- Ghi trạng thái `SENDING` trước khi gửi. Trạng thái: `SENT`, `FAILED`, `UNKNOWN`, `SKIPPED`.
- `UNKNOWN` không tự gửi lại.
- Luôn xem trước và xác nhận trước khi gửi.
- Dừng cả đợt khi có cảnh báo hoặc lỗi từ Meta.
- Không làm phần né hệ thống phát hiện của Meta.

## 5. Sprint

### Sprint 0: Kiểm chứng (Go/No-Go)

- [ ] Gửi tay từ Inbox cho khách đã im lặng: 2 ngày, 10 ngày, hơn 30 ngày.
- [ ] Tạo Meta App, lấy Page token.
- [ ] Gọi Conversations API, đối chiếu số khách với Inbox.

**Đạt khi:** có kết quả rõ cho cả ba việc.

| Kết quả gửi tay | Hướng đi |
|---|---|
| Gửi được cho khách quá hạn | Làm đủ Sprint 1 đến 4 |
| Không gửi được | Bỏ Sprint 3; khách cũ tiếp cận bằng Custom Audience |

### Sprint 1: Quét và lưu khách

- [ ] Cấu hình token, khởi tạo SQLite.
- [ ] Lấy toàn bộ hội thoại (pagination, rate limit, lỗi token).
- [ ] Trích số điện thoại từ tin của khách.
- [ ] Xem danh sách, xuất CSV.

**Đạt khi:** chạy lần hai không tạo khách trùng và báo đúng số khách mới.

### Sprint 2: Chiến dịch và gửi trong 24 giờ

- [ ] Mẫu tin có biến tên khách.
- [ ] Danh sách không liên hệ.
- [ ] Xem trước, xác nhận, gửi tuần tự qua Send API.
- [ ] Lịch sử gửi.

**Đạt khi:** chạy lại cùng chiến dịch không gửi trùng.

### Sprint 3: Gửi quá 24 giờ qua trình duyệt

**Điều kiện bắt đầu:** Sprint 0 đạt và đã có văn bản chấp nhận rủi ro khoá Page.

- [ ] Mở trình duyệt, người dùng tự đăng nhập.
- [ ] Mở đúng hội thoại, kiểm tra đúng khách trước khi gửi.
- [ ] Gửi theo đợt có giới hạn số lượng, có nút dừng.
- [ ] Dùng chung lịch sử gửi và danh sách không liên hệ.

**Đạt khi:** thử trên tài khoản của nội bộ, không gửi nhầm, không gửi trùng.

### Sprint 4: Kiểm thử và bàn giao

- [ ] 正常系: quét, gửi, chạy lại.
- [ ] 異常系: token hết hạn, mất mạng giữa lúc gửi, giao diện thay đổi.
- [ ] 境界値: đúng mốc 24 giờ, 0 khách, tin dài tối đa.
- [ ] Hướng dẫn sử dụng.

## 6. Cần chốt

1. Ai chịu trách nhiệm Page và xác nhận rủi ro?
2. Số khách hiện có khoảng bao nhiêu?
3. Mỗi đợt khuyến mãi muốn gửi trong bao lâu?
