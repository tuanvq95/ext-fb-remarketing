import type { Customer, Ledger } from '../types';
import { sentTo } from './duplicates';

const DAY_MS = 24 * 60 * 60 * 1000;

export type TimeFilter = 'all' | '1' | '7' | '30' | '90' | 'inactive' | 'range';
export type YesNo = 'all' | 'yes' | 'no';

export interface CustomerFilter {
  text: string;
  time: TimeFilter;
  /** Ngày dạng YYYY-MM-DD theo giờ máy, tính cả hai đầu; rỗng là không giới hạn. */
  from: string;
  to: string;
  tag: string;
  pageId: string;
  phone: YesNo;
  address: YesNo;
  sent: YesNo;
  thread: YesNo;
  blocked: YesNo;
}

export const NO_FILTER: CustomerFilter = {
  text: '',
  time: 'all',
  from: '',
  to: '',
  tag: '',
  pageId: '',
  phone: 'all',
  address: 'all',
  sent: 'all',
  thread: 'all',
  blocked: 'all',
};

/** Lần nhắn cuối của khách; không biết thì lấy giờ tin cuối của hội thoại. */
export const lastMessageAt = (c: Customer): number | null =>
  c.lastInboundAt ?? (Date.parse(c.conversationUpdatedAt) || null);

const midnight = (date: string, plusDays = 0) => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year!, month! - 1, day! + plusDays).getTime();
};

function timeTest(f: CustomerFilter, inactiveDays: number, now: number) {
  if (f.time === 'all') return () => true;
  if (f.time === 'inactive') return (at: number) => at < now - inactiveDays * DAY_MS;
  if (f.time === 'range') {
    const from = f.from ? midnight(f.from) : -Infinity;
    const to = f.to ? midnight(f.to, 1) : Infinity;
    return (at: number) => at >= from && at < to;
  }
  const since = now - Number(f.time) * DAY_MS;
  return (at: number) => at >= since;
}

const yesNo = (want: YesNo, value: unknown) =>
  want === 'all' || (want === 'yes') === Boolean(value);

export function filterCustomers(
  customers: Customer[],
  f: CustomerFilter,
  { ledger, inactiveDays, now }: { ledger: Ledger; inactiveDays: number; now: number },
): Customer[] {
  const inTime = timeTest(f, inactiveDays, now);
  const text = f.text.trim().toLowerCase();
  const tag = f.tag.toLowerCase();
  return customers.filter((c) => {
    const at = lastMessageAt(c);
    return (
      (f.time === 'all' || (at !== null && inTime(at))) &&
      (!f.pageId || c.pageId === f.pageId) &&
      (!tag || c.tags.some((t) => t.toLowerCase() === tag)) &&
      yesNo(f.phone, c.phone) &&
      yesNo(f.address, c.address) &&
      yesNo(f.sent, sentTo(c, ledger).length) &&
      yesNo(f.thread, c.threadId) &&
      yesNo(f.blocked, c.doNotContact) &&
      (!text || [c.name, c.psid, c.threadId, c.phone].some((v) => v.toLowerCase().includes(text)))
    );
  });
}

export function summarize(chosen: Customer[], now: number) {
  return {
    total: chosen.length,
    /** Khách nhắn quá 24 giờ trước, hoặc không rõ khách nhắn lúc nào. */
    over24h: chosen.filter((c) => (c.lastInboundAt ?? 0) < now - DAY_MS).length,
    noThread: chosen.filter((c) => !c.threadId).length,
    blocked: chosen.filter((c) => c.doNotContact).length,
  };
}
