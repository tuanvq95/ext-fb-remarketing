# FACEBOOK REMARKETING EXTENSION

## Detailed Development Plan

**Version:** 1.0  
**Platform:** Chrome Extension (Manifest V3)  
**Language:** JavaScript  
**Storage:** Local JSON  
**Data Source:** Meta Graph API  
**Message Delivery:** Browser Automation – Meta Business Inbox  
**Backend:** Không yêu cầu backend riêng

---

# 1. MỤC TIÊU DỰ ÁN

Xây dựng Chrome Extension hỗ trợ quản lý khách hàng Facebook Page và tự động hóa quy trình gửi tin nhắn theo chiến dịch.

Extension có các chức năng chính:

1. Kết nối Meta App để lấy danh sách khách hàng từ các Facebook Page được cấp quyền.
2. Quét toàn bộ danh sách khách hàng mà API cho phép truy cập.
3. Lưu dữ liệu khách hàng vào local JSON.
4. Khi quét lần tiếp theo, chỉ bổ sung khách hàng mới, bỏ qua khách hàng đã tồn tại.
5. Tổng hợp và hiển thị danh sách khách hàng để tìm kiếm, lọc và lựa chọn người nhận.
6. Tạo mẫu tin nhắn gồm hình ảnh và nội dung.
7. Tạo đường dẫn mở hội thoại tương ứng trên Meta Business Inbox.
8. Tự động thực hiện gửi tin nhắn lần lượt qua giao diện trình duyệt.
9. Thiết lập thời gian nghỉ giữa các khách hàng và giữa các phiên gửi.
10. Lưu lịch sử gửi và thống kê kết quả.

## 1.1. Phạm vi

- Quản lý nhiều Facebook Page.
- Quản lý khách hàng theo từng Page.
- Không sử dụng Messenger Send API.
- Không gửi trực tiếp bằng Graph API.
- Không sử dụng dịch vụ lưu trữ bên ngoài.
- Không yêu cầu người nhận đăng ký tài khoản.
- Không tự động gửi nếu người nhận không đủ điều kiện nhắn tin theo chính sách Messenger.
- Không sử dụng URL để vượt qua giới hạn quyền nhắn tin.

---

# 2. KIẾN TRÚC TỔNG THỂ

## 2.1. Sơ đồ kiến trúc

```text
                 CHROME EXTENSION
                         |
          +--------------+--------------+
          |                             |
    META APP MODULE               CAMPAIGN MODULE
          |                             |
    Meta Graph API              Customer Selection
          |                             |
    Fetch Conversations          Template Manager
          |                             |
    Fetch Customer Data          Campaign Runner
          |                             |
    Normalize Data                     |
          |                             |
          +--------------+--------------+
                         |
                  LOCAL JSON STORAGE
                         |
          +--------------+--------------+
          |              |              |
       Pages          Customers       Templates
          |              |              |
          +--------------+--------------+
                         |
                  INBOX URL BUILDER
                         |
                META BUSINESS INBOX
                         |
                BROWSER AUTOMATION
                         |
                MESSAGE COMPOSER
                         |
                  SEND MESSAGE
                         |
                  SEND HISTORY
```

## 2.2. Nguyên tắc hoạt động

- Meta Graph API chỉ sử dụng để thu thập dữ liệu được cấp quyền.
- Không sử dụng API để gửi Messenger.
- Conversation ID được lưu riêng, không nhầm lẫn với PSID.
- URL Inbox được tạo từ Page ID và Conversation ID đã xác minh.
- Việc gửi tin được thực hiện thông qua giao diện Meta Business Inbox.
- Mọi dữ liệu được lưu cục bộ.

---

# 3. MODULE 1 – META APP INTEGRATION

## 3.1. Mục tiêu

Kết nối Meta App để lấy dữ liệu khách hàng và danh sách hội thoại.

## 3.2. Chức năng

