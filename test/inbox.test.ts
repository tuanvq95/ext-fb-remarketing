import { beforeEach, expect, test } from 'vitest';
import { handle } from '../src/background/messages';
import { pageIdFrom, threadIdFrom } from '../src/content/inbox/selectors';
import { createSentIndex, sentHashes } from '../src/services/duplicates';
import { contentHash } from '../src/services/templateService';
import { getCustomers, getHistory, toStored } from '../src/storage/customers';
import { getGuard, getLedger, getSendState } from '../src/storage/sendState';
import { writeStorage } from '../src/storage/write';
import { customer } from './fixtures';
import { fakeChrome } from './fakeChrome';

const CONTENT = 'Chào {{customerName}}';

beforeEach(async () => {
  fakeChrome();
  await writeStorage({
    settings: {
      mode: 'INBOX',
      send: { dailyLimit: 3 },
      templates: [{ id: 't', name: 'KM', content: CONTENT, enabled: true }],
    },
  });
});

async function call<T>(type: string, payload?: unknown, tab = 7): Promise<T> {
  const response = await handle(type, payload, tab);
  if (!response.ok) throw new Error(response.error);
  return response.data as T;
}
type Run = { runId: string; runner: string };
const start = (scanOnly = false) =>
  call<Run>('inbox.start', { templateId: 't', pageId: '10', scanOnly });
const claim = (run: Run, threadId: string, name = `KH ${threadId}`) =>
  call<{ action: string; text?: string }>('inbox.claim', { ...run, threadId, name });
const report = (run: Run, patch: object = {}) =>
  call('inbox.report', { ...run, outcome: 'SENT', ...patch });

test('đọc ID hội thoại và Page từ URL', () => {
  expect(threadIdFrom('https://business.facebook.com/x?asset_id=1&selected_item_id=55')).toBe('55');
  expect(threadIdFrom('https://www.facebook.com/messages/t/66/')).toBe('66');
  expect(threadIdFrom('https://www.facebook.com/')).toBe('');
  expect(pageIdFrom('https://business.facebook.com/x?asset_id=9', '1')).toBe('9');
  expect(pageIdFrom('https://www.facebook.com/x', '1')).toBe('1');
});

test('ghi sổ trước khi gửi; phiên mới không gửi lại', async () => {
  const run = await start();
  expect(await claim(run, '1')).toEqual({ action: 'send', text: 'Chào KH 1' });
  expect((await getLedger())['10:t:1']).toHaveLength(1);
  await report(run);
  await call('send.end');

  expect(await claim(await start(), '1')).toMatchObject({ action: 'next' });
});

test('chưa bấm gửi thì gỡ khỏi sổ', async () => {
  const run = await start();
  await claim(run, '1');
  await report(run, { outcome: 'FAILED', notSent: true });
  expect((await getLedger())['10:t:1']).toEqual([]);
});

test('dừng, dailyLimit và runner cũ không được gửi', async () => {
  const run = await start();
  for (const id of ['1', '2', '3']) {
    await claim(run, id);
    await report(run);
  }
  expect(await claim(run, '4')).toMatchObject({ action: 'stop' });
  expect((await getSendState()).status).toBe('PAUSED');
  const next = await call<Run>('inbox.resume');
  expect(await claim(run, '5')).toMatchObject({ action: 'stop' });
  expect(next.runner).not.toBe(run.runner);
});

test('tải lại trang lúc đang gửi: tạm dừng, khách đó là UNKNOWN, không gửi lại', async () => {
  const run = await start();
  await claim(run, '1');
  await call('inbox.loaded', undefined, 7);
  expect((await getSendState()).status).toBe('PAUSED');
  const next = await call<Run>('inbox.resume');
  expect(await getSendState()).toMatchObject({ current: null, counts: { unknown: 1 } });
  expect((await getHistory('10:t:1')).at(-1)?.status).toBe('UNKNOWN');
  expect(await claim(next, '1')).toMatchObject({ action: 'next' });
});

test('cảnh báo của Meta: dừng và cooldown', async () => {
  const run = await start();
  await claim(run, '1');
  await report(run, { outcome: 'UNKNOWN', warning: true });
  expect((await getSendState()).status).toBe('PAUSED');
  expect((await getGuard()).cooldownUntil).toBeGreaterThan(Date.now());
  await expect(call('inbox.resume')).rejects.toThrow('cảnh báo');
});

test('Do Not Contact và Bỏ qua', async () => {
  const blocked = customer('', { threadId: '1', name: 'KH 1', doNotContact: true });
  await writeStorage({ customers: toStored([blocked]) });
  const run = await start();
  expect(await claim(run, '1')).toMatchObject({ action: 'next' });
  await call('send.skip');
  expect(await claim(run, '2')).toMatchObject({ action: 'next' });
  expect(await claim(run, '3')).toMatchObject({ action: 'send' });
});

test('chỉ quét: lưu khách, không ghi sổ', async () => {
  const run = await start(true);
  expect(await claim(run, '1')).toEqual({ action: 'next', known: false });
  expect(await claim(run, '1')).toEqual({ action: 'next', known: true });
  expect(await getCustomers()).toHaveLength(1);
  expect(await getLedger()).toEqual({});
});

test('không gửi lại cho khách đã nhận qua API (khớp liên kết hoặc tên)', async () => {
  const hash = await contentHash(CONTENT);
  const linked = customer('1', { name: 'Tên khác', conversationLink: '/inbox/t/500/' });
  const named = customer('2', { name: 'Trùng Tên' });
  await writeStorage({
    customers: toStored([linked, named]),
    sentLedger: { '10:1': [hash], '10:2': [hash] },
  });
  const run = await start();
  expect(await claim(run, '500')).toMatchObject({ action: 'next' });
  expect(await claim(run, '600', 'trùng tên')).toMatchObject({ action: 'next' });

  // Chiều ngược lại: đã gửi qua Inbox thì API cũng nhận ra.
  const inbox = customer('', { threadId: '9', name: 'KH 3' });
  const api = customer('3', { name: 'KH 3' });
  expect(sentHashes(api, [inbox, api], { '10:t:9': [hash] })).toContain(hash);
});

test('không chạy hai phiên cùng lúc', async () => {
  const results = await Promise.allSettled([start(), start()]);
  expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
});

test('5.000 khách: kiểm tra trùng không bị chậm theo bình phương', () => {
  const all = Array.from({ length: 5000 }, (_, i) =>
    customer(String(i + 1), { conversationLink: `/1/inbox/${i + 9000}/` }),
  );
  const began = performance.now();
  const sentTo = createSentIndex(all, { '10:1': ['h'] });
  expect(all.filter((c) => sentTo(c).includes('h'))).toHaveLength(1);
  expect(performance.now() - began).toBeLessThan(500);
});
