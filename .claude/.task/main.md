# Extension quản lý khách Fanpage và gửi tin khuyến mãi

Tài liệu chính: yêu cầu, quyết định và tiến độ. Chi tiết từng task nằm trong các file `sprint-*.md` cùng thư mục.
Tài liệu này thay cho `docs/PLAN.md` (bản CLI). Bản gốc: `main.original.md`.

## 1. Kết luận trước

- Sản phẩm: Chrome Extension (Manifest V3) dùng nội bộ, không backend, không database.
- Extension có **2 chế độ**, chọn trong tab Cài đặt.
- Chưa có gì được kiểm chứng với Meta. Sprint 0 quyết định chế độ nào làm được.

| | Chế độ API | Chế độ Inbox |
|---|---|---|
| Quét khách | Graph API | Cuộn danh sách hội thoại trên Inbox |
| Gửi | Send API, chỉ khách trong 24 giờ | Mở từng hội thoại, dán template, gửi |
| Định danh khách | `pageId + psid` | `pageId + threadId` |
| Cần đăng nhập OAuth | Có | Không (dùng phiên Facebook đang đăng nhập) |
| Rủi ro khoá Page | Thấp | **Cao**, cần văn bản chấp nhận rủi ro |

Người dùng tự chuyển chế độ. Extension không tự chuyển khi API lỗi, và không dùng chế độ Inbox để gửi tiếp sau khi Meta đã cảnh báo hoặc hạn chế Page.

## 2. Tiến độ

| Sprint | Nội dung | Ước lượng (1 developer) | Trạng thái |
|---|---|---:|---|
| [0](sprint-0.md) | Kiểm chứng (Go/No-Go) | 2–3 ngày | Chưa bắt đầu |
| [1](sprint-1.md) | Nền tảng, tab Cài đặt, đăng nhập | 4–5 ngày | Đang làm (chờ kiểm chứng đăng nhập) |
| [2](sprint-2.md) | Lưu trữ, quét bằng API, sao lưu | 4–5 ngày | Đang làm (chờ kiểm chứng với Meta) |
| [3](sprint-3.md) | Quản lý khách, template, gửi bằng API | 6–8 ngày | Đang làm (chờ kiểm chứng với Meta) |
| [4](sprint-4.md) | Chế độ Inbox: cuộn quét và gửi | 7–9 ngày | Đang làm (chờ thử trên Inbox thật) |
| [5](sprint-5.md) | Kiểm thử và bàn giao | 2–3 ngày | Đang làm (chờ thử với Meta thật) |
| **Tổng** | | **25–33 ngày công** | |

Ước lượng là con số thô, chưa tính thời gian chờ Meta App Review, và sẽ tính lại sau Sprint 0.

Nếu API không dùng được: làm Sprint 1 (bỏ phần OAuth), các task lưu trữ, template, lịch sử, rồi Sprint 4.

Quy ước: đánh dấu `[x]` trong file sprint khi task xong, rồi cập nhật cột Trạng thái (`Chưa bắt đầu` / `Đang làm` / `Xong` / `Bị chặn`).

## 3. Phạm vi

### Trong MVP

1. Tab Cài đặt: chọn chế độ, template, thời gian nghỉ, giới hạn, selector, sao lưu.
2. Đăng nhập Facebook bằng OAuth, chọn Fanpage (chế độ API).
3. Quét và lưu khách (tên, số điện thoại nếu có, thời gian khách nhắn cuối).
4. Tìm kiếm, lọc, xem, sửa, xoá khách; đánh dấu Do Not Contact.
5. Gửi tin theo template, có xác nhận; lịch sử gửi.
6. Export/Import JSON.

### Để sau MVP

- [x] Tự trích địa chỉ từ tin của khách (chế độ API).
- [x] Thống kê khách (trong tab Khách hàng).
- [x] Đánh dấu xác nhận số điện thoại/địa chỉ.
- [x] Khách nhắn từ chối thì tự đánh dấu Không liên hệ (chế độ API).
- [ ] Gửi kèm ảnh.

### Ngoài phạm vi

