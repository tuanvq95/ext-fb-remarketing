import { beforeEach, expect, test, vi } from 'vitest';
import { handle } from '../src/background/messages';
import * as scanner from '../src/background/scanner';
import { extractAddress } from '../src/services/address';
import { isOptOut } from '../src/services/optOut';
import { customerStats } from '../src/services/stats';
import { getCustomers, toStored } from '../src/storage/customers';
import { getSendState } from '../src/storage/sendState';
import { writeStorage } from '../src/storage/write';
import { customer } from './fixtures';
import { fakeChrome } from './fakeChrome';

beforeEach(() => fakeChrome());

test('trích địa chỉ: chỉ khi đủ rõ', () => {
  expect(extractAddress('Địa chỉ: 12 Nguyễn Trãi, quận 5')).toBe('12 Nguyễn Trãi, quận 5');
  expect(extractAddress('ship tới 5 đường Láng, phường Láng Hạ nhé')).toContain('đường Láng');
  expect(extractAddress('quận nào cũng được')).toBe('');
  expect(extractAddress('giá 200 nhé shop')).toBe('');
  expect(extractAddress(undefined)).toBe('');
});

test('nhận diện từ chối nhận tin, không nhận nhầm', () => {
  for (const text of ['STOP', 'đừng gửi nữa', 'mình không muốn nhận tin', 'huỷ đăng ký']) {
    expect(isOptOut(text), text).toBe(true);
  }
  for (const text of ['xe dừng ở đâu', 'gửi cho mình mẫu này', 'không nhận được hàng']) {
    expect(isOptOut(text), text).toBe(false);
  }
});

test('thống kê', () => {
  const list = [customer('1', { phone: 'x', address: 'y' }), customer('2', { doNotContact: true })];
  expect(customerStats(list, { '10:1': ['h'] })).toMatchObject({
    total: 2,
    phone: 1,
    missing: 1,
    contacted: 1,
    notContacted: 1,
    blocked: 1,
  });
});

test('quét: tự đánh dấu khách từ chối; bỏ đánh dấu rồi thì tin cũ không đánh dấu lại', async () => {
  vi.stubGlobal('setTimeout', (fn: () => void) => queueMicrotask(fn));
  let updated = '1';
  const messages = [{ from: { id: 'u' }, message: 'đừng gửi nữa', created_time: '2026-12-01' }];
  vi.stubGlobal('fetch', async (input: string) =>
    Response.json(
      input.includes('/conversations')
        ? { data: [{ id: 'c', updated_time: updated, participants: { data: [{ id: 'u' }] } }] }
        : { messages: { data: messages } },
    ),
  );
  await chrome.storage.session.set({ auth: { pageToken: 'P' } });
  await writeStorage({ settings: { facebook: { pageId: '10' } } });
  const scan = async () => {
    await scanner.start();
    await scanner.kick();
    return (await getCustomers())[0]!;
  };
  expect((await scan()).doNotContact).toBe(true);

  await handle('customer.update', { key: '10:u', patch: { doNotContact: false } });
  updated = '2';
  expect((await scan()).doNotContact).toBe(false);
});

test('Inbox gửi theo danh sách: người ngoài không bị lưu hay gửi', async () => {
  const api = customer('1', { name: 'A', conversationLink: '/1/inbox/500/' });
  await writeStorage({
    customers: toStored([api, customer('2', { name: 'B' })]),
    settings: { mode: 'INBOX', templates: [{ id: 't', name: 'n', content: 'hi', enabled: true }] },
  });
  const started = await handle(
    'inbox.start',
    { templateId: 't', pageId: '10', scanOnly: false, keys: ['10:1'] },
    1,
  );
  const run = (started as { data: { runId: string; runner: string } }).data;
  const claim = (threadId: string, name: string) =>
    handle('inbox.claim', { ...run, threadId, name });

  expect(await claim('900', 'Người lạ')).toMatchObject({ data: { action: 'next' } });
  expect(await getCustomers()).toHaveLength(2);
  expect(await claim('500', 'A')).toMatchObject({ data: { action: 'send' } });
  expect((await getSendState()).targets).toEqual([]);
});

test('Inbox hết danh sách mà còn khách chưa tìm thấy thì báo', async () => {
  await writeStorage({
    settings: { mode: 'INBOX', templates: [{ id: 't', name: 'n', content: 'hi', enabled: true }] },
  });
  const started = await handle(
    'inbox.start',
    { templateId: 't', pageId: '10', scanOnly: false, keys: ['10:1', '10:2'] },
    1,
  );
  await handle('inbox.finish', (started as { data: object }).data);
  expect((await getSendState()).message).toContain('Không tìm thấy 2');
});