- Kết nối Meta App.
- Đăng nhập và cấp quyền.
- Lấy danh sách Facebook Page.
- Lấy Page Access Token theo quyền được cấp.
- Lấy danh sách hội thoại.
- Lấy thông tin người tham gia hội thoại.
- Lấy thông tin khách hàng mà API cho phép truy cập.
- Phân trang để lấy đầy đủ dữ liệu.
- Xử lý lỗi API và giới hạn truy vấn.

## 3.3. Quy trình lấy dữ liệu

```text
Start
  |
  v
Connect Meta App
  |
  v
Get Facebook Pages
  |
  v
Select Page
  |
  v
Get Conversations
  |
  v
Check Pagination
  |
  +---- Has Next Page ----> Fetch Next Page
  |
  v
Get Conversation Details
  |
  v
Get Customer Information
  |
  v
Normalize Customer Data
  |
  v
Save Local JSON
```

## 3.4. Dữ liệu cần thu thập

| Field             | Mô tả                         |
| ----------------- | ----------------------------- |
| page_id           | ID Facebook Page              |
| conversation_id   | ID hội thoại                  |
| psid              | Page-scoped ID                |
| customer_name     | Tên khách                     |
| profile_picture   | Ảnh đại diện nếu API cung cấp |
| last_interaction  | Thời gian tương tác cuối      |
| conversation_type | Loại hội thoại                |
| created_time      | Thời gian tạo hội thoại       |
| updated_time      | Thời gian cập nhật            |
| source            | Meta App                      |
| collected_at      | Thời điểm thu thập            |

Lưu ý: API chỉ trả về các trường dữ liệu và lịch sử hội thoại trong phạm vi quyền truy cập. Không giả định có thể lấy toàn bộ tin nhắn từ mọi khách trong quá khứ.

---

# 4. MODULE 2 – CUSTOMER DATA MANAGER

## 4.1. Mục tiêu

Quản lý danh sách khách hàng đã thu thập và tránh lấy trùng dữ liệu.

## 4.2. Nguyên tắc đồng bộ

Sử dụng khóa định danh:

```text
page_id + psid
```

Quy tắc:

- Khách đã tồn tại: bỏ qua việc tạo bản ghi mới.
- Khách mới: thêm vào danh sách.
- Khách đã tồn tại nhưng thông tin thay đổi: cập nhật các trường mới.
- Không xóa khách hàng cũ khi API không còn trả về khách đó.
- Không tạo trùng khách hàng giữa các lần quét.

## 4.3. Quy trình đồng bộ

```text
Start Sync
    |
    v
Fetch Meta Data
    |
    v
Normalize Data
    |
    v
Compare Local Customers
    |
    +---- Customer Exists
    |          |
    |          v
    |      Update Fields
    |
    +---- New Customer
               |
               v
          Insert Customer
               |
               v
          Save JSON
               |
               v
           Sync Done
```

## 4.4. Trạng thái dữ liệu

| Status      | Ý nghĩa                                                |
| ----------- | ------------------------------------------------------ |
| new         | Khách vừa được thu thập                                |
| existing    | Khách đã tồn tại                                       |
| updated     | Thông tin vừa cập nhật                                 |
| inactive    | Không có tương tác mới trong khoảng thời gian cấu hình |
| unavailable | Không còn truy cập được dữ liệu tương ứng              |

## 4.5. Đồng bộ tăng dần

Lưu các thông tin:

- `last_sync_at`
- `last_cursor`
- `last_collected_conversation_id`
- `last_successful_sync_at`

Ưu tiên sử dụng cơ chế phân trang và mốc cập nhật nếu API hỗ trợ.

Không chỉ dựa vào `updated_time` để bỏ qua dữ liệu: cần có cơ chế kiểm tra lại các trang dữ liệu nhằm tránh bỏ sót hội thoại cũ nhưng mới được cập nhật.

---

# 5. MODULE 3 – CUSTOMER LIST

## 5.1. Mục tiêu

Hiển thị danh sách khách hàng để người dùng lựa chọn người nhận chiến dịch.

## 5.2. Giao diện

Các cột:

