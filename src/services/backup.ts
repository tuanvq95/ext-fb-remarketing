import { asObject, type Raw } from '../storage/raw';
import { normalizeSettings } from '../storage/settings';
import type { Customer, Ledger, Settings, Template } from '../types';

export type BackupKind = 'settings' | 'customers';
export type Strategy = 'merge' | 'replace';

export const serialize = (value: unknown) => JSON.stringify(value, null, 2);

function parseFile(text: string): Raw {
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (cause) {
    throw new Error('File không phải JSON hợp lệ', { cause });
  }
  const raw = asObject(value);
  if (raw.version !== 1) throw new Error('Phiên bản file không được hỗ trợ');
  return raw;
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

function isCustomer(value: unknown): value is Customer {
  const c = asObject(value);
  return (
    TEXT_FIELDS.every((field) => typeof c[field] === 'string') &&
    Boolean(c.pageId) &&
    Boolean(c.psid || c.threadId) &&
    (c.lastInboundAt === null || Number.isFinite(c.lastInboundAt)) &&
    typeof c.doNotContact === 'boolean' &&
    Array.isArray(c.contactHistory) &&
    c.contactHistory.every((h) => Number.isFinite(asObject(h).at)) &&
    Number.isFinite(c.scannedAt) &&
    Number.isFinite(c.updatedAt)
  );
}

const isLedger = (value: unknown): value is Ledger =>
  Object.values(asObject(value)).every(
    (hashes) => Array.isArray(hashes) && hashes.every((h) => typeof h === 'string'),
  );

export function parseCustomers(text: string): { data: Customer[]; sentLedger: Ledger } {
  const { data, sentLedger = {} } = parseFile(text);
  if (!isLedger(sentLedger)) throw new Error('Sổ đã gửi trong file sai cấu trúc');
  if (!Array.isArray(data)) throw new Error('File không có danh sách khách');
  const bad = data.findIndex((item) => !isCustomer(item));
  if (bad >= 0) throw new Error(`Khách thứ ${bad + 1} trong file sai cấu trúc`);
  return { data: data as Customer[], sentLedger };
}

const isTemplate = (value: unknown): value is Template => {
  const t = asObject(value);
  return (
    typeof t.id === 'string' &&
    typeof t.name === 'string' &&
    typeof t.content === 'string' &&
    typeof t.enabled === 'boolean'
  );
};

export function parseSettings(text: string): Settings {
  const raw = parseFile(text);
  if (!Array.isArray(raw.templates) || !raw.templates.every(isTemplate) || !raw.facebook) {
    throw new Error('File không phải file cấu hình');
  }
  return normalizeSettings(raw);
}
