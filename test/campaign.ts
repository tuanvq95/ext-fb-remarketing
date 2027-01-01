import { handle } from '../src/background/messages';
import type { Next } from '../src/background/queue';
import { toStored } from '../src/storage/customers';
import { writeStorage } from '../src/storage/write';
import type { Customer } from '../src/types';
import type { fakeChrome } from './fakeChrome';
import { customer } from './fixtures';

export const TAB = 7;
export const LIST_URL = 'https://business.facebook.com/latest/inbox/all/?asset_id=10';

export interface Run {
  runId: string;
  runner: string;
}

export async function call<T>(type: string, payload?: unknown, tab = TAB): Promise<T> {
  const response = await handle(type, payload, tab);
  if (!response.ok) throw new Error(response.error);
  return response.data as T;
}

/** Khách có ID Inbox 101, 102… */
export const people = (count: number, patch: Partial<Customer> = {}): Customer[] =>
  Array.from({ length: count }, (_, i) =>
    customer(String(i + 1), { threadId: String(101 + i), ...patch }),
  );

export const saveCustomers = (list: Customer[]) => writeStorage({ customers: toStored(list) });

export const draft = (recipientKeys: string[] | null = null, patch: object = {}) =>
  call<string>('campaign.save', {
    name: 'Đợt 1',
    pageId: '10',
    templateId: 't',
    customText: '',
    recipientKeys,
    ...patch,
  });

export const startCampaign = async (recipientKeys: string[] | null = null) =>
  call<Run>('campaign.start', await draft(recipientKeys));

export const lastUrl = (fake: ReturnType<typeof fakeChrome>) =>
  fake.tabs.update.mock.calls.at(-1)?.[1].url ?? '';

/** Hỏi việc kế và làm như trình duyệt: trang chuyển đi thì tải xong rồi hỏi lại. */
export async function step(
  run: Run,
  fake: ReturnType<typeof fakeChrome>,
  from = LIST_URL,
): Promise<{ run: Run; next: Next }> {
  const next = await call<Next>('inbox.next', { ...run, href: from });
  if (next.action !== 'leave') return { run, next };
  const href = lastUrl(fake);
  const loaded = await call<Run>('inbox.loaded', href);
  return { run: loaded, next: await call<Next>('inbox.next', { ...loaded, href }) };
}