| Cột              | Nội dung            |
| ---------------- | ------------------- |
| Checkbox         | Chọn khách          |
| Avatar           | Ảnh đại diện        |
| Customer Name    | Tên khách           |
| Page             | Facebook Page       |
| PSID             | ID khách            |
| Conversation ID  | ID hội thoại        |
| Last Interaction | Thời gian tương tác |
| Inbox URL        | Đường dẫn hội thoại |
| Send Status      | Trạng thái gửi      |

## 5.3. Chức năng tìm kiếm và lọc

- Tìm theo tên.
- Tìm theo PSID.
- Lọc theo Facebook Page.
- Lọc theo ngày tương tác cuối.
- Lọc theo trạng thái khách hàng.
- Lọc theo trạng thái có Conversation ID.
- Lọc theo trạng thái đủ điều kiện gửi.
- Chọn từng khách hàng.
- Chọn tất cả.
- Bỏ chọn tất cả.

## 5.4. Chức năng chọn người nhận

- Cho phép chọn nhiều khách.
- Hiển thị tổng số khách đã chọn.
- Hiển thị số khách có Inbox URL hợp lệ.
- Hiển thị số khách chưa xác minh được Conversation ID.
- Hiển thị số khách không đủ điều kiện gửi.
- Chỉ đưa các khách đủ điều kiện vào hàng đợi chiến dịch.

Không mặc định tất cả khách từng nhắn Page đều đủ điều kiện nhận quảng cáo.

---

# 6. MODULE 4 – INBOX URL BUILDER

## 6.1. Mục tiêu

Tạo đường dẫn mở đúng hội thoại khách hàng trong Meta Business Inbox.

## 6.2. Định dạng URL

```text
https://business.facebook.com/latest/inbox/all/
?asset_id={PAGE_ID}
&selected_item_id={CONVERSATION_ID}
&thread_type=FB_MESSAGE
```

## 6.3. Dữ liệu đầu vào

- Page ID.
- Conversation ID.
- Thread Type.

Không sử dụng PSID thay thế trực tiếp cho Conversation ID.

## 6.4. Quy trình tạo URL

```text
Customer Data
     |
     v
Check Page ID
     |
     v
Check Conversation ID
     |
     v
Validate Mapping
     |
     v
Build Inbox URL
     |
     v
Open Meta Business Inbox
     |
     v
Verify Correct Conversation
     |
     v
Save Verified URL
```

## 6.5. Kiểm tra URL

Mỗi URL phải có trạng thái:

| Status      | Ý nghĩa                           |
| ----------- | --------------------------------- |
| pending     | Chưa kiểm tra                     |
| valid       | Đã mở đúng hội thoại              |
| invalid     | Không mở được                     |
| mismatch    | Mở nhầm hội thoại                 |
| unavailable | Hội thoại không còn truy cập được |

## 6.6. Cơ chế ánh xạ PSID sang Conversation ID

Đây là một chức năng riêng cần triển khai và kiểm thử.

- Ưu tiên Conversation ID lấy trực tiếp từ Meta API.
- Nếu có PSID nhưng chưa có Conversation ID, không tự suy diễn ID.
- Chỉ thực hiện ánh xạ bằng dữ liệu hội thoại có thể truy cập và xác minh.
- Không dùng URL deep-link như một cách tìm kiếm hoặc mở quyền truy cập hội thoại mới.
- Lưu kết quả ánh xạ để tránh phải xác minh lại.

---

# 7. MODULE 5 – MESSAGE TEMPLATE MANAGER

## 7.1. Mục tiêu

Cho phép tạo và quản lý nhiều mẫu tin nhắn.

## 7.2. Thành phần Template

Mỗi Template gồm:

- Tên mẫu.
- Nội dung tin nhắn.
- Hình ảnh đính kèm.
- Nội dung mô tả hình ảnh.
- Page áp dụng.
- Ngày tạo.
- Ngày cập nhật.
- Trạng thái hoạt động.

## 7.3. Hỗ trợ nội dung

### Text

