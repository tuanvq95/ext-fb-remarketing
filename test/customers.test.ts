import { beforeEach, expect, test } from 'vitest';
import { handle } from '../src/background/messages';
import { parseBackup } from '../src/services/backup';
import { filterCustomers, NO_FILTER, summarize } from '../src/services/customerFilter';
import { customerKey, mergeCustomer, safeAvatar } from '../src/services/customerService';
import { sentTo } from '../src/services/duplicates';
import { linkInbox, type InboxRow } from '../src/services/inboxMatch';
import { inboxUrl } from '../src/services/inboxUrl';
import { getCustomers, toStored } from '../src/storage/customers';
import { writeStorage } from '../src/storage/write';
import type { Ledger } from '../src/types';
import { customer } from './fixtures';
import { fakeChrome } from './fakeChrome';

const HOUR = 3_600_000;
const NOW = new Date(2027, 0, 15, 12).getTime();

beforeEach(() => void fakeChrome());

const names = (
  customers: ReturnType<typeof customer>[],
  patch: Partial<typeof NO_FILTER>,
  ledger: Ledger = {},
) =>
  filterCustomers(
    customers,
    { ...NO_FILTER, ...patch },
    { ledger, inactiveDays: 90, now: NOW },
  ).map((c) => c.psid);

test('lọc thời gian: đúng mốc 24 giờ, quá hạn, không rõ giờ', () => {
  const at = (psid: string, hours: number, extra = 0) =>
    customer(psid, { lastInboundAt: NOW - hours * HOUR - extra });
  const all = [
    at('24h', 24),
    at('24h+', 24, 1),
    at('90d', 90 * 24),
    at('90d+', 90 * 24, 1),
    customer('hội thoại', { conversationUpdatedAt: new Date(NOW - HOUR).toISOString() }),
    customer('không rõ'),
  ];
  expect(names(all, { time: '1' })).toEqual(['24h', 'hội thoại']);
  expect(names(all, { time: 'inactive' })).toEqual(['90d+']);
  expect(names(all, {})).toHaveLength(6);
  expect(summarize(all, NOW)).toEqual({ total: 6, over24h: 5, noThread: 6, blocked: 0 });
});

test('khoảng ngày tính cả ngày đầu và ngày cuối', () => {
  const on = (
    psid: string,
    ...date: [number, number, number, number?, number?, number?, number?]
  ) => customer(psid, { lastInboundAt: new Date(...date).getTime() });
  const all = [
    on('trước', 2027, 0, 9, 23, 59, 59, 999),
    on('đầu', 2027, 0, 10),
    on('cuối', 2027, 0, 12, 23, 59, 59, 999),
    on('sau', 2027, 0, 13),
  ];
  const range = { time: 'range', from: '2027-01-10', to: '2027-01-12' } as const;
  expect(names(all, range)).toEqual(['đầu', 'cuối']);
  expect(names(all, { ...range, to: '' })).toEqual(['đầu', 'cuối', 'sau']);
  expect(names(all, { ...range, from: '2027-01-12', to: '2027-01-10' })).toEqual([]);
});

test('kết hợp nhiều bộ lọc', () => {
  const fit = { phone: '0901234567', tags: ['VIP'], threadId: '55' };
  const all = [
    customer('1', fit),
    customer('2', { ...fit, phone: '' }),
    customer('3', { ...fit, tags: [] }),
    customer('4', { ...fit, threadId: '' }),
    customer('5', { ...fit, doNotContact: true }),
    customer('6', fit),
    customer('7', { ...fit, pageId: '11' }),
  ];
  const ledger = { '10:6': ['h'] };
  const filter = {
    phone: 'yes',
    tag: 'vip',
    thread: 'yes',
    blocked: 'no',
    sent: 'no',
    pageId: '10',
  } as const;
  expect(names(all, filter, ledger)).toEqual(['1']);
  expect(names(all, { sent: 'yes' }, ledger)).toEqual(['6']);
  expect(names(all, { text: '0901' })).toHaveLength(6);
  expect(names([], filter)).toEqual([]);
});

test('5.000 khách lọc nhanh', () => {
  const all = Array.from({ length: 5000 }, (_, i) =>
    customer(String(i), { lastInboundAt: NOW - i * HOUR, phone: i % 2 ? '09' : '' }),
  );
  const began = performance.now();
  expect(names(all, { time: '7', phone: 'yes', sent: 'no' })).toHaveLength(84);
  expect(performance.now() - began).toBeLessThan(200);
});

test('URL Inbox chỉ nhận ID là số', () => {
  expect(inboxUrl('10', '55')).toBe(
    'https://business.facebook.com/latest/inbox/all/?asset_id=10&mailbox_id=10&selected_item_id=55&thread_type=FB_MESSAGE',
  );
  for (const id of ['', '5 5', '5&x=1', '../5', 't_5', '1'.repeat(31)]) {
    expect(inboxUrl('10', id)).toBe('');
    expect(inboxUrl(id, '55')).toBe('');
  }
});

