# Fanpage Remarketing (nội bộ)

Chrome Extension quản lý khách đã nhắn tin cho Fanpage và gửi tin theo chiến dịch qua Facebook Business Inbox.

- Hướng dẫn cho người dùng: [docs/huong-dan.md](docs/huong-dan.md)
- Kế hoạch và tiến độ: [.claude/.task/main.md](.claude/.task/main.md)
- [docs/PLAN.md](docs/PLAN.md) mô tả bản CLI cũ, chỉ để tham khảo.

> **Rủi ro:** tự động gửi tin trên Inbox và gửi quảng cáo cho khách quá 24 giờ có thể vi phạm chính sách Meta.
> Page và tài khoản quản trị có thể bị hạn chế hoặc khoá. Người chạy chịu trách nhiệm.

## Trạng thái

Bản 0.2.0 có đủ tính năng theo kế hoạch: đồng bộ khách, lọc và gắn tag, template có ảnh và link, chiến dịch,
lịch sử, sao lưu. Đã có test tự động và đã chạy trên Chrome với trang Inbox giả.
**Chưa gửi thử trên Facebook thật.** Trước khi chạy số lượng lớn, làm theo mục "Chạy lần đầu" trong hướng dẫn.

Bản này bỏ phần gửi bằng Send API (chỉ gửi được trong 24 giờ). API giờ chỉ dùng để đọc danh sách khách.

## Cài đặt

Cần Node.js 22.13 trở lên và Chrome 130 trở lên.

```bash
npm install
npm run build     # ra thư mục dist/
npm test
npm run lint
npm run package   # test, build rồi đóng gói zip vào release/ (Windows)
```

1. Mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked**, trỏ tới `dist/`.
2. Mở hoặc tải lại Facebook, bấm mũi tên ở **mép trái** hoặc icon extension.

Extension ID cố định: `ejfghcnnhdnnmbcliamphahjkiibgmnp`. Cài bản mới đè lên bản cũ thì dữ liệu còn nguyên.

## Kết nối Meta

Extension cần một Meta App của chính bạn để đọc danh sách khách. Chỉ làm một lần; sau đó người dùng chỉ cần App ID.
Chưa có App vẫn dùng được bằng cách quét **Từ Inbox**, nhưng chậm hơn và thiếu thông tin.

> Tên nút dưới đây lấy từ tài liệu Meta (đọc ngày 01/01/2027, link ở cuối mục), chưa được bấm thử trên trang quản lý App.
> Meta hay đổi giao diện: nếu không thấy đúng tên, hãy tìm mục gần nghĩa.

### Cần có trước

- Tài khoản Facebook có quyền trên Fanpage, trong đó có quyền **nhắn tin** (Meta gọi là task `MESSAGING`).
- Số điện thoại và email nhận được mã xác nhận.
- Extension đã cài, để lấy redirect URI ở bước 4.

### Bước 1. Đăng ký tài khoản nhà phát triển

Bỏ qua nếu đã có.

1. Đăng nhập Facebook, mở <https://developers.facebook.com/async/registration>.
2. Bấm **Next** để đồng ý điều khoản, xác nhận điện thoại và email, chọn nghề nghiệp.

### Bước 2. Tạo App

1. Mở <https://developers.facebook.com/apps/creation/>.
2. **App details:** nhập tên App và email liên hệ. Tên không được chứa "Facebook", "FB", "Instagram" hay "WhatsApp".
3. **Use cases:** chọn **Engage with customers on Messenger from Meta**. Use case đã thêm thì không gỡ ra được.
4. **Business:** chọn business portfolio đang giữ Page. Chưa có thì chọn **I don't want to connect a business portfolio yet**.
5. Xem lại rồi bấm **Go to dashboard**.

### Bước 3. Thêm quyền

Trong **Dashboard**, mở **Customize the Engage with customers on Messenger from Meta use case** để xem danh sách quyền.

| Quyền | Extension dùng để | Trong use case |
|---|---|---|
| `pages_show_list` | Liệt kê Page để bạn chọn | Có sẵn |
| `pages_messaging` | Đọc hội thoại của Page | Có sẵn |
| `pages_manage_metadata` | Meta bắt buộc khi đọc hội thoại | Có sẵn |
| `pages_read_engagement` | Meta bắt buộc khi đọc hội thoại | **Phải bấm Add** |

