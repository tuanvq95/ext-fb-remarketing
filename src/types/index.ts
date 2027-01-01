export interface SendConfig {
  /** Tốc độ tối đa, khách/giờ. */
  maxPerHour: number;
  delaySec: number;
  batchLimit: number;
  sessionBreakMin: number;
  dailyLimit: number;
  cooldownMin: number;
  /** Khung giờ gửi, dạng HH:MM. */
  sendFrom: string;
  sendTo: string;
  autoSubmit: boolean;
}

export interface InboxConfig {
  maxEmptyScrolls: number;
  scrollWaitSec: number;
  selectors: Record<string, string>;
}

export interface CustomerConfig {
  /** Quá số ngày này không nhắn thì coi là lâu không tương tác. */
  inactiveDays: number;
  /** Tự quét bổ sung khi mở trình duyệt. */
  autoSync: boolean;
}

/** Dữ liệu ảnh nằm ở key `image:<id>`, đã nén về JPEG. */
export interface TemplateImage {
  id: string;
  name: string;
  /** Nguồn gốc, nếu ảnh được thêm bằng URL. */
  url?: string;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  content: string;
  links: string[];
  linkPosition: 'START' | 'END';
  images: TemplateImage[];
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export type TemplateInput = Omit<Template, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

export interface Settings {
  version: 2;
  facebook: { appId: string; pageId: string; pageName: string };
  send: SendConfig;
  inbox: InboxConfig;
  customers: CustomerConfig;
  templates: Template[];
}

export interface SettingsPatch {
  facebook?: Partial<Settings['facebook']>;
  send?: Partial<SendConfig>;
  inbox?: Partial<InboxConfig>;
  customers?: Partial<CustomerConfig>;
}

export interface Page {
  id: string;
  name: string;
}

export type ConnectionState = 'DISCONNECTED' | 'NEEDS_PAGE' | 'CONNECTED';

export interface ConnectionStatus {
  state: ConnectionState;
  pageName: string;
  expiresAt: number | null;
  /** Quyền hoặc Page task còn thiếu. */
  missing: string[];
}

export interface Contact {
  campaignId: string;
  channel: 'API' | 'INBOX';
  status: string;
  at: number;
  error?: string;
}

/** Kết quả mở hội thoại bằng URL; pending là chưa thử. Không có ID Inbox thì không dùng tới. */
export type UrlStatus = 'pending' | 'valid' | 'invalid' | 'mismatch';

export interface Customer {
  pageId: string;
  psid: string;
  /** ID hội thoại trên Inbox (selected_item_id); rỗng là chưa biết. */
  threadId: string;
  conversationId: string;
  conversationLink: string;
  name: string;
  phone: string;
  address: string;
  note: string;
  /** Chỉ có khi đọc từ danh sách Inbox; liên kết ảnh của Facebook hết hạn sau một thời gian. */
  avatarUrl: string;
  tags: string[];
  urlStatus: UrlStatus;
  phoneVerified?: boolean;
  addressVerified?: boolean;
  /** Tin cuối do KHÁCH gửi (ms). */
  lastInboundAt: number | null;
  /** Mốc hội thoại đã xử lý, dùng để bỏ qua khi quét lại. */
  conversationUpdatedAt: string;
  doNotContact: boolean;
  contactHistory: Contact[];
  scannedAt: number;
  updatedAt: number;
}

export interface ScanStats {
  total: number;
  added: number;
  updated: number;
  unchanged: number;
  failed: number;
}

export type ScanStatus = 'IDLE' | 'RUNNING' | 'PAUSED' | 'DONE' | 'CANCELLED';

export interface ScanState {
  status: ScanStatus;
  runId: string;
  pageId: string;
  /** Trang đang xử lý; null là trang đầu. Không chứa token. */
  next: string | null;
  /** Hội thoại đã xử lý trong trang đang dở. */
  done: string[];
  stats: ScanStats;
  startedAt: number;
  /** Quét bổ sung: mọi hội thoại cũ hơn mốc này đã được xử lý. 0 là quét toàn bộ. */
  until: number;
  message: string;
}

export type SendResult = 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN' | 'SKIPPED' | 'RESTRICTED';

/** customerKey -> mã băm các nội dung đã gửi. */
export type Ledger = Record<string, string[]>;

export type SendStatus = 'IDLE' | 'RUNNING' | 'PAUSED' | 'DONE' | 'ENDED';

export interface SendCounts {
  sent: number;
  skipped: number;
  restricted: number;
  failed: number;
  unknown: number;
}

export interface SendState {
  status: SendStatus;
  /** Chỉ cuộn danh sách để lưu khách, không gửi. */
  scanOnly: boolean;
  /** Quét hết danh sách, không dừng khi gặp nhiều khách đã có. */
  fullScan: boolean;
  tabId: number | null;
  runner: string;
  skipNext: boolean;
  /** URL: mở từng khách bằng địa chỉ. LIST: tìm các khách còn lại trong danh sách Inbox. */
  phase: 'URL' | 'LIST';
  /** Khách còn chờ mở bằng URL. */
  queue: string[];
  /** Khách phải tìm trong danh sách Inbox; null chỉ khi scanOnly. */
  targets: string[] | null;
  /** Số người nhận lúc bắt đầu. */
  total: number;
  runId: string;
  pageId: string;
  template: TemplateSnapshot;
  /** Khách đang được gửi. */
  current: string | null;
  /** ID hội thoại của khách đang gửi. */
  threadId: string;
  /** OPENING: chưa bấm gửi, làm lại được. SENDING: có thể đã gửi, không bao giờ làm lại. */
  step: 'OPENING' | 'SENDING' | null;
  /** Trang do extension chuyển tới đã tải xong. */
  loaded: boolean;
  /** Lúc bắt đầu mở khách hiện tại hoặc chuyển trang (ms). */
  openedAt: number;
  counts: SendCounts;
  /** Khách lỗi chắc chắn chưa nhận tin. */
  failed: string[];
  /** Số khách liên tiếp không mở được bằng URL, và bị Inbox chặn nhập tin. */
  urlStreak: number;
  restrictedStreak: number;
  /** Giờ xong của các khách gần nhất, để tính tốc độ thật. */
  recent: number[];
  /** Số tin đã thử gửi trong phiên, dùng cho batchLimit. */
  inBatch: number;
  errorStreak: number;
  /** Không gửi trước mốc này (ms). */
  nextAt: number;
  message: string;
  startedAt: number;
}

/** Bản chụp template lúc bắt đầu; content đã ghép link và nội dung nhập thêm. */
export interface TemplateSnapshot {
  name: string;
  content: string;
  hash: string;
  /** ID các ảnh. */
  images: string[];
}

export interface CampaignInput {
  id?: string;
  name: string;
  pageId: string;
  templateId: string;
  /** Giá trị của {{custom_text}}. */
  customText: string;
  /** Nội dung sửa riêng cho chiến dịch này; không có thì dùng nội dung của template. */
  content?: string | null;
  /** null là toàn bộ khách của Page lúc bắt đầu. */
  recipientKeys: string[] | null;
}

export interface Campaign extends CampaignInput {
  id: string;
  /** Đang chạy thì trạng thái và số đếm mới nhất nằm trong sendState. */
  status: 'DRAFT' | 'RUNNING' | 'DONE' | 'ENDED';
  template: TemplateSnapshot | null;
  /** Số người nhận lúc bắt đầu. */
  total: number;
  counts: SendCounts;
  failedKeys: string[];
  createdAt: number;
  startedAt: number;
  endedAt: number;
}

export interface SendSession {
  runId: string;
  templateName: string;
  status: SendStatus;
  counts: SendCounts;
  startedAt: number;
  endedAt: number;
}
