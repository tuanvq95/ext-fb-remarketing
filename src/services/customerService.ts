import type { Contact, Customer, UrlStatus } from '../types';

export const customerKey = (c: Pick<Customer, 'pageId' | 'psid' | 'threadId'>) =>
  `${c.pageId}:${c.psid || `t:${c.threadId}`}`;

export const newCustomer = (pageId: string, now: number): Customer => ({
  pageId,
  psid: '',
  threadId: '',
  conversationId: '',
  conversationLink: '',
  name: '',
  phone: '',
  address: '',
  note: '',
  avatarUrl: '',
  tags: [],
  urlStatus: 'pending',
  lastInboundAt: null,
  conversationUpdatedAt: '',
  doNotContact: false,
  contactHistory: [],
  scannedAt: now,
  updatedAt: now,
});

const MAX_TAG_LENGTH = 30;

/** Bỏ khoảng trắng thừa; cùng một tag viết hoa hay thường là một. */
export function cleanTags(tags: unknown): string[] {
  const byKey = new Map<string, string>();
  for (const tag of Array.isArray(tags) ? tags : []) {
    if (typeof tag !== 'string') continue;
    const text = tag.replace(/\s+/g, ' ').trim().slice(0, MAX_TAG_LENGTH).trim();
    if (text && !byKey.has(text.toLowerCase())) byKey.set(text.toLowerCase(), text);
  }
  return [...byKey.values()];
}

/** Ảnh chỉ được tải từ máy chủ ảnh của Facebook, vì file nhập vào có thể chứa địa chỉ lạ. */
export function safeAvatar(value: unknown): string {
  if (typeof value !== 'string' || !URL.canParse(value)) return '';
  const { protocol, hostname } = new URL(value);
  return protocol === 'https:' && /\.(fbcdn\.net|fbsbx\.com)$/.test(hostname) ? value : '';
}

const URL_STATUSES: UrlStatus[] = ['pending', 'valid', 'invalid', 'mismatch'];

/** Dữ liệu của bản cũ hoặc từ file chưa có các trường thêm sau. */
export const normalizeCustomer = (c: Customer): Customer => ({
  ...c,
  avatarUrl: safeAvatar(c.avatarUrl),
  tags: cleanTags(c.tags),
  urlStatus: URL_STATUSES.includes(c.urlStatus) ? c.urlStatus : 'pending',
});

const latest = (a: number | null, b: number | null) => Math.max(a ?? 0, b ?? 0) || null;

export function mergeHistory(a: Contact[], b: Contact[]): Contact[] {
  const byKey = new Map([...b, ...a].map((c) => [`${c.campaignId}|${c.channel}|${c.at}`, c]));
  return [...byKey.values()].sort((x, y) => x.at - y.at);
}

/** Giữ dữ liệu đã có (kể cả đã sửa tay), chỉ điền chỗ còn trống. */
export function mergeCustomer(current: Customer, incoming: Customer): Customer {
  return {
    ...current,
    threadId: current.threadId || incoming.threadId,
    conversationId: incoming.conversationId || current.conversationId,
    conversationLink: incoming.conversationLink || current.conversationLink,
    name: current.name || incoming.name,
    phone: current.phone || incoming.phone,
    address: current.address || incoming.address,
    note: current.note || incoming.note,
    avatarUrl: incoming.avatarUrl || current.avatarUrl,
    tags: cleanTags([...current.tags, ...incoming.tags]),
    urlStatus: current.urlStatus === 'pending' ? incoming.urlStatus : current.urlStatus,
    phoneVerified: current.phoneVerified || incoming.phoneVerified,
    addressVerified: current.addressVerified || incoming.addressVerified,
    lastInboundAt: latest(current.lastInboundAt, incoming.lastInboundAt),
    conversationUpdatedAt: incoming.conversationUpdatedAt || current.conversationUpdatedAt,
    // Đã yêu cầu không liên hệ thì không bị dữ liệu khác bỏ đi.
    doNotContact: current.doNotContact || incoming.doNotContact,
    contactHistory: mergeHistory(current.contactHistory, incoming.contactHistory),
    scannedAt: Math.min(current.scannedAt, incoming.scannedAt),
    updatedAt: Math.max(current.updatedAt, incoming.updatedAt),
  };
}

export function upsertCustomers(current: Customer[], incoming: Customer[]): Customer[] {
  const byKey = new Map(current.map((c) => [customerKey(c), c]));
  for (const customer of incoming) {
    const key = customerKey(customer);
    const existing = byKey.get(key);
    byKey.set(key, existing ? mergeCustomer(existing, customer) : customer);
  }
  return [...byKey.values()];
}