- Nhập nội dung nhiều dòng.
- Emoji.
- Xuống dòng.
- Link.
- Biến nội dung động nếu được hỗ trợ.

### Image

- Chọn ảnh từ máy tính.
- Hỗ trợ JPG, JPEG, PNG, WEBP.
- Xem trước ảnh.
- Xóa ảnh.
- Thay đổi ảnh.
- Lưu đường dẫn file local.

### Ví dụ Template

```text
Tên: Khuyến mãi tháng 1

Ảnh:
promotion-january.jpg

Nội dung:

Chào bạn!

Shop đang có chương trình khuyến mãi
đặc biệt trong tháng này.

Cảm ơn bạn đã quan tâm đến shop!
```

## 7.4. Quản lý Template

- Tạo mới.
- Chỉnh sửa.
- Sao chép.
- Xóa.
- Xem trước.
- Chọn Template cho chiến dịch.

Lưu ý: Việc đính kèm ảnh và nội dung phải được thực hiện thông qua giao diện gửi tin được hỗ trợ; không giả định mọi định dạng ảnh đều được Messenger chấp nhận.

---

# 8. MODULE 6 – CAMPAIGN MANAGER

## 8.1. Mục tiêu

Tạo chiến dịch gửi tin nhắn đến danh sách khách hàng đã lựa chọn.

## 8.2. Thông tin Campaign

| Field              | Mô tả                     |
| ------------------ | ------------------------- |
| campaign_id        | ID chiến dịch             |
| campaign_name      | Tên chiến dịch            |
| page_id            | Facebook Page             |
| template_id        | Template sử dụng          |
| recipient_ids      | Danh sách khách nhận      |
| delay_per_customer | Thời gian nghỉ giữa khách |
| session_size       | Số khách mỗi phiên        |
| delay_per_session  | Thời gian nghỉ giữa phiên |
| status             | Trạng thái                |
| created_at         | Ngày tạo                  |

## 8.3. Quy trình tạo Campaign

```text
Create Campaign
      |
      v
Select Facebook Page
      |
      v
Select Customers
      |
      v
Select Message Template
      |
      v
Configure Sending Settings
      |
      v
Preview Message
      |
      v
Validate Recipients
      |
      v
Confirm Campaign
      |
      v
Create Sending Queue
```

## 8.4. Điều kiện trước khi chạy

- Có ít nhất một khách hàng được chọn.
- Có Template hợp lệ.
- Có Page hợp lệ.
- Có Conversation ID đã xác minh.
- Có Inbox URL hợp lệ.
- Có điều kiện gửi tin phù hợp.
- Người dùng xác nhận bắt đầu chiến dịch.

---

# 9. MODULE 7 – CAMPAIGN RUNNER

## 9.1. Mục tiêu

Thực hiện chiến dịch lần lượt qua giao diện Meta Business Inbox.

## 9.2. Nguyên tắc

- Không gửi đồng thời nhiều hội thoại.
- Mỗi khách chỉ được xử lý một lần trong một chiến dịch.
- Không tự động gửi lại khi không xác định được kết quả.
- Không bỏ qua lỗi xác minh người nhận.
- Có thể Pause và Resume chiến dịch.

## 9.3. Quy trình chạy

```text
Start Campaign
      |
      v
Load Sending Queue
      |
      v
Get Next Customer
      |
      v
Validate Recipient
      |
      v
Open Inbox URL
      |
      v
Verify Conversation
      |
      v
Check Sending Eligibility
      |
      v
Compose Message
      |
      v
Attach Image (If Available)
      |
      v
User/Automation Send
      |
      v
Verify Result
      |
      v
Save Send History
      |
      v
Wait Configured Interval
      |
      v
Next Customer
```

## 9.4. Cơ chế thời gian nghỉ

Cấu hình độc lập:

- Thời gian nghỉ giữa các khách hàng.
- Số khách tối đa trong một phiên.
- Thời gian nghỉ giữa các phiên.

Ví dụ cấu hình:

```json
{
  "delay": {
    "between_customers": {
      "enabled": true,
      "seconds": 30
    },
    "session": {
      "enabled": true,
      "customer_limit": 20,
      "break_seconds": 300
    }
  }
}
```

Các khoảng nghỉ là thiết lập vận hành, không phải cách vượt giới hạn gửi tin hoặc chống spam.

## 9.5. Điều khiển chiến dịch

- Start.
- Pause.
- Resume.
- Stop.
- Skip Customer.
- Retry Failed (chỉ khi xác định chắc chắn chưa gửi).
- View Progress.

## 9.6. Xử lý lỗi

| Lỗi                                | Xử lý                                   |
| ---------------------------------- | --------------------------------------- |
| Không mở được URL                  | Đánh dấu failed                         |
| Sai hội thoại                      | Dừng xử lý khách                        |
| Không tìm thấy ô nhập tin          | Tạm dừng và báo lỗi                     |
| Không đính kèm được ảnh            | Báo lỗi, không tự bỏ qua nội dung       |
| Không xác định được trạng thái gửi | Đánh dấu unknown, không gửi lại tự động |
| Mất kết nối                        | Pause Campaign                          |
| Hết quyền truy cập                 | Dừng chiến dịch                         |
| Khách không đủ điều kiện           | Skip và ghi lý do                       |

---

# 10. MODULE 8 – SENDING HISTORY

## 10.1. Mục tiêu

Theo dõi kết quả gửi tin nhắn.

## 10.2. Dữ liệu lưu

| Field         | Mô tả         |
| ------------- | ------------- |
| history_id    | ID lịch sử    |
| campaign_id   | Chiến dịch    |
| customer_id   | Khách hàng    |
| template_id   | Template      |
| page_id       | Page          |
| status        | Trạng thái    |
| sent_at       | Thời gian gửi |
| error_message | Nội dung lỗi  |

## 10.3. Trạng thái

- pending
- processing
- success
- failed
- skipped
- unknown

## 10.4. Thống kê

- Tổng khách trong chiến dịch.
- Đã xử lý.
- Gửi thành công.
- Gửi thất bại.
- Bỏ qua.
- Chưa xử lý.

---

# 11. MODULE 9 – SETTINGS

## 11.1. General Settings

- Ngôn ngữ giao diện.
- Thư mục dữ liệu.
- Tự động lưu.
- Xác nhận trước khi xóa.
- Sao lưu dữ liệu.

## 11.2. Meta Settings

- App ID.
- Quyền truy cập.
- Trạng thái kết nối.
- Danh sách Page.
- Page đang sử dụng.

Token phải được bảo vệ và không được xuất ra file backup thông thường.

## 11.3. Customer Sync Settings

- Tự động đồng bộ.
- Đồng bộ thủ công.
- Chỉ lấy dữ liệu mới.
- Cập nhật thông tin khách cũ.
- Lưu mốc đồng bộ.
- Xử lý dữ liệu trùng.

## 11.4. Campaign Settings

- Thời gian nghỉ giữa khách.
- Số khách mỗi phiên.
- Thời gian nghỉ giữa phiên.
- Xác nhận trước khi chạy.
- Tự động dừng khi gặp lỗi.
- Tự động lưu tiến trình.

Không thiết lập tốc độ nhằm né giới hạn hoặc hệ thống chống spam của Meta.

## 11.5. Browser Settings

- Meta Business Inbox URL.
- Tab xử lý.
- Thời gian chờ tải hội thoại.
- Thời gian chờ giao diện.
- Kiểm tra đăng nhập.
- Kiểm tra Page đang hoạt động.

---

# 12. LOCAL JSON STORAGE

## 12.1. Nguyên tắc

Không sử dụng SQLite, MySQL hoặc database bên ngoài.

Dữ liệu được lưu dưới dạng JSON trong Chrome Extension storage hoặc thư mục dữ liệu local được người dùng lựa chọn.

## 12.2. Cấu trúc dữ liệu

