import type { Contact, Customer } from '../types';

export const customerKey = (c: Pick<Customer, 'pageId' | 'psid' | 'threadId'>) =>
  `${c.pageId}:${c.psid || `t:${c.threadId}`}`;

const latest = (a: number | null, b: number | null) => Math.max(a ?? 0, b ?? 0) || null;

function mergeHistory(a: Contact[], b: Contact[]): Contact[] {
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
