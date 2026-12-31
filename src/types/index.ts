export type Mode = 'API' | 'INBOX';

export interface SendConfig {
  delaySec: number;
  batchLimit: number;
  sessionBreakMin: number;
  dailyLimit: number;
  cooldownMin: number;
  autoSubmit: boolean;
}

export interface InboxConfig {
  maxEmptyScrolls: number;
  scrollWaitSec: number;
  selectors: Record<string, string>;
}

export interface Template {
  id: string;
  name: string;
  content: string;
  enabled: boolean;
}

export interface Settings {
  version: 1;
  mode: Mode;
  facebook: { appId: string; pageId: string; pageName: string };
  send: SendConfig;
  inbox: InboxConfig;
  templates: Template[];
}

export interface SettingsPatch {
  mode?: Mode;
  facebook?: Partial<Settings['facebook']>;
  send?: Partial<SendConfig>;
  inbox?: Partial<InboxConfig>;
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

export interface Customer {
  pageId: string;
  psid: string;
  threadId: string;
  conversationId: string;
  conversationLink: string;
  name: string;
  phone: string;
  address: string;
  note: string;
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
  channel: 'API' | 'INBOX';
  status: SendStatus;
  /** Chỉ dùng ở chế độ Inbox. */
  scanOnly: boolean;
  tabId: number | null;
  runner: string;
  skipNext: boolean;
  /** Chỉ gửi các khách này (null = mọi hội thoại); khách gửi xong được bỏ ra. */
  targets: string[] | null;
  runId: string;
  pageId: string;
  template: { name: string; content: string; hash: string };
  queue: string[];
  /** Khách đang được gửi. */
  current: string | null;
  counts: SendCounts;
  /** Số tin đã thử gửi trong phiên, dùng cho batchLimit. */
  inBatch: number;
  errorStreak: number;
  /** Không gửi trước mốc này (ms). */
  nextAt: number;
  message: string;
  startedAt: number;
}

export interface SendSession {
  runId: string;
  templateName: string;
  status: SendStatus;
  counts: SendCounts;
  startedAt: number;
  endedAt: number;
}
