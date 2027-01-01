# Extension quản lý khách Fanpage và gửi tin theo chiến dịch

Tài liệu chính: yêu cầu đã chốt, thiết kế và tiến độ. Chi tiết từng task nằm trong các file `sprint-*.md` cùng thư mục.
Bản gốc: [main.original.md](main.original.md) (giữ nguyên). Chỗ nào hai file khác nhau thì theo file này, lý do ở mục 2.

## 1. Kết luận trước

- Chrome Extension (Manifest V3) dùng nội bộ, không backend, không database.
- **Lấy khách bằng Meta API, gửi bằng giao diện Meta Business Inbox.** Không gửi bằng Send API.
- Gửi cho **toàn bộ khách đã lưu**, không giới hạn 24 giờ. Hội thoại nào Inbox không cho nhập tin thì bỏ qua và ghi lý do.
- Giữ code React + TypeScript hiện có và cải tiến, không viết lại.
- Giao diện theo repo [ext-auto-post-comment](https://github.com/tuanvq95/ext-auto-post-comment), panel đặt **bên trái**.
- **Điểm chưa biết lớn nhất:** ID từ API có mở đúng hội thoại trên Inbox không. Sprint 0 trả lời; chưa đạt thì chưa làm Sprint 4.

## 2. Quyết định đã chốt (2027-01-01)

| # | Quyết định | Khác bản gốc |
|---|---|---|
| 1 | Gửi cho toàn bộ khách, kể cả quá 24 giờ | Mục 1.1, 5.4, 8.4 yêu cầu chỉ gửi khách đủ điều kiện theo chính sách |
| 2 | Bỏ gửi bằng Send API (đã thử: chỉ gửi được khách trong 24 giờ) | Giống bản gốc |
| 3 | Giữ React + TypeScript, sidebar trong trang | Mục 2 và 13 ghi JavaScript, popup và trang riêng |
| 4 | Giữ quét bằng cách cuộn Inbox làm dự phòng | Bản gốc không có |
| 5 | Thêm từ Autoinbox: lọc theo thời gian và số điện thoại, tag nội bộ, khung giờ gửi | Bản gốc không có |
| 6 | Template có ảnh, link, xem trước và các tính năng như repo mẫu (mục 5) | Mở rộng mục 7 |
| 7 | Xác minh hội thoại ngay lúc gửi, không mở trước toàn bộ URL | Mục 8.4 bắt xác minh trước, tức mở mỗi khách 2 lần |
| 8 | Lưu dữ liệu ảnh, không lưu đường dẫn file | Mục 12.4 lưu `image_path`, extension không tự đọc lại được |
| 9 | Giữ "Không liên hệ", sổ chống gửi trùng, giới hạn mỗi ngày | Bản gốc không nhắc |
| 10 | Mục tiêu tốc độ: **500 khách mỗi giờ**, có cài đặt giới hạn tốc độ | Ví dụ mục 9.4 (nghỉ 30 giây, 20 khách/phiên, nghỉ 300 giây) chỉ đạt khoảng 80 khách mỗi giờ |
| 11 | Người chạy chịu trách nhiệm về rủi ro với Page; **không** cần ô tick xác nhận trách nhiệm | |
| 12 | Hiện dùng 1 máy, 1 Page. Chuyển máy bằng xuất và nhập file, không đồng bộ tự động | Bản gốc yêu cầu nhiều Page: vẫn lưu theo `pageId`, phần nhiều Page làm sau |
| 13 | Mở hội thoại bằng URL trước, không được mới quét Inbox | |

## 3. Tiến độ

| Sprint | Nội dung | Phụ thuộc | Trạng thái |
|---|---|---|---|
| [0](sprint-0.md) | Kiểm chứng mở hội thoại và gửi qua Inbox | Không | Đang làm (API đã lấy được khách) |
| [1](sprint-1.md) | Giao diện mới bên trái, dọn Send API, nâng cấu hình | Không | Đã code, test đạt; chờ thử trên Chrome thật |
| [2](sprint-2.md) | Template có ảnh và link | Sprint 1 | Đã code và test tự động, chưa thử trên Facebook thật |
| [3](sprint-3.md) | Khách hàng: đồng bộ, lọc, tag, URL Inbox | Sprint 1; phần URL cần Sprint 0 | Đã code và test tự động, chưa thử trên Facebook thật |
| [4](sprint-4.md) | Chiến dịch và gửi tự động qua URL | **Sprint 0 đạt**, Sprint 2, 3 | Đã code và test tự động trước khi có kết quả Sprint 0, chưa gửi thử trên Facebook thật |
| [5](sprint-5.md) | Lịch sử, sao lưu, nhận diện giao diện | Sprint 2, 4 | Đã code và test tự động, chưa thử trên Facebook thật |
| [6](sprint-6.md) | Kiểm thử thật và bàn giao | Tất cả | Đang làm: xong phần không cần Page thật, đã đóng gói 0.2.0; còn QA-01, QA-02 |

Sprint 1 và 2 không cần chờ Sprint 0.

Quy ước: đánh dấu `[x]` khi task xong, rồi cập nhật cột Trạng thái (`Chưa bắt đầu` / `Đang làm` / `Xong` / `Bị chặn`). Task chỉ chạy trên trang giả thì chưa tính là xong nếu task đó yêu cầu thử với Meta thật.

## 4. Giao diện

Sidebar chèn vào trang Facebook và Business Inbox (Shadow DOM), kích thước và kiểu theo repo mẫu:

| Thuộc tính | Giá trị |
|---|---|
| Vị trí | Cố định, sát mép **trái**, từ đỉnh đến đáy màn hình |
| Rộng | `min(360px, 100vw)` |
| Nút thu gọn | 22×56px, giữa chiều cao, ở mép phải của panel; thu gọn thì nằm sát mép trái màn hình |
| Bật/tắt | Nút ở mép hoặc icon extension, nhớ trạng thái |

Panel nằm đè lên trang, nên che menu và danh sách hội thoại của Inbox. Khi bấm "Chọn lại" phần tử, panel tự thu gọn rồi mở lại.

Thứ tự các thẻ theo `ext-auto-post-comment` (tab TASK, SETTINGS, LỊCH SỬ), thêm tab **Khách** vì mẫu không có phần quản lý khách:

| Tab | Các thẻ từ trên xuống | Khác mẫu |
|---|---|---|
| Gửi | Chiến dịch, Template, Người nhận, Nội dung, Xem trước nội dung, Điều khiển, Phiên hiện tại, Giới hạn hiện tại, Đã chạy | "Chiến dịch" thay "Chế độ"; "Người nhận" thay "Phạm vi" |
| Khách | Cách quét, Điều khiển quét, Trạng thái quét, Thống kê, Bộ lọc, Danh sách khách | Mẫu không có |
| Cài đặt | Kết nối Meta, Template tin nhắn, Cấu hình gửi, Nhận diện giao diện Inbox, Sao lưu & khôi phục, Quản lý dữ liệu | Thêm "Kết nối Meta" ở đầu vì hay phải đăng nhập lại |
| Lịch sử | Lịch sử gửi (lọc, tìm, xuất, xoá), Chiến dịch, Từng khách | Thêm danh sách chiến dịch |

Màn hình soạn template nằm trong tab Cài đặt: thông tin, Hình ảnh, Xem trước, rồi Huỷ và Lưu template ở cuối. Sang tab khác thì phần đang soạn và phần đang nhập ở tab Gửi vẫn còn.

| Nút | Tác dụng |
|---|---|
| Xem trước | Cuộn tới tin đúng như khách nhận, gồm ảnh |
| Bắt đầu | Hiện bản tóm tắt người nhận và nội dung, bấm xác nhận rồi mới chạy |
| Tạm dừng, Tiếp tục | Giữ tiến độ, chạy tiếp đúng chỗ |
| Kết thúc | Đóng chiến dịch, lưu tổng kết, không chạy tiếp được |
| Reset | Xoá tiến độ trên màn hình. Không xoá khách, lịch sử, sổ đã gửi |
| Bỏ qua khách kế tiếp | Chỉ hiện khi đang có phiên |

**Nội dung** cho sửa tạm tin của riêng chiến dịch, lưu trong `campaign.content`, không đổi template. Nội dung khác thì tính là tin khác khi xét gửi trùng.

**Khách hàng** hiển thị dạng thẻ vì 9 cột ở mục 5.2 bản gốc không vừa 360px. Thẻ có ô chọn, ảnh đại diện, tên, lần nhắn cuối, tag, trạng thái gửi. PSID, Conversation ID và nút mở Inbox nằm trong phần chi tiết.

| Khoá | Ý nghĩa | Mặc định | Khoảng |
|---|---|---:|---|
| `maxPerHour` | Giới hạn tốc độ gửi (khách/giờ) | 500 | 10–1000 |
| `delaySec` | Nghỉ tối thiểu giữa hai khách | 2 | 1–3600 |
| `batchLimit` | Số khách mỗi phiên | 500 | 1–1000 |
| `sessionBreakMin` | Nghỉ giữa phiên rồi tự chạy tiếp | 5 | 1–1440 |
| `dailyLimit` | Số khách tối đa mỗi ngày | 1000 | 1–10000 |
| `sendFrom`, `sendTo` | Khung giờ gửi trong ngày; ngoài khung thì chờ | 08:00–21:00 | |
| `cooldownMin` | Chờ sau cảnh báo của Meta, không tự chạy tiếp | 30 | 1–1440 |
| `autoSubmit` | Tự bấm gửi; tắt thì người dùng tự bấm | bật | |
| `inactiveDays` | Không nhắn quá số ngày này thì coi là "lâu không tương tác" | 90 | 1–3650 |
| `autoSync` | Tự quét bổ sung khi mở trình duyệt | tắt | |
| `maxEmptyScrolls`, `scrollWaitSec` | Dùng khi quét bằng cách cuộn Inbox | 3, 5 | 1–10, 1–60 |

### Tốc độ

Mục tiêu **500 khách/giờ**, tức 7,2 giây cho mỗi khách, tính cả mở hội thoại, điền, tải ảnh, xác nhận và nghỉ.

- `maxPerHour` giới hạn tốc độ: hai lần bắt đầu gửi cách nhau ít nhất `3600 / maxPerHour` giây. Xử lý xong sớm thì chờ cho đủ, xử lý chậm hơn thì không dồn bù.
- `delaySec` là khoảng nghỉ tối thiểu sau mỗi khách. Giá trị nào làm chậm hơn thì theo giá trị đó.
- Với `delaySec` 2 giây, phần xử lý phải xong trong khoảng 5,2 giây. Mở URL có tải lại trang nên chưa chắc đạt; S0-11 đo.
- Không đổi lấy tốc độ bằng cách bỏ xác minh đúng khách, bỏ xác nhận đã gửi hoặc bỏ ghi sổ.

## 5. Tính năng lấy từ repo mẫu

| Tính năng | Extension hiện tại | Sprint |
|---|---|---|
| Tải ảnh từ máy, thêm ảnh bằng URL, xoá, xem ảnh nhỏ | Đã có | 2 |
| Nén ảnh về JPEG, cạnh dài tối đa 1280px | Đã có | 2 |
| Mô tả template, danh sách link, vị trí link | Đã có | 2 |
| Chèn biến bằng nút, biến ngày giờ, nội dung nhập thêm | Đã có | 2 |
| Xem trước trực tiếp khi soạn | Đã có | 2 |
| Màn hình soạn riêng, dòng tóm tắt số ảnh và link | Đã có | 2 |
| Kiểu thẻ, nút, icon, thông báo, chân panel | Kiểu đơn giản, panel 340px bên phải | 1 |
| Lọc, tìm, xuất JSON trong Lịch sử | Chỉ có danh sách phiên | 5 |
| Kiểm tra từng phần tử, Reset, Chẩn đoán, sửa JSON | Chỉ có Kiểm tra và Chọn | 5 |
| Sao lưu một file, chọn phần cần nhập, xem dung lượng | Hai file riêng | 5 |
| Trang cấp quyền tải ảnh từ URL | Đã có | 2 |
| Sửa tạm nội dung khi chạy, không đổi template; thứ tự thẻ và nút như mẫu | Sắp xếp khác mẫu | Sau sprint 6 |

Không lấy: đăng nhóm, comment bài viết, và khoảng nghỉ ngẫu nhiên (mục 11.4 bản gốc không cho đặt tốc độ nhằm né hệ thống chống spam). Giữ khoảng nghỉ cố định.

## 6. Phạm vi

**Làm:** kết nối Meta, nhiều Page, đồng bộ khách, tìm/lọc/tag, template có ảnh, chiến dịch, gửi qua Inbox, lịch sử, sao lưu.

**Không làm:** video và tài liệu đính kèm, tag từ Pancake, lọc theo từ khoá trong tin nhắn, chatbot, đơn hàng, backend, né hệ thống phát hiện của Meta (giả người, đổi fingerprint, vượt captcha).

## 7. Kiến trúc

```text
Sidebar (React, Shadow DOM, bên trái)
        | message
Service Worker: đồng bộ khách | điều khiển chiến dịch | lưu trữ
        |                            |
   Meta Graph API          chuyển tab Inbox sang URL của khách
   (chỉ đọc)                         |
                           Content script: xác minh, điền, đính ảnh, gửi, báo kết quả
```

**Thay đổi chính:** hiện tại vòng lặp gửi nằm trong trang Inbox. Mở URL cho từng khách làm trang tải lại và vòng lặp mất. Vì vậy Service Worker giữ hàng đợi; mỗi lần trang tải xong, content script chỉ xử lý đúng một khách.

Luồng cho một khách:

1. Service Worker kiểm tra: còn trong khung giờ, chưa đủ giới hạn ngày, không "Không liên hệ", chưa nhận nội dung này.
2. Ghi bước `OPENING`, chuyển tab sang URL của khách.
3. Content script xác minh ID trên URL và tên khách.
4. Điền nội dung, đính ảnh, chờ ảnh tải xong, kiểm tra lại lần cuối.
5. Ghi `SENDING` và sổ đã gửi, rồi mới bấm gửi.
6. Thấy tin hiện trong hội thoại thì `SENT`; không chắc thì `UNKNOWN`.
7. Nghỉ theo cấu hình, sang khách kế.

Trang tải lại ở bước `OPENING` thì làm lại khách đó. Trang tải lại ở `SENDING` thì ghi `UNKNOWN`, không gửi lại.

URL Inbox:

```text
https://business.facebook.com/latest/inbox/all/?asset_id={PAGE_ID}&mailbox_id={PAGE_ID}&selected_item_id={ID}&thread_type=FB_MESSAGE
```

`{ID}` lấy từ trường nào của API do Sprint 0 quyết định. Không tự suy từ PSID khi chưa kiểm chứng.

**Thứ tự mở hội thoại:**

1. Mở bằng URL.
2. URL không mở được, mở sai người hoặc khách chưa có ID: đưa vào hàng đợi dự phòng, chưa gửi.
3. Hết lượt URL thì quét danh sách Inbox một lần để tìm các khách còn lại, đối chiếu ID và tên rồi mới gửi. Không tìm thấy thì `SKIPPED`.

### Cấu trúc trang Inbox thật

Đọc từ HTML người dùng cung cấp (2027-01-01), gồm danh sách và một hội thoại đang mở:

| Thành phần | Nhận diện |
|---|---|
| Vùng danh sách | `[data-pagelet="BizP13NInboxUinifiedThreadListView"]`, bên trong có khung cuộn |
| Một dòng hội thoại | `[data-maiba-contact-id][data-maiba-contact-type="fb_user"]` |
| ID khách trên Inbox | Giá trị `data-maiba-contact-id` |
| Tên khách | `[data-surface$="/lib:thread_title"]` trong dòng |
| Giờ tin cuối | `abbr.timestamp[data-utime]`, tính bằng giây |
| Đầu hội thoại đang mở | `[data-pagelet="BizInboxDetailViewHeaderSectionWrapper"]`; tên khách là chữ thường bên trong, không có thuộc tính riêng |
| Ô soạn tin | `[contenteditable="true"][role="textbox"][data-lexical-editor="true"]` |
| Nút gửi | `[role="button"][aria-label="Gửi"]`; có vẻ bị ẩn khi ô soạn trống, lúc đó hiện "Gửi lượt thích" |
| Nút đính kèm | `[role="button"][aria-label="Đính kèm file"]`; mở hộp thoại chọn file của trình duyệt (người dùng báo). Mẫu không có sẵn `input[type=file]`, nhưng có vùng thả "Kéo liên kết/tệp vào đây" |
| Vùng tin nhắn | `[role="region"]` có `aria-label` bắt đầu bằng "Vùng chứa danh sách tin nhắn" |
| Một tin nhắn | `[data-message-id]`, giá trị dạng `mid.$…`, mỗi tin một mã |
| Ảnh đã gửi | Liên kết có `aria-label` bắt đầu bằng "Hình ảnh đính kèm:", nằm trong tin; nhiều ảnh gửi cùng lúc chung một tin |
| Dấu đã xem | `img[alt*="đã xem lúc"]`, nằm ngoài tin |

- Đầu hội thoại còn có nút Spam, Xoá, Theo dõi, Đã đọc, Xong: không được bấm. Khi lấy tên phải loại chữ của các nút này.
- Emoji trong tin là `<img alt="☕️">`, không phải chữ. So nội dung phải đọc cả `alt`.
- Tin của khách có ảnh đại diện (`img[alt="<tên khách>"]`) bên cạnh, tin của Page thì không. Ngoài ra chỉ khác nhau ở class.
- Ảnh và chữ gửi cùng lượt nằm ở hai tin riêng, nên phải xác nhận từng phần.
- Mẫu chưa có tin lỗi, nên chưa biết Facebook báo gửi lỗi như thế nào.
- Danh sách chỉ dựng các dòng gần vùng nhìn thấy (trong mẫu: 13 trên 25 dòng), nên phải đọc trong lúc cuộn và nhớ theo ID.
- Dòng không có liên kết chứa ID. Hai thẻ `a[href="#"]` trong dòng là nút **"Chuyển đến thư mục Xong"** và **"Đánh dấu là theo dõi"**, không được bấm.
- Không dùng tên class (`x1ypdohk`…) vì chúng do Facebook tự sinh và dễ đổi.
- `selected_item_id` trên URL **trùng** `data-maiba-contact-id` của dòng khách đó (người dùng kiểm tra trên trang thật, 2027-01-01). Quét danh sách là có ID để mở bằng URL.
- Không thấy dòng có ID đang mở **không** có nghĩa là sai khách: dòng đó có thể chưa được dựng vì chưa cuộn tới. Khi mở bằng URL, xác minh bằng ID trên URL và tên ở đầu hội thoại, không dựa vào danh sách.
- Chưa biết ID này có trùng PSID của API không. S0-04 kiểm tra.
- Nếu không trùng PSID: quét danh sách để lấy ID, rồi ghép với khách API khi **cả tên và giờ tin cuối** khớp duy nhất một người. Không chắc thì không ghép.

## 8. Quy tắc nghiệp vụ

**Khách hàng**

- Khoá: `pageId + psid`. Khách chỉ quét từ Inbox thì dùng `pageId + threadId`.
- Quét lại chỉ thêm khách mới và cập nhật thông tin thay đổi; không ghi đè dữ liệu sửa tay, không xoá khách cũ.
- Không gộp khách vì trùng tên hoặc số điện thoại.
- `lastInboundAt` là tin cuối do **khách** gửi, không tính tin của shop.
- Không lưu nội dung hội thoại.

**Gửi tin**

- Không tự gửi sau khi quét. Mỗi chiến dịch phải xem trước và xác nhận.
- Người nhận: mọi khách đã chọn, không lọc 24 giờ. Giao diện vẫn hiện số khách quá 24 giờ để người dùng biết rủi ro.
- Inbox không cho nhập tin thì `RESTRICTED`, sang khách kế. 5 khách liên tiếp như vậy thì tạm dừng, vì có thể giao diện đã đổi hoặc Page bị hạn chế.
- Sai hội thoại thì không gửi, chuyển sang hàng đợi dự phòng; vẫn không tìm đúng người thì `SKIPPED`.
- Thiếu ảnh hoặc ảnh chưa tải xong thì **không gửi phần chữ**.
- Mỗi khách nhận mỗi chiến dịch tối đa một lần; không gửi lại cùng nội dung ở chiến dịch khác.
- Mã băm nội dung tính cả chữ, link và ảnh. Template chỉ có chữ phải cho ra mã như hiện tại để sổ cũ còn hiệu lực.
- Ghi sổ **trước** khi bấm gửi. Không ghi được thì không gửi. `SENT`, `SENDING`, `UNKNOWN` đều tính là đã gửi.
- Kết thúc, Reset, xoá lịch sử, xoá khách, nhập sao lưu đều không làm mất sổ đã gửi.
- Gặp cảnh báo của Meta thì dừng cả chiến dịch và chờ `cooldownMin`. Không tự chạy tiếp.
- Gửi tuần tự, mỗi lúc một chiến dịch, trong một tab.

Trạng thái gửi: `PENDING`, `OPENING`, `SENDING`, `SENT`, `FAILED`, `SKIPPED`, `RESTRICTED`, `UNKNOWN`.
Trạng thái chiến dịch: `DRAFT`, `RUNNING`, `PAUSED`, `DONE`, `ENDED`.

**Bảo mật**

- Không nhúng App Secret. Không ghi token hay dữ liệu khách ra log.
- Token nằm trong `chrome.storage.session`, không có trong file sao lưu.
- Không commit `.env`, `data/`, file export.

## 9. Dữ liệu

Lưu trong `chrome.storage.local` (quyền `unlimitedStorage`), xuất ra JSON. Không dùng `chrome.storage.local.clear()`.

| Key | Nội dung |
|---|---|
| `settings` | Cấu hình, template (không gồm dữ liệu ảnh) |
| `image:<id>` | Dữ liệu một ảnh. Để riêng để không phải đọc ảnh mỗi lần đọc cấu hình |
| `customers`, `history:<khách>` | Khách và lịch sử liên hệ |
| `campaigns` | Chiến dịch: tên, Page, bản chụp template, người nhận, số đếm |
| `sendSessions` | Các phiên đã kết thúc, gồm cả phiên chỉ quét |
| `sendState` | Hàng đợi và khách đang xử lý |
| `sentLedger`, `sendGuard` | Sổ đã gửi; giới hạn ngày và cooldown |
| `scanState`, `scanSynced` | Tiến độ quét; mốc để quét bổ sung |

```json
{
  "template": {
    "id": "t1", "name": "Khuyến mãi", "description": "", "content": "Chào {{customerName}}, ...",
    "links": ["https://example.com"], "linkPosition": "END",
    "images": [
      { "id": "img1", "name": "promotion.jpg" },
      { "id": "img2", "url": "https://example.com/a.jpg" }
    ],
    "enabled": true, "createdAt": 0, "updatedAt": 0
  },
  "customerThem": { "avatarUrl": "", "tags": ["VIP"], "threadId": "", "urlStatus": "pending" },
  "campaign": {
    "id": "c1", "name": "Khuyến mãi tháng 1", "pageId": "123", "status": "DRAFT",
    "template": {}, "recipientKeys": ["123:456"],
    "counts": { "sent": 0, "failed": 0, "skipped": 0, "restricted": 0, "unknown": 0 },
    "createdAt": 0, "startedAt": 0, "endedAt": 0
  }
}
```

`threadId` là ID Inbox. `urlStatus`: `pending`, `valid`, `invalid`, `mismatch`.
Cấu hình nâng lên `version: 2`; bản 1 được chuyển tự động, file sao lưu bản 1 vẫn nhập được.
File sao lưu mới là `version: 3`, một file cho mọi dữ liệu, không có token; chi tiết ở [Sprint 5](sprint-5.md).

## 10. Rủi ro

| Mức | Nội dung | Xử lý |
|---|---|---|
| **Nghiêm trọng** | Gửi quảng cáo cho khách quá 24 giờ và tự động hoá Inbox có thể vi phạm chính sách Meta: Page và tài khoản quản trị có thể bị **hạn chế hoặc khoá** | Đã chọn chấp nhận. Người chạy chịu trách nhiệm; dừng ngay khi Meta cảnh báo |
| **Blocker** | ID từ API có thể không khớp URL Inbox | Sprint 0; không khớp thì quét Inbox lấy ID rồi vẫn mở bằng URL (ID trong danh sách đã xác nhận trùng URL) |
| Trung bình | Một số khách cũ có thể không nhận được tin | Người dùng đã gửi tay được cho khách im lặng hơn 30 ngày (S0-06). Khách nào lỗi thì ghi `FAILED` hoặc `UNKNOWN` |
| Cao | Inbox có thể không nhận ảnh đính bằng script | Sprint 0 thử trước |
| **Nghiêm trọng** | Tốc độ 500 khách/giờ dễ bị Meta coi là spam | `maxPerHour` chỉnh được, tăng dần số lượng, giới hạn ngày, dừng ngay khi có cảnh báo; không làm phần né phát hiện |
| Cao | Không đạt tốc độ mong muốn, nhất là tin có ảnh | S0-11 đo trước khi làm Sprint 4 |
| Cao | Nhầm khách trùng tên | Phải khớp cả ID và tên |
| Cao | Khách chặn hoặc báo cáo Page | Không liên hệ, nội dung có cách từ chối, giới hạn mỗi ngày |
| Cao | Token đăng nhập ngắn hạn | Chỉ ảnh hưởng đồng bộ, không ảnh hưởng gửi |
| Trung bình | Facebook đổi giao diện | Chọn lại phần tử trong Cài đặt; dừng khi không nhận ra |
| Trung bình | Ảnh làm đầy bộ nhớ hoặc file sao lưu lớn | Nén, giới hạn số ảnh, hiện dung lượng |

Autoinbox nói cách của họ "không vi phạm chính sách", nhưng đó là quảng cáo của bên bán, chưa được kiểm chứng.

## 11. Tiêu chí nghiệm thu

`[x]` là đã đạt với test tự động. Mục còn trống phải thử trên Facebook thật, xem [Sprint 6](sprint-6.md).

- [ ] Panel bên trái, rộng 360px, thu gọn được, chạy trên Facebook và Business Inbox.
- [ ] Kết nối Meta, chọn Page, đồng bộ nhiều lần không trùng khách.
- [x] Tìm, lọc theo thời gian, số điện thoại, tag; chọn nhiều khách.
- [x] Tạo template có chữ, link và nhiều ảnh; xem trước đúng; đóng mở Chrome không mất ảnh.
- [ ] Mở đúng hội thoại của từng khách; sai khách thì không gửi.
- [ ] Gửi được chữ kèm ảnh cho khách trong và ngoài 24 giờ nếu Inbox cho phép; không cho phép thì bỏ qua và ghi lý do.
- [x] Nghỉ giữa khách, giữa phiên, khung giờ và giới hạn ngày chạy đúng.
- [ ] Đạt 500 khách/giờ trên Page thật; đổi `maxPerHour` thì tốc độ đổi theo và không vượt mức đã đặt.
- [ ] Tạm dừng, tải lại trang, đóng Chrome rồi chạy tiếp không ai nhận trùng.
- [x] Lịch sử lọc và xuất được; xuất ở máy này, nhập ở máy khác đủ dữ liệu, gồm ảnh và sổ đã gửi.

## 12. Cần bổ sung

1. HTML của một tin gửi lỗi, nếu gặp.
2. So ID Inbox với PSID từ API (S0-04).