`business_management` và `public_profile` cũng có sẵn; extension không xin `business_management` khi đăng nhập.
Không cần cấu hình webhook hay tạo token trong mục **Messenger API Setup**.

### Bước 4. Khai báo đăng nhập

1. Ở menu trái, mở **Facebook Login for Business** → **Settings** (App cũ: **Facebook Login** → **Settings**).
2. Bật **Client OAuth Login**. Tắt mục này thì không đăng nhập từ extension được.
3. Bật **Web OAuth Login** nếu có, và để nguyên **Enforce HTTPS** và **Strict Mode** đang bật.
4. Dán địa chỉ sau vào **Valid OAuth Redirect URIs**, giữ cả dấu `/` cuối vì Meta so khớp từng ký tự:

   ```text
   https://ejfghcnnhdnnmbcliamphahjkiibgmnp.chromiumapp.org/
   ```

   Địa chỉ này cũng hiện trong tab **Cài đặt** của extension. Hai nơi khác nhau thì dùng địa chỉ trong extension.
5. Bấm **Check URI** để thử, rồi **Save changes**.

Không cần tạo **Configuration**: extension xin quyền trực tiếp bằng `scope`.

### Bước 5. Kiểm tra App Secret

Mở **App Settings** → **Advanced** → **Security**, để **Require App Secret** ở trạng thái **tắt**. Extension chạy trên
máy người dùng nên không giữ App Secret; bật mục này thì mọi lệnh gọi API đều bị từ chối.

**Không** nhập App Secret vào extension và không gửi nó cho ai.

### Bước 6. Thêm người dùng App

App mới ở chế độ Development: chỉ người có vai trò trong App mới đăng nhập được. Vào **App roles** → **Roles**, mời tài
khoản Facebook sẽ chạy extension, rồi người đó phải chấp nhận lời mời.

- **Administrator** hoặc **Developer**: phải có tài khoản nhà phát triển.
- **Tester**: tài khoản Facebook thường cũng được. Đủ cho người chỉ chạy extension.

App gắn với business portfolio thì quản lý vai trò trong Business Manager.

### Bước 7. Đăng nhập trong extension

1. Chép **App ID** ở đầu trang quản lý App, hoặc trong **App Settings** → **Basic**.
2. Mở panel trên Facebook → **Cài đặt** → **Kết nối Meta**, dán App ID.
3. Bấm **Đăng nhập Facebook**, chọn đúng Page và giữ nguyên các quyền được hỏi.
4. Chọn **Fanpage**, bấm **Kiểm tra**. Phải hiện "Đã kết nối" và không có dòng "Thiếu quyền".
5. Sang tab **Khách**, chọn **Bằng API**, bấm **Quét** và so số khách với Inbox.

Token mặc định của Meta chỉ sống vài giờ, và extension xoá nó khi đóng Chrome. Hết hạn thì bấm **Đăng nhập lại**;
chiến dịch đang gửi không cần token này.

### Có cần App Review không?

- Meta ghi **không cần** App Review nếu App chỉ nhận và gửi tin cho Page của chính bạn.
- Nhưng trang Conversations API lại ghi cần **Advanced Access** để đọc hội thoại với người không có vai trò trong App
  hoặc Page. Advanced Access phải qua App Review, và có thể phải xác minh doanh nghiệp.

Vì vậy hãy làm bước 7.5 trước. Quét ra đủ khách thì không cần làm gì thêm. Chỉ ra vài người có vai trò trong App, hoặc
không ra ai, thì có hai cách:

- Dùng cách quét **Từ Inbox**, không cần quyền nào của Meta.
- Xin duyệt: **Review** → **App Review** → **Edit**, với bốn quyền ở bước 3. Trước đó phải điền đủ **App Settings** →
  **Basic**: icon 512–1024 px, Privacy Policy URL, Category, User Data Deletion URL. Được duyệt thì vào **Publish**.

### Lỗi thường gặp

