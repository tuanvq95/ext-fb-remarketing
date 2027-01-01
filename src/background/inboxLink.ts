import { customerKey } from '../services/customerService';
import { inboxUrl } from '../services/inboxUrl';
import { getCustomers } from '../storage/customers';
import { createLock } from '../storage/write';
import type { UrlStatus } from '../types';
import { changeCustomers } from './records';

/** Hội thoại vừa mở bằng URL, chờ trang Inbox xác nhận đúng khách. */
export interface InboxCheck {
  pageId: string;
  threadId: string;
  name: string;
}
interface Pending extends InboxCheck {
  key: string;
  at: number;
}

const CHECKS_KEY = 'inboxChecks';
const CHECK_TTL_MS = 5 * 60_000;
const lock = createLock();

async function readChecks(): Promise<Record<string, Pending>> {
  const stored = await chrome.storage.session.get(CHECKS_KEY);
  const all = (stored[CHECKS_KEY] as Record<string, Pending> | undefined) ?? {};
  return Object.fromEntries(
    Object.entries(all).filter(([, check]) => Date.now() - check.at < CHECK_TTL_MS),
  );
}

export async function openInbox(key: string): Promise<null> {
  const customer = (await getCustomers()).find((c) => customerKey(c) === key);
  if (!customer) throw new Error('Không tìm thấy khách này');
  const { pageId, threadId, name } = customer;
  const url = inboxUrl(pageId, threadId);
  if (!url) throw new Error('Khách chưa có ID Inbox hợp lệ, hãy quét từ Inbox để lấy');
  await lock(async () => {
    const tab = await chrome.tabs.create({ url });
    const check = { key, pageId, threadId, name, at: Date.now() };
    const checks = { ...(await readChecks()), [tab.id!]: check };
    await chrome.storage.session.set({ [CHECKS_KEY]: checks });
  });
  return null;
}

export const pendingCheck = (tabId: number): Promise<InboxCheck | null> =>
  lock(async () => {
    const check = (await readChecks())[tabId];
    if (!check) return null;
    const { pageId, threadId, name } = check;
    return { pageId, threadId, name };
  });

export const reportCheck = (tabId: number, status: UrlStatus): Promise<null> =>
  lock(async () => {
    const { [tabId]: check, ...rest } = await readChecks();
    if (!check) return null;
    await changeCustomers((all) =>
      all.map((c) => (customerKey(c) === check.key ? { ...c, urlStatus: status } : c)),
    );
    await chrome.storage.session.set({ [CHECKS_KEY]: rest });
    return null;
  });