const AT = Date.parse('2026-12-01T00:00:00Z');
const row = (patch: Partial<InboxRow> = {}): InboxRow => ({
  pageId: '10',
  threadId: '55',
  name: 'Khách A',
  lastAt: AT,
  avatarUrl: '',
  ...patch,
});
const api = (psid: string, patch = {}) =>
  customer(psid, { name: 'Khách A', conversationUpdatedAt: '2026-12-01T00:00:00+0000', ...patch });

test('ghép ID Inbox: chỉ khi trùng cả tên lẫn giờ và khớp duy nhất', () => {
  const linked = (customers: ReturnType<typeof customer>[], patch?: Partial<InboxRow>) =>
    customerKey(linkInbox(customers, row(patch), 1).customer);
  expect(linked([api('1'), api('2', { name: 'Khác' })])).toBe('10:1');
  expect(linked([api('1')], { name: ' khách  a', lastAt: AT + 60_000 })).toBe('10:1');
  expect(linked([api('1')], { lastAt: AT + 60_001 })).toBe('10:t:55');
  expect(linked([api('1')], { lastAt: null })).toBe('10:t:55');
  expect(linked([api('1'), api('2')])).toBe('10:t:55');
  expect(linked([api('1', { threadId: '99' })])).toBe('10:t:55');
  expect(linked([api('1', { pageId: '11' })])).toBe('10:t:55');
  expect(linked([api('1', { name: '' })], { name: '' })).toBe('10:t:55');
});

test('ghép vào khách API: gộp bản ghi Inbox, giữ mốc của API, không tính là đã đổi khi đọc lại', () => {
  const alone = customer('', {
    threadId: '55',
    name: 'Khách A',
    tags: ['VIP'],
    doNotContact: true,
  });
  const first = linkInbox([alone, api('1', { tags: ['Cũ'] })], row({ lastAt: AT + 5 }), 1);
  expect(first).toMatchObject({ known: false, changed: true, mergedKey: '10:t:55' });
  expect(first.customers).toHaveLength(1);
  expect(first.customer).toMatchObject({
    psid: '1',
    threadId: '55',
    tags: ['Cũ', 'VIP'],
    doNotContact: true,
    conversationUpdatedAt: '2026-12-01T00:00:00+0000',
  });
  expect(linkInbox(first.customers, row({ lastAt: AT + 5 }), 1)).toMatchObject({
    known: true,
    changed: false,
    mergedKey: '',
  });
  // Sổ ghi dưới khoá Inbox cũ vẫn có hiệu lực.
  expect(sentTo(first.customer, { '10:t:55': ['h'] })).toEqual(['h']);
});

test('tag: gắn hàng loạt, gỡ, không trùng chữ hoa thường; quét lại không mất', async () => {
  await writeStorage({
    customers: toStored([customer('1', { tags: ['vip'] }), customer('2'), customer('3')]),
  });
  const tag = (payload: object) => handle('customer.tag', payload);
  await tag({ keys: ['10:1', '10:2'], tag: '  VIP ' });
  expect((await getCustomers()).map((c) => c.tags)).toEqual([['vip'], ['VIP'], []]);
  await tag({ keys: ['10:1', '10:3'], tag: 'Vip', remove: true });
  expect((await getCustomers()).map((c) => c.tags)).toEqual([[], ['VIP'], []]);
  expect(await tag({ keys: ['10:1'], tag: '  ' })).toMatchObject({ ok: false });

  const [, second] = await getCustomers();
  expect(mergeCustomer(second!, customer('2')).tags).toEqual(['VIP']);
});

test('dữ liệu cũ thiếu trường mới; ảnh đại diện từ nguồn lạ bị bỏ', async () => {
  const old: Partial<ReturnType<typeof customer>> = customer('1');
  delete old.avatarUrl;
  delete old.tags;
  delete old.urlStatus;
  await writeStorage({ customers: { version: 1, data: [old] } });
  expect(await getCustomers()).toEqual([customer('1')]);

  const file = JSON.stringify({
    version: 1,
    data: [{ ...old, avatarUrl: 'https://evil.example/x.png', tags: 'x', urlStatus: 'lạ' }],
  });
  expect(parseBackup(file, customerKey).customers).toEqual([customer('1')]);
  const good = 'https://scontent.fsgn2-1.fna.fbcdn.net/v/a.jpg?x=1';
  expect(safeAvatar(good)).toBe(good);
  expect(safeAvatar('https://fbcdn.net.evil.example/a.jpg')).toBe('');
  expect(safeAvatar('http://scontent.fbcdn.net/a.jpg')).toBe('');
});