| Hiện tượng | Nguyên nhân và cách sửa |
|---|---|
| Facebook báo URL bị chặn, redirect URI không hợp lệ | Redirect URI ở bước 4 thiếu hoặc sai một ký tự, hoặc chưa bấm **Save changes** |
| "Invalid Scopes" kèm tên quyền | Quyền đó chưa được thêm ở bước 3, thường là `pages_read_engagement` |
| App không hoạt động, không đăng nhập được | Tài khoản chưa có vai trò trong App, hoặc chưa chấp nhận lời mời (bước 6) |
| Lỗi có chữ `appsecret_proof` | **Require App Secret** đang bật (bước 5) |
| "Thiếu quyền: …" | Lúc đăng nhập đã bỏ một quyền. Gỡ App trong cài đặt Facebook, mục ứng dụng hoặc tích hợp kinh doanh, rồi đăng nhập lại |
| "Thiếu quyền: Page task MESSAGING" | Tài khoản chưa có quyền nhắn tin trên Page. Nhờ quản trị viên Page cấp |
| Không thấy Page trong danh sách | Lúc đăng nhập chưa chọn Page đó, hoặc tài khoản không có quyền trên Page. Gỡ App rồi đăng nhập lại. Page thuộc business portfolio mà vẫn không hiện thì có thể phải xin thêm `business_management` ở `SCOPES` trong [src/api/auth.ts](src/api/auth.ts) |
| "Phiên đăng nhập hết hạn" | Bấm **Đăng nhập lại** |
| Đăng nhập được nhưng quét thiếu khách | Xem "Có cần App Review không?" |

### Tài liệu Meta đã dùng

- [Đăng ký nhà phát triển](https://developers.facebook.com/documentation/development/register)
- [Tạo App](https://developers.facebook.com/documentation/development/create-an-app)
  và [use case Messenger](https://developers.facebook.com/documentation/development/create-an-app/messenger-use-case)
- [Cài đặt cơ bản của App](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings)
- [Bảo mật đăng nhập](https://developers.facebook.com/documentation/facebook-login/security): redirect URI, Strict Mode, App Secret
- [Luồng đăng nhập thủ công](https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow)
- [Vai trò trong App](https://developers.facebook.com/documentation/development/build-and-test/app-roles)
  và [chế độ của App](https://developers.facebook.com/documentation/development/build-and-test/app-modes)
- [Conversations API](https://developers.facebook.com/documentation/business-messaging/messenger-platform/conversations)
  và [tổng quan Messenger Platform](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview)
- [Thời hạn token](https://developers.facebook.com/documentation/facebook-login/guides/access-tokens/get-long-lived)
- [Publish App](https://developers.facebook.com/documentation/development/release)

## Cách hoạt động

```text
Panel (React, Shadow DOM, bên trái)
   |
Service worker: đồng bộ khách, hàng đợi chiến dịch, lưu trữ
   |                         |
Graph API (chỉ đọc)      chuyển tab Inbox sang URL của từng khách
                             |
                         Content script: xác minh đúng khách, điền, đính ảnh, gửi, xác nhận
```

- Mỗi khách được mở bằng URL. URL không mở được hoặc mở sai người thì để lại, cuối cùng tìm trong danh sách Inbox.
- Phải khớp Page, ID hội thoại và tên khách thì mới gửi.
- Sổ đã gửi được ghi **trước** khi bấm gửi. Tải lại trang, đóng tab hoặc tắt Chrome đúng lúc đó thì khách được ghi
  "Không rõ" và không bị gửi lại.
- Trùng nội dung được xét bằng mã băm của chữ, link và ảnh. Sửa template thì tính là tin mới.
- Gặp cảnh báo của Meta thì dừng cả chiến dịch. Extension không làm gì để né phát hiện.

## Dữ liệu và bảo mật

- Dữ liệu nằm trong `chrome.storage.local` của máy, không gửi đi đâu ngoài Meta. Danh sách key ở `main.md` mục 9.
- Token chỉ nằm trong `chrome.storage.session`: đóng Chrome là mất, không có trong file sao lưu hay log.
- Không lưu nội dung hội thoại.
- Quyền đọc mọi trang web là tuỳ chọn, chỉ cần khi thêm ảnh vào template bằng URL.
- Không nhập App Secret vào extension. Không commit `.env`, `data/`, `*.export.json`, HTML chụp từ Inbox.

## Giới hạn

- Chống gửi trùng chỉ đúng trong một máy và không biết tin do nhân viên gửi tay. Chuyển máy thì phải chuyển file sao lưu.
- Nhận diện Inbox theo giao diện tiếng Việt. Facebook đổi giao diện thì chọn lại phần tử trong tab **Cài đặt**.
- Nhận diện câu từ chối nhận tin chỉ theo một số cụm từ và chỉ khi quét bằng API.
- Xoá khách thì sổ đã gửi vẫn giữ ID của khách đó để không gửi trùng. Khách yêu cầu xoá hẳn dữ liệu thì hiện chưa
  có nút để làm.