- Xác định khách đã mua hàng; đơn hàng, thanh toán, giao hàng.
- Backend, database, IndexedDB, Dexie.
- Né hệ thống phát hiện của Meta (ngẫu nhiên hoá để giả người, đổi fingerprint, vượt captcha, v.v.).

## 4. Giao diện

Giao diện làm theo [ext-auto-post-comment](https://github.com/tuanvq95/ext-auto-post-comment): sidebar bên phải trang Facebook (Shadow DOM), thu gọn được bằng mũi tên ở mép hoặc icon extension. Gồm 4 tab **Gửi** | **Khách hàng** | **Cài đặt** | **Lịch sử**; chân sidebar có chấm trạng thái, chế độ đang dùng và phiên bản.

```text
┌ Fanpage Remarketing                 [>] ┐
│ [Gửi] [Khách hàng] [Cài đặt] [Lịch sử]  │
│ Template: [ Khuyến mãi        v ]       │
│ Xem trước: Chào Nguyễn Văn A, ...       │
│ Đã gửi 12 | Bỏ qua 3 | Lỗi 0 | Còn 85   │
│ [Bắt đầu] [Dừng] [Kết thúc] [Reset]     │
│ ● Đang nghỉ 0:24 · Inbox          v0.1  │
└─────────────────────────────────────────┘
```

| Nút | Tác dụng | Chạy lại được không |
|---|---|---|
| Bắt đầu | Xác nhận rồi mở phiên mới | |
| Dừng | Tạm dừng, giữ tiến độ; nút đổi thành **Tiếp tục** | Tiếp tục đúng chỗ |
| Bỏ qua | Bỏ khách hiện tại, sang khách kế | |
| Kết thúc | Đóng phiên, lưu tổng kết vào Lịch sử | Không, phải Bắt đầu phiên mới |
| Reset | Xoá tiến độ và bộ đếm của phiên (hỏi xác nhận) | Không xoá khách, lịch sử, sổ đã gửi |

Không nút nào làm mất **sổ đã gửi**, nên chạy lại không gửi trùng nội dung (mục 7).

Tab Cài đặt làm theo tab SETTINGS của repo trên:

| Thẻ | Nội dung | Chế độ |
|---|---|---|
| Chế độ | Chọn API hoặc Inbox | Cả hai |
| Kết nối API | App ID, đăng nhập, chọn Page, trạng thái quyền | API |
| Template | Thêm, sửa, nhân bản, xoá, bật/tắt | Cả hai |
| Cấu hình gửi | Các khoá ở bảng dưới | Cả hai |
| Cuộn danh sách | `maxEmptyScrolls`, `scrollWaitSec` | Inbox |
| Nhận diện giao diện | Kiểm tra từng selector, bấm "Chọn lại" để chỉ phần tử trên trang | Inbox |
| Dữ liệu | Sao lưu, khôi phục (Gộp hoặc Thay thế), reset cấu hình, xoá lịch sử | Cả hai |

| Khoá | Ý nghĩa | Mặc định tạm | Khoảng |
|---|---|---:|---|
| `delaySec` | Nghỉ giữa hai khách | 30 | 5–3600 |
| `batchLimit` | Số khách mỗi phiên | 50 | 1–200 |
| `sessionBreakMin` | Nghỉ giữa phiên rồi tự chạy tiếp | 15 | 1–1440 |
| `dailyLimit` | Số khách tối đa mỗi ngày | 100 | 1–1000 |
| `cooldownMin` | Chờ sau khi gặp cảnh báo, không tự chạy tiếp | 30 | 1–1440 |
| `autoSubmit` | Tự bấm gửi; tắt thì người dùng tự bấm (chế độ Inbox) | bật | |
| `maxEmptyScrolls` | Cuộn liên tiếp không có khách mới thì dừng | 3 | 1–10 |
| `scrollWaitSec` | Chờ trang tải sau mỗi lần cuộn | 5 | 1–60 |

## 5. Rủi ro và blocker

| Mức | Nội dung | Xử lý |
|---|---|---|
| Blocker | Inbox có thể không nhận thao tác từ content script | Thử ở Sprint 0, không đạt thì bỏ chế độ Inbox |
| Nghiêm trọng | Chế độ Inbox vi phạm điều khoản Meta: Page và tài khoản quản trị có thể bị **khoá vĩnh viễn** | Người chịu trách nhiệm Page xác nhận bằng văn bản trước Sprint 4 |
| Cao | OAuth không có backend chỉ lấy được token ngắn hạn (dự kiến 1–2 giờ, chưa kiểm chứng) vì đổi token dài hạn cần App Secret | Đo ở Sprint 0; đăng nhập lại rồi chạy tiếp. Nếu quá bất tiện, chuyển sang dán Page token |
| Cao | API có thể chỉ trả về người có vai trò trong App | Kiểm tra ở Sprint 0, có thể cần App Review |
| Cao | Nhầm khách trùng tên trên Inbox | Theo ID hội thoại; không xác định chắc thì `SKIPPED` |
| Cao | Một khách được quét ở cả 2 chế độ thành 2 bản ghi, có thể gửi trùng | Ghép bằng `conversationLink` nếu Sprint 0 cho phép; nếu không, cảnh báo khi đổi chế độ giữa chiến dịch |
| Cao | Khách nhận tin quảng cáo không mong muốn, chặn hoặc báo cáo Page | Do Not Contact, nội dung có cách từ chối, giới hạn mỗi phiên và mỗi ngày |
| Trung bình | Giao diện Facebook thay đổi | Kiểm tra và chọn lại selector trong Cài đặt; dừng ngay khi không nhận ra |
| Trung bình | Service Worker bị dừng giữa chừng | Checkpoint, `chrome.alarms` |
| Trung bình | API chỉ trả khoảng 20 tin gần nhất mỗi hội thoại | Chấp nhận thiếu số điện thoại trong tin cũ |

## 6. Công nghệ và kiến trúc

Manifest V3, React, TypeScript, Vite, sidebar chèn bằng content script, `chrome.storage.local`.

```text
Sidebar (React, Shadow DOM): Gửi | Khách hàng | Cài đặt | Lịch sử
        | message passing
Service Worker: auth, scanner, sender, message router
        |                    |                      |
Meta Graph API        chrome.storage        Content script trên Inbox
(chế độ API)          (dùng chung)          (chế độ Inbox)
```

```text
public/manifest.json
src/
  background/serviceWorker.ts
  content/inboxScanner.ts, inboxSender.ts, filler.ts, selectors.ts, picker.ts
  api/auth.ts, metaApi.ts
  storage/storage.ts
  services/scanner.ts, phone.ts, customerService.ts, templateService.ts, sender.ts
  content/sidebar.tsx
  components/Send.tsx, Customers.tsx, Settings.tsx, History.tsx
  types/index.ts
  App.tsx, main.tsx
```

- Graph client đã chuyển sang `src/api/metaApi.ts`; code CLI cũ không còn.
- Từ repo tham khảo, chuyển sang TypeScript: cách dán nội dung vào ô soạn (`filler.js`), chọn lại selector (`registry.js`, `picker.js`), bố cục tab SETTINGS (`view-settings.js`).

## 7. Quy tắc nghiệp vụ

**Khách hàng**

- Chế độ API: lưu khi có hội thoại và PSID hợp lệ. Chế độ Inbox: lưu khi đọc được ID hội thoại.
- Không gộp hai khách vì trùng tên hoặc số điện thoại.
- Quét lại không tạo trùng, không ghi đè dữ liệu đã có hoặc đã sửa tay.
- Danh sách được lưu lại. Lần quét sau chỉ thêm khách mới; khách đã quét thì không xử lý lại (chế độ API vẫn cập nhật `lastInboundAt` khi hội thoại có tin mới).
- "Đã quét" không có nghĩa là "đã gửi": mỗi chiến dịch nhắm toàn bộ danh sách đã lưu, cả cũ lẫn mới, trừ người đã nhận đúng nội dung đó.
- Số điện thoại chỉ trích từ tin của khách, không lấy tin của shop.
- Không lưu nội dung hội thoại.
