import type { Customer } from '../types';
import { MAX_MESSAGE_LENGTH, render } from './templateService';

export const WINDOW_MS = 24 * 60 * 60 * 1000;

export type Verdict =
  { ok: true; text: string } | { ok: false; result: 'SKIPPED' | 'RESTRICTED'; reason: string };

/** Điều kiện gửi qua Send API. sentHashes là các nội dung khách này đã nhận. */
export function checkRecipient(
  customer: Customer,
  content: string,
  hash: string,
  sentHashes: string[] | undefined,
  now = Date.now(),
): Verdict {
  const skip = (reason: string): Verdict => ({ ok: false, result: 'SKIPPED', reason });
  if (customer.doNotContact) return skip('Không liên hệ');
  if (sentHashes?.includes(hash)) return skip('Đã nhận nội dung này');
  if (!customer.psid || !customer.lastInboundAt || now - customer.lastInboundAt >= WINDOW_MS) {
    return { ok: false, result: 'RESTRICTED', reason: 'Quá 24 giờ' };
  }
  const { text, missing } = render(content, customer);
  if (missing.length) return skip(`Thiếu dữ liệu: ${missing.join(', ')}`);
  if (text.length > MAX_MESSAGE_LENGTH) return skip('Tin quá dài');
  return { ok: true, text };
}
