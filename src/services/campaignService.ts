import type { Customer, Ledger, SendConfig, TemplateSnapshot } from '../types';
import { customerKey } from './customerService';
import { createSentIndex } from './duplicates';
import { inboxUrl } from './inboxUrl';
import { MAX_MESSAGE_LENGTH, render } from './templateService';

const DAY_MS = 86_400_000;
/** Thời gian mở hội thoại và gửi, dùng để ước tính khi chưa đo được. */
const WORK_SEC = 5;

export const RECEIVED = 'Đã nhận nội dung này';

/** Lý do không gửi cho khách này; rỗng là gửi được. */
export function exclusion(
  customer: Customer,
  template: TemplateSnapshot,
  received: string[],
): string {
  if (customer.doNotContact) return 'Không liên hệ';
  if (received.includes(template.hash)) return RECEIVED;
  const { text, missing } = render(template.content, customer);
  if (missing.length) return `Thiếu dữ liệu: ${missing.join(', ')}`;
  if (text.length > MAX_MESSAGE_LENGTH) return `Tin dài quá ${MAX_MESSAGE_LENGTH} ký tự`;
  return '';
}

/** Mở được thẳng bằng URL; không thì phải tìm trong danh sách Inbox. */
export const canOpen = (c: Customer) =>
  c.urlStatus !== 'mismatch' && inboxUrl(c.pageId, c.threadId) !== '';

/** Tìm khách theo khoá; khoá Inbox cũ vẫn đúng sau khi được gộp vào khách API. */
export function createFinder(customers: Customer[]) {
  const byKey = new Map(customers.map((c) => [customerKey({ ...c, psid: '' }), c]));
  for (const c of customers) byKey.set(customerKey(c), c);
  return (key: string) => byKey.get(key);
}

export interface Plan {
  recipients: Customer[];
  excluded: { reason: string; count: number }[];
  /** Số người nhận đã quá 24 giờ kể từ tin cuối của họ. */
  late: number;
  /** Số người nhận phải tìm trong danh sách Inbox. */
  fallback: number;
}

export function planCampaign(
  { pageId, recipientKeys }: { pageId: string; recipientKeys: string[] | null },
  template: TemplateSnapshot,
  all: Customer[],
  ledger: Ledger,
  now: number,
): Plan {
  const inPage = all.filter((c) => c.pageId === pageId);
  const find = createFinder(inPage);
  const chosen = recipientKeys ? recipientKeys.map(find) : inPage;
  const received = createSentIndex(all, ledger);
  const reasons = new Map<string, number>();
  const recipients = new Set<Customer>();
  for (const customer of new Set(chosen)) {
    const reason = customer && exclusion(customer, template, received(customer));
    if (customer && !reason) recipients.add(customer);
    else if (reason) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  const gone = chosen.filter((c) => !c).length;
  if (gone) reasons.set('Không còn trong danh sách khách', gone);
  const list = [...recipients];
  return {
    recipients: list,
    excluded: [...reasons].map(([reason, count]) => ({ reason, count })),
    late: list.filter((c) => now - (c.lastInboundAt ?? 0) > DAY_MS).length,
    fallback: list.filter((c) => !canOpen(c)).length,
  };
}

/** Giây cần để gửi cho số khách này, chưa tính lúc ngoài khung giờ. */
export function estimateSeconds(count: number, send: SendConfig, perCustomer?: number): number {
  const each = perCustomer ?? Math.max(3600 / send.maxPerHour, send.delaySec + WORK_SEC);
  const breaks = Math.floor(Math.max(0, count - 1) / send.batchLimit);
  return Math.round(count * each + breaks * send.sessionBreakMin * 60);
}

/** Khách/giờ đo từ giờ xong của các khách gần nhất; null là chưa đủ số liệu. */
export function measuredSpeed(recent: number[]): number | null {
  const span = recent.length > 1 ? recent.at(-1)! - recent[0]! : 0;
  return span > 0 ? Math.round(((recent.length - 1) * 3_600_000) / span) : null;
}

/** Giây giữa hai khách gần đây, lấy trung vị để lần nghỉ giữa phiên không làm lệch. */
export function typicalGap(recent: number[]): number | undefined {
  const gaps = recent.slice(1).map((at, i) => at - recent[i]!);
  const middle = gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  return middle === undefined ? undefined : middle / 1000;
}