```text
data/
├── settings.json
├── pages.json
├── customers.json
├── templates.json
├── campaigns.json
└── send-history.json
```

## 12.3. Customer Schema

```json
{
  "customer_id": "page_123_psid_456",
  "page_id": "123",
  "psid": "456",
  "conversation_id": "789",
  "name": "Customer A",
  "last_interaction": "2026-12-31T10:00:00Z",
  "inbox_url": "https://business.facebook.com/...",
  "url_status": "valid",
  "collected_at": "2026-12-31T10:00:00Z",
  "updated_at": "2026-12-31T10:00:00Z"
}
```

## 12.4. Template Schema

```json
{
  "template_id": "template_001",
  "name": "January Promotion",
  "message": "Chào bạn! Shop có chương trình ưu đãi...",
  "image_path": "images/promotion.jpg",
  "created_at": "2027-01-01T00:00:00Z"
}
```

## 12.5. Campaign Schema

```json
{
  "campaign_id": "campaign_001",
  "name": "January Promotion",
  "page_id": "123",
  "template_id": "template_001",
  "recipient_ids": ["page_123_psid_456", "page_123_psid_789"],
  "status": "pending",
  "progress": {
    "total": 2,
    "success": 0,
    "failed": 0,
    "pending": 2
  }
}
```

## 12.6. Data Backup

- Export toàn bộ JSON.
- Import dữ liệu đã backup.
- Kiểm tra cấu trúc trước khi import.
- Không ghi đè dữ liệu hiện tại nếu chưa xác nhận.
- Có phiên bản schema để hỗ trợ nâng cấp.

---

# 13. PROJECT STRUCTURE

```text
facebook-remarketing-extension/
│
├── manifest.json
│
├── src/
│   ├── background/
│   │   └── service-worker.js
│   │
│   ├── popup/
│   │   ├── popup.html
│   │   ├── popup.js
│   │   └── popup.css
│   │
│   ├── pages/
│   │   ├── dashboard/
│   │   ├── customers/
│   │   ├── templates/
│   │   ├── campaigns/
│   │   ├── history/
│   │   └── settings/
│   │
│   ├── content/
│   │   ├── inbox-content.js
│   │   ├── conversation-detector.js
│   │   └── message-composer.js
│   │
│   ├── modules/
│   │   ├── meta/
│   │   │   ├── auth.js
│   │   │   ├── page-service.js
│   │   │   ├── conversation-service.js
│   │   │   └── customer-service.js
│   │   │
│   │   ├── customers/
│   │   │   ├── customer-manager.js
│   │   │   ├── customer-sync.js
│   │   │   └── customer-filter.js
│   │   │
│   │   ├── inbox/
│   │   │   ├── url-builder.js
│   │   │   ├── conversation-mapper.js
│   │   │   └── url-validator.js
│   │   │
│   │   ├── templates/
│   │   │   └── template-manager.js
│   │   │
│   │   ├── campaigns/
│   │   │   ├── campaign-manager.js
│   │   │   ├── campaign-runner.js
│   │   │   ├── sending-queue.js
│   │   │   └── eligibility-checker.js
│   │   │
│   │   └── history/
│   │       └── history-manager.js
│   │
│   ├── storage/
│   │   ├── json-storage.js
│   │   ├── backup-manager.js
│   │   └── migration.js
│   │
│   └── utils/
│       ├── logger.js
│       ├── validator.js
│       └── date-utils.js
│
├── assets/
│   ├── icons/
│   └── images/
│
├── tests/
│   ├── customer-sync.test.js
│   ├── url-builder.test.js
│   ├── campaign.test.js
│   └── storage.test.js
│
└── README.md
```

---

# 14. DEVELOPMENT BACKLOG

## Phase 1 – Project Foundation

- [ ] Khởi tạo Chrome Extension Manifest V3.
- [ ] Thiết lập cấu trúc project.
- [ ] Tạo giao diện Popup.
- [ ] Tạo trang Dashboard.
- [ ] Xây dựng JSON Storage.
- [ ] Xây dựng Backup/Restore.
- [ ] Thiết lập Logger.

