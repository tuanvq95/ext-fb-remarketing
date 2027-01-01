import { asObject, type Raw } from '../storage/raw';
import { normalizeSettings } from '../storage/settings';
import type { Campaign, Contact, Customer, Ledger, SendSession, Settings } from '../types';
import { normalizeCustomer } from './customerService';

export const PARTS = ['settings', 'templates', 'customers', 'campaigns', 'history'] as const;
export type Part = (typeof PARTS)[number];
export type Mode = 'merge' | 'replace' | 'skip';
export type Choices = Record<Part, Mode>;

export interface History {
  contacts: Record<string, Contact[]>;
  sessions: SendSession[];
}

/** Nội dung một file sao lưu; phần không có trong file là null. */
export interface Backup {
  /** 0 là file bản cũ, không ghi ngày. */
  exportedAt: number;
  /** Gồm cả template. */
  settings: Settings | null;
  /** Dữ liệu ảnh của template, theo id. */
  images: Raw;
  customers: Customer[] | null;
  sentLedger: Ledger;
  campaigns: Campaign[] | null;
  history: History | null;
}

export const serialize = (value: unknown) => JSON.stringify(value, null, 2);

export const toFile = (backup: Omit<Backup, 'exportedAt'>, now: number) => ({
  app: 'fanpage-remarketing',
  version: 3,
  exportedAt: now,
  ...backup,
});

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (cause) {
    throw new Error('File không phải JSON hợp lệ', { cause });
  }
}

const TEXT_FIELDS = [
  'pageId',
  'psid',
  'threadId',
  'conversationId',
  'conversationLink',
  'name',
  'phone',
  'address',
  'note',
  'conversationUpdatedAt',
] as const;

const isText = (value: unknown) => typeof value === 'string';
const isTexts = (value: unknown) => Array.isArray(value) && value.every(isText);
const isCounts = (value: unknown) =>
  ['sent', 'skipped', 'restricted', 'failed', 'unknown'].every((key) =>
    Number.isFinite(asObject(value)[key]),
  );

function isContacts(value: unknown): value is Contact[] {
  return (
    Array.isArray(value) &&
    value.map(asObject).every((h) => Number.isFinite(h.at) && isText(h.campaignId ?? ''))
  );
}

function isCustomer(value: unknown): value is Customer {
  const c = asObject(value);
  return (
    TEXT_FIELDS.every((field) => isText(c[field])) &&
    Boolean(c.pageId) &&
    Boolean(c.psid || c.threadId) &&
    (c.lastInboundAt === null || Number.isFinite(c.lastInboundAt)) &&
    typeof c.doNotContact === 'boolean' &&
    isContacts(c.contactHistory) &&
    Number.isFinite(c.scannedAt) &&
    Number.isFinite(c.updatedAt)
  );
}

function isCampaign(value: unknown): value is Campaign {
  const c = asObject(value);
  const t = asObject(c.template);
  return (
    [c.id, c.name, c.pageId, c.templateId, c.customText, c.content ?? ''].every(isText) &&
    ['DRAFT', 'RUNNING', 'DONE', 'ENDED'].includes(c.status as string) &&
    (c.recipientKeys === null || isTexts(c.recipientKeys)) &&
    (c.template === null || ([t.name, t.content, t.hash].every(isText) && isTexts(t.images))) &&
    isCounts(c.counts) &&
    isTexts(c.failedKeys) &&
    [c.createdAt, c.startedAt, c.endedAt].every(Number.isFinite)
  );
}

function isSession(value: unknown): value is SendSession {
  const s = asObject(value);
  return (
    [s.runId, s.templateName, s.status].every(isText) &&
    isCounts(s.counts) &&
    Number.isFinite(s.startedAt)
  );
}

const isLedger = (value: unknown): value is Ledger =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every(isTexts);

const isTemplate = (value: unknown) => {
  const t = asObject(value);
  return [t.id, t.name, t.content].every(isText) && typeof t.enabled === 'boolean';
};

function list<T>(value: unknown, test: (item: unknown) => item is T, name: string): T[] {
  if (!Array.isArray(value)) throw new Error(`File không có danh sách ${name}`);
  const bad = value.findIndex((item) => !test(item));
  if (bad >= 0) throw new Error(`Mục ${name} thứ ${bad + 1} trong file sai cấu trúc`);
  return value as T[];
}

function readSettings(value: unknown): Settings {
  const raw = asObject(value);
  if (!Array.isArray(raw.templates) || !raw.templates.every(isTemplate) || !raw.facebook) {
    throw new Error('Phần cấu hình trong file sai cấu trúc');
  }
  return normalizeSettings(raw);
}

function readLedger(value: unknown): Ledger {
  if (!isLedger(value)) throw new Error('Sổ đã gửi trong file sai cấu trúc');
  return value;
}

/** Khách đang gửi dở ở máy cũ: không biết kết quả. */
const settle = (contacts: Contact[]) =>
  contacts.map((h) => (h.status === 'SENDING' ? { ...h, status: 'UNKNOWN' } : h));

function readHistory(value: unknown): History | null {
  if (value === null || value === undefined) return null;
  const { contacts, sessions } = asObject(value);
  const entries = Object.entries(asObject(contacts));
  if (!entries.every(([, items]) => isContacts(items))) {
    throw new Error('Lịch sử trong file sai cấu trúc');
  }
  return {
    contacts: Object.fromEntries(entries.map(([key, items]) => [key, settle(items as Contact[])])),
    sessions: list(sessions, isSession, 'phiên gửi'),
  };
}

const withoutHistory = (customers: Customer[]) =>
  customers.map((c) => normalizeCustomer({ ...c, contactHistory: [] }));

/** Kiểm tra toàn bộ file. Đọc được cả file cấu hình và file khách hàng của bản cũ. */
export function parseBackup(text: string, keyOf: (c: Customer) => string): Backup {
  const raw = asObject(parseJson(text));
  const empty: Backup = {
    exportedAt: 0,
    settings: null,
    images: {},
    customers: null,
    sentLedger: {},
    campaigns: null,
    history: null,
  };
  if (raw.app === 'fanpage-remarketing' && raw.version === 3) {
    return {
      exportedAt: Number(raw.exportedAt) || 0,
      settings: readSettings(raw.settings),
      images: asObject(raw.images),
      customers: withoutHistory(list(raw.customers, isCustomer, 'khách')),
      sentLedger: readLedger(raw.sentLedger),
      campaigns: list(raw.campaigns, isCampaign, 'chiến dịch').map((c) =>
        c.status === 'RUNNING' ? { ...c, status: 'ENDED' } : c,
      ),
      history: readHistory(raw.history),
    };
  }
  if (raw.app === undefined && raw.version === 1 && 'data' in raw) {
    const customers = list(raw.data, isCustomer, 'khách');
    const contacts = Object.fromEntries(
      customers
        .filter((c) => c.contactHistory.length)
        .map((c) => [keyOf(c), settle(c.contactHistory)]),
    );
    return {
      ...empty,
      customers: withoutHistory(customers),
      sentLedger: readLedger(raw.sentLedger ?? {}),
      history: Object.keys(contacts).length ? { contacts, sessions: [] } : null,
    };
  }
  if (raw.app === undefined && [1, 2].includes(raw.version as number) && 'templates' in raw) {
    return { ...empty, settings: readSettings(raw), images: asObject(raw.images) };
  }
  throw new Error('Không phải file sao lưu của extension này, hoặc phiên bản chưa được hỗ trợ');
}

export const imageIds = (settings: Settings | null) => [
  ...new Set(settings?.templates.flatMap((t) => t.images.map((image) => image.id)) ?? []),
];
