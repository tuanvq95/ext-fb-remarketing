import { beforeEach, expect, test, vi } from 'vitest';
import { handle } from '../src/background/messages';
import * as scanner from '../src/background/scanner';
import { extractAddress } from '../src/services/address';
import { isOptOut } from '../src/services/optOut';
import { customerStats } from '../src/services/stats';
import { getCustomers } from '../src/storage/customers';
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
