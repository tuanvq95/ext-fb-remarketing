import type { Contact, Customer, Ledger } from '../types';
import { asObject } from './raw';
import { createLock } from './write';

export const CUSTOMERS_KEY = 'customers';
/** Lịch sử liên hệ lưu riêng từng khách: gửi một tin không phải ghi lại cả danh sách. */
export const HISTORY_PREFIX = 'history:';
const HISTORY_PER_CUSTOMER = 20;

export interface CustomerData {
  version: 1;
  data: Customer[];
}

/** File export kèm sổ đã gửi để khôi phục không làm gửi trùng. */
export interface CustomerFile extends CustomerData {
  sentLedger: Ledger;
}

/** Mọi thao tác ghi danh sách khách phải đi qua khoá này (chỉ trong Service Worker). */
export const customersLock = createLock();

export const historyKey = (key: string) => `${HISTORY_PREFIX}${key}`;

/** Danh sách khách, KHÔNG kèm lịch sử (contactHistory rỗng). */
export async function getCustomers(): Promise<Customer[]> {
  const stored = await chrome.storage.local.get(CUSTOMERS_KEY);
  const data = asObject(stored[CUSTOMERS_KEY]).data;
  return Array.isArray(data) ? (data as Customer[]) : [];
}

export async function getHistory(key: string): Promise<Contact[]> {
  const stored = await chrome.storage.local.get(historyKey(key));
  return (stored[historyKey(key)] as Contact[] | undefined) ?? [];
}

/** Dùng cho export và import. */
export async function getCustomersWithHistory(keyOf: (c: Customer) => string): Promise<Customer[]> {
  const customers = await getCustomers();
  const stored = await chrome.storage.local.get(customers.map((c) => historyKey(keyOf(c))));
  return customers.map((c) => ({
    ...c,
    contactHistory: (stored[historyKey(keyOf(c))] as Contact[] | undefined) ?? [],
  }));
}

/** Mục cần ghi để thêm hoặc cập nhật một bản ghi liên hệ (cùng campaignId và at). */
export async function contactItem(key: string, contact: Contact) {
  const others = (await getHistory(key)).filter(
    (h) => h.campaignId !== contact.campaignId || h.at !== contact.at,
  );
  return { [historyKey(key)]: [...others, contact].slice(-HISTORY_PER_CUSTOMER) };
}

export const toStored = (data: Customer[]): CustomerData => ({
  version: 1,
  data: data.map((c) => ({ ...c, contactHistory: [] })),
});

export const toCustomerFile = (data: Customer[], sentLedger: Ledger): CustomerFile => ({
  version: 1,
  sentLedger,
  data,
});

export async function removeHistory(keys?: string[]): Promise<void> {
  const targets =
    keys?.map(historyKey) ??
    Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith(HISTORY_PREFIX));
  if (targets.length) await chrome.storage.local.remove(targets);
}