## Phase 2 – Meta App Integration

- [ ] Tích hợp Meta App.
- [ ] Xử lý OAuth.
- [ ] Lấy danh sách Page.
- [ ] Lấy danh sách hội thoại.
- [ ] Xử lý phân trang API.
- [ ] Thu thập thông tin khách hàng.
- [ ] Chuẩn hóa dữ liệu.
- [ ] Kiểm thử dữ liệu thực tế.

## Phase 3 – Customer Management

- [ ] Xây dựng Customer Schema.
- [ ] Xây dựng Customer Manager.
- [ ] Đồng bộ dữ liệu lần đầu.
- [ ] Đồng bộ tăng dần.
- [ ] Chống trùng khách hàng.
- [ ] Cập nhật khách hàng cũ.
- [ ] Tìm kiếm khách hàng.
- [ ] Lọc khách hàng.
- [ ] Chọn nhiều khách hàng.
- [ ] Kiểm thử đồng bộ nhiều lần.

## Phase 4 – Inbox URL Builder

- [ ] Xây dựng URL Builder.
- [ ] Ánh xạ PSID và Conversation ID.
- [ ] Lưu Conversation ID.
- [ ] Tạo URL Inbox.
- [ ] Mở URL trên tab mới.
- [ ] Xác minh đúng hội thoại.
- [ ] Xử lý URL không hợp lệ.
- [ ] Kiểm thử nhiều Page.
- [ ] Kiểm thử khách hàng cũ.

**Phase này là cổng kiểm thử bắt buộc trước khi triển khai Campaign Runner.**

## Phase 5 – Template Manager

- [ ] Tạo giao diện Template.
- [ ] Tạo Template mới.
- [ ] Chỉnh sửa Template.
- [ ] Xóa Template.
- [ ] Upload ảnh.
- [ ] Preview ảnh.
- [ ] Nhập nội dung tin nhắn.
- [ ] Lưu Template JSON.
- [ ] Kiểm thử Template.

## Phase 6 – Campaign Manager

- [ ] Tạo Campaign.
- [ ] Chọn Page.
- [ ] Chọn khách hàng.
- [ ] Chọn Template.
- [ ] Preview nội dung.
- [ ] Kiểm tra điều kiện gửi.
- [ ] Xác nhận Campaign.
- [ ] Tạo Sending Queue.
- [ ] Lưu Campaign JSON.

## Phase 7 – Browser Automation

- [ ] Xây dựng Content Script.
- [ ] Phát hiện trang Meta Business Inbox.
- [ ] Điều hướng đến Inbox URL.
- [ ] Xác minh hội thoại.
- [ ] Nhận diện trạng thái cửa sổ hội thoại.
- [ ] Nhận diện ô nhập tin nhắn.
- [ ] Nhập nội dung.
- [ ] Đính kèm hình ảnh.
- [ ] Thực hiện thao tác gửi có kiểm soát.
- [ ] Xác minh kết quả.
- [ ] Xử lý lỗi giao diện.
- [ ] Kiểm thử với một người nhận đã đồng ý nhận tin.

## Phase 8 – Campaign Runner

- [ ] Xây dựng Sending Queue.
- [ ] Xử lý lần lượt từng khách.
- [ ] Cấu hình thời gian nghỉ.
- [ ] Cấu hình số khách mỗi phiên.
- [ ] Cấu hình thời gian nghỉ giữa phiên.
- [ ] Start/Pause/Resume/Stop.
- [ ] Lưu tiến trình.
- [ ] Khôi phục tiến trình.
- [ ] Xử lý gửi không xác định kết quả.
- [ ] Kiểm thử chiến dịch nhiều khách.

## Phase 9 – History & Settings

- [ ] Xây dựng Send History.
- [ ] Thống kê chiến dịch.
- [ ] Cấu hình Meta.
- [ ] Cấu hình đồng bộ.
- [ ] Cấu hình thời gian.
- [ ] Cấu hình trình duyệt.
- [ ] Backup/Restore.
- [ ] Kiểm thử toàn bộ Settings.

