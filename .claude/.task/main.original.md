import pypandoc

md = r"""# PLAN: FACEBOOK FANPAGE CUSTOMER MANAGER EXTENSION

## 1. Mục tiêu dự án

Xây dựng Chrome Extension để quản lý khách hàng đã từng nhắn tin cho Facebook Fanpage.

### Chức năng chính

1. Kết nối Facebook Fanpage thông qua Meta API.
2. Quét danh sách hội thoại mà Meta API cho phép truy cập.
3. Lấy danh sách người đã từng nhắn tin cho Fanpage.
4. Thu thập thông tin khách hàng: PSID, tên, số điện thoại, địa chỉ và thời gian tương tác gần nhất nếu có.
5. Lưu và quản lý khách hàng trên máy người dùng.
6. Tìm kiếm, lọc, xem và chỉnh sửa thông tin khách hàng.
7. Tạo và quản lý mẫu tin nhắn.
8. Chọn khách hàng, xem trước nội dung và gửi tin qua Messenger Platform API.
9. Theo dõi lịch sử gửi tin.
10. Sao lưu và phục hồi dữ liệu JSON.

### Không thuộc phạm vi

- Không xác định khách đã mua hàng hay chưa.
- Không phân tích bằng chứng mua hàng.
- Không quản lý đơn hàng, thanh toán hoặc giao hàng.
- Không cần khách có số điện thoại hoặc địa chỉ mới được lưu.
- Không dùng database, IndexedDB hoặc Dexie.
- Không xây dựng backend riêng trong MVP.

**Điều kiện lưu khách:** có hội thoại với Fanpage và có PSID hợp lệ. Số điện thoại, địa chỉ và tên là thông tin bổ sung, có thể để trống.

---

## 2. Công nghệ và kiến trúc

| Thành phần | Công nghệ |
|---|---|
| Chrome Extension | Manifest V3 |
| Frontend | React + TypeScript |
| Build | Vite |
| Giao diện | Chrome Side Panel |
| Facebook integration | Meta Graph API / Messenger Platform |
| Background | Chrome Extension Service Worker |
| Local storage | `chrome.storage.local` |
| Data format | JSON |
| Backend | Không sử dụng trong MVP |
| Database | Không sử dụng |

### Sơ đồ kiến trúc

```text
+--------------------------------------+
|          Chrome Side Panel           |
|              React UI                |
| Dashboard / Customers / Templates    |
| Send Messages / Settings             |
+-------------------+------------------+
                    |
                    v
+--------------------------------------+
|       Chrome Extension Runtime       |
|                                      |
| Scanner | Extractor | Sender         |
| Service Worker | Message Router      |
+---------------+----------------------+
                |
        +-------+-------+
        |               |
        v               v
+---------------+  +-------------------+
|    Meta API   |  | chrome.storage    |
| Page / Inbox  |  | Settings          |
| Send Message  |  | Customers         |
+---------------+  +-------------------+
```

### Nguyên tắc kiến trúc

- Chỉ sử dụng API chính thức của Meta; không đọc DOM Facebook và không gọi private endpoint.
- Giao diện trao đổi với Service Worker qua message passing.
- Service Worker điều phối scanner và sender; không giả định worker luôn chạy liên tục.
- Lưu checkpoint để có thể tiếp tục công việc sau khi Service Worker bị dừng.
- Gửi tin tuần tự, có xác nhận của người dùng.
- Không nhúng Meta App Secret trong mã extension.
- Token không được đưa vào file backup mặc định hoặc log.

---

## 3. Phạm vi chức năng chi tiết

### 3.1. Facebook Integration

- Đăng nhập Facebook theo OAuth flow được Meta hỗ trợ.
- Lấy danh sách Fanpage mà tài khoản có quyền quản lý.
- Cho phép chọn Fanpage.
- Lấy và kiểm tra Page Access Token.
- Kiểm tra quyền truy cập API cần thiết.
- Hiển thị trạng thái kết nối.
- Cho phép kết nối lại khi token hết hạn hoặc bị thu hồi.

Các quyền cần xác minh theo endpoint và loại ứng dụng Meta đang sử dụng. Không mặc định rằng chỉ cần một bộ permission cố định cho mọi trường hợp. Cần kiểm tra quyền đọc hội thoại, quản lý webhook nếu sử dụng và quyền gửi tin; đồng thời kiểm tra Page task của người dùng.

### 3.2. Conversation Scanner

- Lấy danh sách hội thoại từ Page Conversations API.
- Xử lý pagination cho danh sách hội thoại.
- Lấy thông tin participant và PSID.
- Đọc tin nhắn trong phạm vi API cho phép.
- Thu thập tên và thời gian tương tác nếu API cung cấp.
- Quét tuần tự theo từng hội thoại.
- Hiển thị tổng số đã xử lý, thành công và lỗi.
- Hỗ trợ Pause, Resume và Cancel.
- Lưu checkpoint để tiếp tục sau khi worker bị dừng.
- Hỗ trợ quét bổ sung để cập nhật hội thoại mới.
- Không tạo khách hàng trùng khi quét lại.

**Lưu ý:** Không cam kết quét được toàn bộ lịch sử hiển thị trong Facebook Inbox trước khi kiểm chứng giới hạn API, quyền truy cập và dữ liệu thực tế của Page.

### 3.3. Customer Data Extractor

Trích xuất thông tin khách từ dữ liệu API và nội dung tin nhắn có thể truy cập:

| Trường | Nguồn/cách xử lý |
|---|---|
| PSID | Participant của hội thoại |
| Tên | Profile/participant nếu API cung cấp |
| Số điện thoại | Nhận diện bằng pattern, sau đó chuẩn hóa |
| Địa chỉ | Nhận diện nội dung có khả năng là địa chỉ |
| Conversation ID | Hội thoại tương ứng |
| Last message time | Thời gian tin nhắn gần nhất nếu API cung cấp |

Quy tắc:

- Khách có PSID hợp lệ được lưu, kể cả khi thiếu tên, số điện thoại hoặc địa chỉ.
- Thông tin trích xuất chỉ là gợi ý; cho phép người dùng chỉnh sửa và xác nhận.
- Không tự suy đoán thông tin còn thiếu.
- Không lưu toàn bộ nội dung hội thoại nếu không cần thiết.
- Không phân tích khách đã mua hàng.

### 3.4. Customer Management

- Hiển thị danh sách khách đã từng nhắn tin.
- Tìm kiếm theo tên, PSID và số điện thoại.
- Lọc khách có/chưa có số điện thoại.
- Lọc khách có/chưa có địa chỉ.
- Lọc khách đã/chưa được liên hệ.
- Xem chi tiết khách.
- Chỉnh sửa tên, số điện thoại, địa chỉ và ghi chú.
- Đánh dấu số điện thoại/địa chỉ đã xác nhận.
- Đánh dấu không liên hệ (Do Not Contact).
- Xóa khách hàng.
- Xem lịch sử gửi tin.

Định danh chính: `pageId + psid`. Không tự động gộp hai PSID khác nhau chỉ vì có cùng số điện thoại.

### 3.5. Template Management

- Tạo, sửa và xóa mẫu tin nhắn.
- Bật/tắt mẫu tin.
- Xem trước nội dung.
- Hỗ trợ các biến:
  - `{{customerName}}`
  - `{{phone}}`
  - `{{address}}`

Ví dụ:

```text
Chào {{customerName}},

Shop muốn gửi anh/chị một số thông tin mới.
Anh/chị có quan tâm không ạ?

Cảm ơn anh/chị!
```

Nếu biến không có dữ liệu, giao diện phải cảnh báo hoặc yêu cầu người dùng xử lý trước khi gửi.

### 3.6. Message Sender

Luồng gửi tin:

1. Người dùng chọn một hoặc nhiều khách.
2. Chọn mẫu tin nhắn.
3. Extension render nội dung theo từng khách.
4. Hiển thị nội dung xem trước.
5. Kiểm tra điều kiện gửi theo chính sách Meta.
6. Người dùng xác nhận.
7. Extension gửi tuần tự từng người nhận.
8. Lưu kết quả vào lịch sử liên hệ.

Trạng thái gửi:

- `PENDING`
- `SENDING`
- `SENT`
- `FAILED`
- `SKIPPED`
- `RESTRICTED`
- `UNKNOWN`

Quy tắc an toàn:

- Không tự gửi ngay sau khi quét.
- Không gửi cho khách đã bật `doNotContact`.
- Không mặc định khách từng nhắn tin là có thể nhận tin marketing bất kỳ lúc nào.
- Kiểm tra cửa sổ nhắn tin và các trường hợp ngoại lệ được Meta cho phép.
- Nếu request timeout và chưa rõ Meta đã nhận tin hay chưa, đánh dấu `UNKNOWN` và đối soát trước khi retry để tránh gửi trùng.
- Không dùng message tag hoặc cơ chế ngoại lệ sai mục đích để gửi quảng cáo.

### 3.7. Dashboard

Hiển thị:

| Chỉ số | Ý nghĩa |
|---|---|
| Total Customers | Tổng khách đã lưu |
| Has Phone | Khách có số điện thoại |
| Has Address | Khách có địa chỉ |
| Missing Information | Khách thiếu một hoặc nhiều thông tin |
| Contacted | Khách đã được gửi tin thành công |
| Not Contacted | Khách chưa được gửi tin thành công |

Ngoài ra hiển thị:

- Trạng thái kết nối Fanpage.
- Trạng thái scanner.
- Tiến độ quét.
- Số hội thoại đã xử lý.
- Số lỗi khi quét.
- Tiến độ gửi tin.

---

## 4. Thiết kế lưu trữ

Chỉ quản lý **hai nhóm dữ liệu logic**: Settings và Customers.

### 4.1. Settings

Lưu cấu hình Page, cấu hình scanner, bộ lọc, template và checkpoint cần thiết.

```json
{
  "version": 1,
  "facebook": {
    "pageId": "",
    "pageName": ""
  },
  "scanner": {
    "scanDelayMs": 1000,
    "autoResume": true,
    "checkpoint": null
  },
  "templates": [
    {
      "id": "template_001",
      "name": "Chăm sóc khách hàng",
      "content": "Chào {{customerName}}, shop xin chào anh/chị!",
      "enabled": true
    }
  ],
  "preferences": {
    "theme": "light",
    "language": "vi"
  }
}
```

### 4.2. Customers

```json
{
  "version": 1,
  "data": [
    {
      "id": "customer_001",
      "pageId": "page_001",
      "psid": "123456789",
      "conversationId": "conversation_001",
      "name": "Nguyen Van A",
      "phone": "0901234567",
      "address": "123 Nguyen Trai, Q5, HCM",
      "phoneVerified": false,
      "addressVerified": false,
      "lastMessageAt": 1798700000000,
      "scannedAt": 1798700000000,
      "contactStatus": "NOT_CONTACTED",
      "doNotContact": false,
      "contactHistory": [],
      "note": "",
      "updatedAt": 1798700000000
    }
  ]
}
```

### 4.3. Storage implementation

- Sử dụng `chrome.storage.local`.
- Hai key dữ liệu nghiệp vụ: `settings` và `customers`.
- Không dùng IndexedDB, Dexie hoặc database.
- Export thành `settings.json` và `customers.json`.
- Import phải kiểm tra JSON syntax, schema và version.
- Có xác nhận trước khi ghi đè dữ liệu.
- Không export access token mặc định.
- Không sử dụng `chrome.storage.local.clear()` vì có thể xóa cả dữ liệu khác của extension.
- Theo dõi dung lượng và xử lý quota errors.
- Nếu danh sách khách lớn, có thể chia dữ liệu nội bộ thành các chunk/key nhỏ nhưng vẫn giữ hai nhóm dữ liệu logic và hai file backup.

**Phân biệt:** `chrome.storage.local` không tự tạo hai file JSON trong thư mục Windows. Hai file JSON là định dạng Export/Import; dữ liệu hoạt động được lưu trong Chrome Extension Storage.

---

## 5. Cấu trúc project

Giữ cấu trúc gọn, chỉ tách file theo trách nhiệm chính.

```text
facebook-customer-extension/
├── public/
│   └── manifest.json
├── src/
│   ├── background/
│   │   └── serviceWorker.ts
│   ├── api/
│   │   └── metaApi.ts
│   ├── storage/
│   │   └── storage.ts
│   ├── services/
│   │   ├── scanner.ts
│   │   ├── analyzer.ts
│   │   ├── customerService.ts
│   │   ├── templateService.ts
│   │   └── sender.ts
│   ├── components/
│   │   ├── Dashboard.tsx
│   │   ├── Customers.tsx
│   │   ├── Templates.tsx
│   │   ├── SendMessages.tsx
│   │   └── Settings.tsx
│   ├── types/
│   │   └── index.ts
│   ├── App.tsx
│   └── main.tsx
├── package.json
├── tsconfig.json
└── vite.config.ts
```

| Module | Trách nhiệm |
|---|---|
| `metaApi.ts` | OAuth/API Page, Conversations, Messages |
| `storage.ts` | Settings, Customers, Export/Import |
| `scanner.ts` | Quét hội thoại, pagination, checkpoint |
| `analyzer.ts` | Trích xuất tên, điện thoại, địa chỉ |
| `customerService.ts` | Upsert, tìm kiếm, lọc, cập nhật khách |
| `templateService.ts` | CRUD template, render biến |
| `sender.ts` | Eligibility, send queue, lịch sử gửi |
| `serviceWorker.ts` | Điều phối tác vụ nền và phục hồi tiến trình |

---

## 6. Backlog triển khai

Tổng cộng **10 Epic, 47 Task**.

### EPIC 01 – Project Foundation

| ID | Task | Priority |
|---|---|---|
| EXT-001 | Khởi tạo React + TypeScript + Vite | High |
| EXT-002 | Cấu hình Manifest V3 | High |
| EXT-003 | Cấu hình Chrome Side Panel | High |
| EXT-004 | Xây dựng layout và navigation | High |
| EXT-005 | Cấu hình ESLint, Prettier, TypeScript | Medium |

**Acceptance Criteria**
- Build project thành công.
- Load được extension trong Chrome Developer Mode.
- Mở được Side Panel.
- Navigation hoạt động.
- Không có lỗi runtime cơ bản.

### EPIC 02 – Meta Integration

| ID | Task | Priority |
|---|---|---|
| EXT-006 | Tạo và cấu hình Meta App | High |
| EXT-007 | Implement Facebook OAuth | High |
| EXT-008 | Lấy danh sách Fanpage | High |
| EXT-009 | Lấy và quản lý Page Access Token | High |
| EXT-010 | Implement Meta API Client | High |
| EXT-011 | Kiểm tra token và quyền API | High |
| EXT-012 | Xử lý API errors và rate limits | High |

**Acceptance Criteria**
- Đăng nhập được theo OAuth flow hợp lệ.
- Lấy đúng danh sách Page được cấp quyền.
- Chọn Page và kiểm tra kết nối được.
- Hiển thị rõ lỗi thiếu quyền/token không hợp lệ.
- Không nhúng App Secret trong extension.
- Token không xuất hiện trong log hoặc file backup.

### EPIC 03 – Conversation Scanner

| ID | Task | Priority |
|---|---|---|
| EXT-013 | Lấy danh sách hội thoại | High |
| EXT-014 | Implement pagination | High |
| EXT-015 | Lấy participant và tin nhắn | High |
| EXT-016 | Chuẩn hóa dữ liệu hội thoại | High |
| EXT-017 | Implement Scan Queue | High |
| EXT-018 | Hiển thị Scan Progress | Medium |
| EXT-019 | Implement Pause/Resume/Cancel | High |
| EXT-020 | Implement Incremental Scan | Medium |

**Acceptance Criteria**
- Lấy được danh sách hội thoại trong phạm vi API cấp quyền.
- Xử lý pagination.
- Lưu được khách có PSID hợp lệ.
- Có thể tạm dừng, tiếp tục và hủy.
- Không tạo khách trùng khi quét lại.
- Hiển thị số lượng thành công/thất bại.
- Khôi phục được tiến trình sau khi Service Worker bị dừng.

### EPIC 04 – Customer Data Extractor

| ID | Task | Priority |
|---|---|---|
| EXT-021 | Trích xuất thông tin khách hàng | High |
| EXT-022 | Phone Extractor | High |
| EXT-023 | Phone Normalizer | Medium |
| EXT-024 | Address Extractor | High |
| EXT-025 | Customer Data Validation | High |
| EXT-026 | Customer Upsert theo Page ID + PSID | High |
| EXT-027 | Duplicate Detection | High |

**Acceptance Criteria**
- Lưu khách chỉ cần có PSID hợp lệ.
- Trích xuất số điện thoại và địa chỉ khi có dữ liệu.
- Không tự tạo dữ liệu khi không tìm thấy.
- Cho phép người dùng xác nhận/chỉnh sửa thông tin.
- Không gộp hai PSID khác nhau chỉ vì trùng số điện thoại.

### EPIC 05 – Customer Management

| ID | Task | Priority |
|---|---|---|
| EXT-028 | Customer Repository | High |
| EXT-029 | Customer List UI | High |
| EXT-030 | Search & Filter | High |
| EXT-031 | Customer Detail | Medium |
| EXT-032 | Edit & Verify Customer | High |

**Acceptance Criteria**
- Hiển thị toàn bộ khách đã lưu.
- Tìm kiếm theo tên, PSID và số điện thoại.
- Lọc theo tình trạng có/thiếu thông tin.
- Chỉnh sửa và lưu thông tin.
- Đánh dấu Do Not Contact.
- Xem lịch sử liên hệ.

### EPIC 06 – Template Management

| ID | Task | Priority |
|---|---|---|
| EXT-033 | Template CRUD Service | High |
| EXT-034 | Template Management UI | High |
| EXT-035 | Template Variable Renderer | High |

**Acceptance Criteria**
- Thêm, sửa, xóa và bật/tắt template.
- Render đúng biến khách hàng.
- Có màn hình xem trước.
- Cảnh báo biến thiếu dữ liệu.

### EPIC 07 – Message Sender

| ID | Task | Priority |
|---|---|---|
| EXT-036 | Campaign/Recipient Selection | High |
| EXT-037 | Recipient Validator | High |
| EXT-038 | Messaging Eligibility Checker | High |
| EXT-039 | Sequential Send Queue | High |
| EXT-040 | Implement Meta Send API | High |
| EXT-041 | Retry & Duplicate Protection | High |
| EXT-042 | Contact History | Medium |

**Acceptance Criteria**
- Chọn được một hoặc nhiều khách.
- Xem trước nội dung trước khi gửi.
- Bắt buộc người dùng xác nhận.
- Kiểm tra điều kiện gửi theo chính sách Meta.
- Gửi tuần tự, có kiểm soát tốc độ.
- Lưu trạng thái từng người nhận.
- Không tự retry khi kết quả request chưa xác định.
- Không gửi cho khách Do Not Contact.

### EPIC 08 – Dashboard

| ID | Task | Priority |
|---|---|---|
| EXT-043 | Dashboard Statistics | Medium |
| EXT-044 | Scanner & Sender Monitoring | Medium |

**Acceptance Criteria**
- Hiển thị tổng khách.
- Hiển thị khách có số điện thoại/địa chỉ.
- Hiển thị khách thiếu thông tin.
- Hiển thị trạng thái scanner.
- Hiển thị tiến độ và kết quả gửi tin.

### EPIC 09 – JSON Storage & Backup

| ID | Task | Priority |
|---|---|---|
| EXT-045 | Implement Settings & Customers Storage | High |
| EXT-046 | Implement JSON Export/Import | High |

**Acceptance Criteria**
- Chỉ có hai nhóm dữ liệu nghiệp vụ Settings và Customers.
- Dữ liệu còn sau khi đóng/mở Chrome.
- Export được `settings.json` và `customers.json`.
- Import có schema validation và version check.
- Có xác nhận trước khi ghi đè.
- Không export token mặc định.
- Xử lý lỗi quota và lỗi ghi dữ liệu.

### EPIC 10 – Testing & Release

| ID | Task | Priority |
|---|---|---|
| EXT-047 | Integration Testing, Security Review & Release | High |

Nội dung kiểm thử:
- OAuth và permission Meta.
- Lấy danh sách hội thoại và pagination.
- Đọc participant/tin nhắn.
- Scanner Pause/Resume.
- Trích xuất số điện thoại và địa chỉ.
- Chống trùng khách.
- Storage, Import/Export và quota.
- Điều kiện gửi tin.
- Gửi tin, timeout và chống gửi trùng.
- Kiểm tra bảo vệ token và dữ liệu khách.
- Build production và cài đặt extension.

---

## 7. Timeline dự kiến

Ước lượng cho một developer đã quen React và Chrome Extension; chưa tính thời gian chờ Meta xét duyệt quyền.

| Giai đoạn | Nội dung | Ước lượng |
|---|---|---:|
| Phase 1 | Foundation | 1–2 ngày |
| Phase 2 | Meta Integration | 3–4 ngày |
| Phase 3 | Scanner | 3–4 ngày |
| Phase 4 | Customer Data Extractor | 2–3 ngày |
| Phase 5 | Customer Management | 2 ngày |
| Phase 6 | Template Management | 1–2 ngày |
| Phase 7 | Message Sender | 3–4 ngày |
| Phase 8 | Dashboard | 1 ngày |
| Phase 9 | Storage & Backup | 1 ngày |
| Phase 10 | Testing & Release | 2–3 ngày |
| **Tổng** | | **19–26 ngày công** |

---

## 8. Rủi ro và hướng xử lý

| Rủi ro | Hướng xử lý |
|---|---|
| Meta không cấp quyền API | Kiểm tra quyền và App Review ngay trong POC |
| API không trả toàn bộ lịch sử | Kiểm thử Page thực tế, công bố rõ phạm vi dữ liệu |
| Token hết hạn/bị thu hồi | Kiểm tra token và yêu cầu kết nối lại |
| Service Worker bị dừng | Lưu checkpoint và phục hồi |
| API rate limit | Quét tuần tự, backoff và xử lý Retry-After nếu có |
| Trích xuất sai số điện thoại | Cho phép sửa và xác nhận thủ công |
| Địa chỉ không đầy đủ | Đánh dấu chưa xác minh |
| Trùng khách | Dùng Page ID + PSID |
| Gửi trùng do timeout | Đánh dấu UNKNOWN và đối soát |
| Gửi ngoài chính sách Meta | Kiểm tra eligibility trước khi gửi |
| Storage vượt quota | Theo dõi dung lượng, chia chunk, xử lý quota error |
| Lộ thông tin khách hàng | Hạn chế quyền, không log dữ liệu nhạy cảm, hỗ trợ xóa dữ liệu |

---

## 9. Tiêu chí nghiệm thu MVP

- [ ] Cài đặt được Chrome Extension.
- [ ] Đăng nhập Facebook.
- [ ] Kết nối và chọn được Fanpage.
- [ ] Quét được hội thoại mà Meta API cho phép truy cập.
- [ ] Lấy được PSID và thông tin khách API cung cấp.
- [ ] Lưu tất cả khách có PSID hợp lệ, không yêu cầu đã mua hàng.
- [ ] Trích xuất số điện thoại và địa chỉ nếu có.
- [ ] Không tạo khách trùng khi quét lại.
- [ ] Tìm kiếm và lọc khách hàng.
- [ ] Chỉnh sửa thông tin khách.
- [ ] Quản lý mẫu tin nhắn.
- [ ] Chọn khách và gửi tin có xác nhận.
- [ ] Kiểm tra điều kiện gửi theo chính sách Meta.
- [ ] Lưu lịch sử gửi.
- [ ] Export/Import hai file JSON.
- [ ] Khôi phục được tiến trình quét.

---

## 10. Thứ tự triển khai

### Phase 1 – POC Meta API

- Tạo Meta App.
- Kết nối Fanpage.
- Lấy danh sách hội thoại.
- Đọc participant và một số tin nhắn thực tế.
- Kiểm tra phạm vi lịch sử có thể truy cập.
- Xác nhận quyền gửi tin.

**Mục tiêu:** chứng minh Meta API đáp ứng được yêu cầu cốt lõi trước khi phát triển toàn bộ extension.

### Phase 2 – Customer Manager

- Hoàn thiện Scanner.
- Trích xuất thông tin khách.
- Lưu Settings và Customers.
- Xây dựng danh sách, tìm kiếm, lọc và chỉnh sửa khách.
- Hoàn thiện JSON Export/Import.

**Mục tiêu:** quét và quản lý được danh sách người đã từng nhắn tin Fanpage.

### Phase 3 – Messaging

- Quản lý template.
- Chọn người nhận.
- Kiểm tra điều kiện gửi.
- Gửi tuần tự.
- Lưu lịch sử và xử lý lỗi.

**Mục tiêu:** gửi tin chăm sóc khách hàng có kiểm soát.

### Phase 4 – Testing & Release

- Kiểm thử dữ liệu lớn.
- Kiểm thử lỗi API và token.
- Kiểm thử Service Worker restart.
- Kiểm thử bảo mật và backup.
- Build và đóng gói extension.

**Kết luận:** MVP là công cụ quản lý danh sách người đã từng nhắn tin cho Fanpage. Điều kiện duy nhất để tạo bản ghi khách là có hội thoại và PSID hợp lệ. Số điện thoại, địa chỉ là thông tin bổ sung; không có bất kỳ bước xác định mua hàng nào.
"""

output_path = "/mnt/data/facebook-fanpage-customer-manager-plan.md"
pypandoc.convert_text(md, "md", format="md", outputfile=output_path, extra_args=["--standalone"])
print(f"Đã tạo file: {output_path}")
