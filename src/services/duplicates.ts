import type { Customer, Ledger } from '../types';
import { customerKey } from './customerService';

const nameKey = (c: Customer) =>
  c.name.trim() ? `${c.pageId}\n${c.name.trim().toLowerCase()}` : '';

const linkParts = (link: string) => link.split(/[/?&=#]+/).filter(Boolean);

/** Liên kết hội thoại của API có chứa ID hội thoại Inbox hay không. */
export const linkHasThread = (link: string, threadId: string) =>
  Boolean(threadId) && linkParts(link).includes(threadId);

/**
 * Nội dung khách đã nhận theo sổ. Khách API ghép được ID Inbox thì tính cả phần ghi
 * dưới khoá Inbox trước khi ghép.
 */
export function sentTo(c: Customer, ledger: Ledger): string[] {
  const own = ledger[customerKey(c)] ?? [];
  if (!c.psid || !c.threadId) return own;
  return [...own, ...(ledger[customerKey({ ...c, psid: '' })] ?? [])];
}

type Index = Map<string, string[]>;

function add(index: Index, key: string, hashes: string[]) {
  if (key) index.set(key, [...(index.get(key) ?? []), ...hashes]);
}

/**
 * Trả về hàm cho biết các nội dung một khách đã nhận, kể cả qua bản ghi ở chế độ kia.
 * Trùng tên giữa hai chế độ cũng tính: thà bỏ sót còn hơn gửi hai lần.
 * Lập chỉ mục một lần để dùng được với hàng nghìn khách.
 */
export function createSentIndex(all: Customer[], ledger: Ledger) {
  const byName: [Index, Index] = [new Map(), new Map()]; // [API, Inbox]
  const byThread: Index = new Map(); // bản ghi Inbox, theo threadId
  const byLink: Index = new Map(); // bản ghi API, theo từng đoạn của liên kết

  for (const c of all) {
    const hashes = sentTo(c, ledger);
    if (!hashes.length) continue;
    add(byName[c.psid ? 0 : 1], nameKey(c), hashes);
    if (c.psid) {
      for (const part of linkParts(c.conversationLink)) add(byLink, `${c.pageId}\n${part}`, hashes);
    } else add(byThread, `${c.pageId}\n${c.threadId}`, hashes);
  }

  return (customer: Customer): string[] => {
    const own = sentTo(customer, ledger);
    const otherName = byName[customer.psid ? 1 : 0].get(nameKey(customer)) ?? [];
    const linked = customer.psid
      ? linkParts(customer.conversationLink).flatMap(
          (part) => byThread.get(`${customer.pageId}\n${part}`) ?? [],
        )
      : (byLink.get(`${customer.pageId}\n${customer.threadId}`) ?? []);
    return [...own, ...otherName, ...linked];
  };
}

export const sentHashes = (customer: Customer, all: Customer[], ledger: Ledger) =>
  createSentIndex(all, ledger)(customer);