## Phase 10 – Final Testing

- [ ] Kiểm thử dữ liệu lớn.
- [ ] Kiểm thử nhiều Page.
- [ ] Kiểm thử đồng bộ lặp lại.
- [ ] Kiểm thử không tạo khách trùng.
- [ ] Kiểm thử URL.
- [ ] Kiểm thử Template có ảnh.
- [ ] Kiểm thử Campaign.
- [ ] Kiểm thử Pause/Resume.
- [ ] Kiểm thử mất kết nối.
- [ ] Kiểm thử khôi phục dữ liệu.
- [ ] Kiểm thử quyền và điều kiện gửi.
- [ ] Viết README hướng dẫn cài đặt.

---

# 15. ACCEPTANCE CRITERIA

Dự án được xem là hoàn thành khi đáp ứng:

1. Có thể kết nối Meta App và lấy được dữ liệu Page được cấp quyền.
2. Có thể lấy danh sách hội thoại theo phân trang.
3. Có thể đồng bộ khách hàng vào JSON local.
4. Chạy đồng bộ nhiều lần không tạo bản ghi trùng.
5. Có thể cập nhật thông tin khách cũ.
6. Có thể tìm kiếm và lựa chọn khách hàng.
7. Có thể lấy và lưu Conversation ID khi dữ liệu API cung cấp.
8. Có thể tạo Inbox URL từ Page ID và Conversation ID.
9. Có thể xác minh URL mở đúng hội thoại.
10. Có thể tạo Template gồm ảnh và nội dung.
11. Có thể tạo Campaign từ danh sách khách đã chọn.
12. Có thể thực hiện quy trình tự động hóa giao diện với người nhận đủ điều kiện.
13. Có thể cấu hình khoảng nghỉ và số lượng khách mỗi phiên.
14. Có thể Pause, Resume và Stop.
15. Có thể lưu lịch sử gửi.
16. Có thể Backup/Restore dữ liệu.

---

# 16. CÁC RỦI RO VÀ ĐIỂM CẦN XÁC MINH

| Rủi ro                          | Phương án                                   |
| ------------------------------- | ------------------------------------------- |
| API không trả về đầy đủ lịch sử | Xác định phạm vi dữ liệu được phép truy cập |
| Không có Conversation ID        | Không tự suy diễn từ PSID                   |
| URL thay đổi                    | Tách URL Builder thành module riêng         |
| Meta thay đổi DOM               | Tách Content Script và cập nhật selector    |
| Token hết hạn                   | Xử lý xác thực lại                          |
| Không được phép gửi tin         | Skip và ghi lý do                           |
| Gửi không rõ kết quả            | Đánh dấu unknown, không gửi trùng           |
| Dữ liệu JSON bị lỗi             | Backup và kiểm tra schema                   |
| Chrome đóng đột ngột            | Khôi phục tiến trình từ dữ liệu đã lưu      |

**Lưu ý:** Việc tạo URL chỉ giúp điều hướng đến hội thoại mà tài khoản có quyền truy cập. Không tạo ra quyền gửi tin mới và không mở lại cửa sổ nhắn tin đã hết hạn.

---

# 17. THỨ TỰ ƯU TIÊN TRIỂN KHAI

Không nên triển khai tất cả module cùng lúc.

Thứ tự ưu tiên:

1. Meta App Integration.
2. Customer Sync.
3. Customer List.
4. Inbox URL Builder.
5. Xác minh ánh xạ PSID → Conversation ID.
6. Template Manager.
7. Campaign Manager.
8. Browser Automation.
9. Campaign Runner.
10. History & Settings.

**Mốc quan trọng nhất:** Hoàn thành Phase 4 trước khi phát triển chức năng gửi tin. Nếu không thể ánh xạ và mở đúng hội thoại từ dữ liệu đã thu thập thì cần điều chỉnh kiến trúc trước khi đầu tư vào Campaign Runner.
