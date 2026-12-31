import { beforeEach, expect, test, vi } from 'vitest';
import * as sender from '../src/background/sender';
import { handle } from '../src/background/messages';
import { checkRecipient, WINDOW_MS } from '../src/services/eligibility';
import { validateTemplate } from '../src/services/templateService';
import { getHistory, toStored } from '../src/storage/customers';
import { getGuard, getLedger, getSendState, getSessions } from '../src/storage/sendState';
import { writeStorage } from '../src/storage/write';
import type { Customer } from '../src/types';
import { customer } from './fixtures';
import { fakeChrome } from './fakeChrome';

let sent: string[];
let respond: (psid: string) => Promise<Response>;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const metaError = (code: number, error_subcode?: number) =>
  json({ error: { code, error_subcode, message: `lỗi ${code}` } }, 400);
const recent = (psid: string, patch: Partial<Customer> = {}) =>
  customer(psid, { lastInboundAt: Date.now() - 60_000 + Number(psid), ...patch });
const template = { id: 't', name: 'KM', content: 'Chào {{customerName}}', enabled: true };

async function seed(customers: Customer[], send: Record<string, number> = {}) {
  await writeStorage({
    customers: toStored(customers),
    settings: {
      facebook: { pageId: '10' },
      templates: [template],
      send: { delaySec: 5, ...send },
    },
  });
}

beforeEach(async () => {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  // Đồng hồ giả: mỗi lần chờ thì tua thời gian tương ứng.
  vi.stubGlobal('setTimeout', (fn: () => void, ms = 0) => {
    now += ms;
    queueMicrotask(fn);
  });
  fakeChrome();
  sent = [];
  respond = async () => json({ message_id: 'm' });
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const { recipient } = JSON.parse(init.body as string) as { recipient: { id: string } };
    sent.push(recipient.id);
    return respond(recipient.id);
  });
  await chrome.storage.session.set({ auth: { userToken: 'U', pageToken: 'P' } });
  await seed([recent('1'), recent('2'), recent('3')]);
});

async function start(keys: string[] | null = null) {
  await sender.start({ templateId: 't', keys });
  await sender.kick();
  return getSendState();
}
const statusOf = async (psid: string) => (await getHistory(`10:${psid}`)).at(-1)?.status;

test('gửi tuần tự, chạy lại không gửi trùng kể cả sau Reset và xoá lịch sử', async () => {
  expect(await start()).toMatchObject({ status: 'DONE', counts: { sent: 3 } });
  expect(sent).toEqual(['1', '2', '3']);

  await sender.reset();
  await handle('history.clear', undefined);
  await expect(sender.start({ templateId: 't', keys: null })).rejects.toThrow('đủ điều kiện');
  expect(sent).toHaveLength(3);
});

test('xoá khách rồi quét lại vẫn không gửi lại nội dung cũ', async () => {
  await start();
  await handle('customer.delete', '10:1');
  await seed([recent('1'), recent('4')]);
  await start();
  expect(sent).toEqual(['1', '2', '3', '4']);
});

test('Dừng rồi Tiếp tục gửi đúng phần còn lại', async () => {
  respond = async (psid) => {
    if (psid === '1') await sender.pause();
    return json({});
  };
  expect(await start()).toMatchObject({ status: 'PAUSED', queue: ['10:2', '10:3'] });
  await sender.resume();
  await sender.kick();
  expect(sent).toEqual(['1', '2', '3']);
});

test('Kết thúc giữa chừng rồi Bắt đầu lại chỉ gửi người chưa nhận', async () => {
  respond = async (psid) => {
    if (psid === '1') await sender.end();
    return json({});
  };
  expect(await start()).toMatchObject({ status: 'ENDED', counts: { sent: 1 } });
  expect((await getSessions())[0]).toMatchObject({ status: 'ENDED', counts: { sent: 1 } });
  respond = async () => json({});
  await start();
  expect(sent).toEqual(['1', '2', '3']);
});

test('mất mạng: UNKNOWN và không bao giờ tự gửi lại', async () => {
  respond = async (psid) => {
    if (psid === '2') throw new Error('timeout');
    return json({});
  };
  expect(await start()).toMatchObject({ status: 'DONE', counts: { sent: 2, unknown: 1 } });
  expect(await statusOf('2')).toBe('UNKNOWN');
  await expect(sender.start({ templateId: 't', keys: null })).rejects.toThrow();
  expect(sent).toEqual(['1', '2', '3']);
});

test('worker dừng giữa lúc gửi: đánh dấu UNKNOWN, không gửi lại', async () => {
  let release!: () => void;
  respond = () => new Promise((resolve) => (release = () => resolve(json({}))));
  await sender.start({ templateId: 't', keys: ['10:1'] });
  await vi.waitUntil(() => sent.length === 1);
  const stuck = await getSendState();
  release();
  await sender.kick();
  // Dựng lại đúng dữ liệu tại lúc worker bị dừng.
  await writeStorage({ sendState: stuck });
  await sender.kick();
  expect(await getSendState()).toMatchObject({ status: 'DONE', counts: { unknown: 1, sent: 0 } });
  expect(sent).toEqual(['1']);
});

test('bị Meta chặn: dừng cả đợt, cooldown, khách đó chưa bị tính là đã gửi', async () => {
  respond = async () => metaError(368);
  expect(await start()).toMatchObject({ status: 'PAUSED', queue: ['10:1', '10:2', '10:3'] });
  expect(sent).toEqual(['1']);
  expect((await getLedger())['10:1']).toEqual([]);
  await sender.reset();
  await expect(sender.start({ templateId: 't', keys: null })).rejects.toThrow('cảnh báo');
});

test('lỗi của riêng người nhận thì gửi tiếp, ba lỗi liên tiếp thì dừng', async () => {
  respond = async (psid) => (psid === '1' ? metaError(10, 2018278) : json({}));
  expect(await start()).toMatchObject({ status: 'DONE', counts: { restricted: 1, sent: 2 } });

  await seed([recent('5'), recent('6'), recent('7'), recent('8')]);
  await sender.reset();
  respond = async () => metaError(551);
  expect(await start()).toMatchObject({ status: 'PAUSED', counts: { failed: 3 } });
});

test('token hỏng: dừng, trả khách về hàng đợi', async () => {
  respond = async () => metaError(190);
  const state = await start();
  expect(state).toMatchObject({ status: 'PAUSED', queue: ['10:1', '10:2', '10:3'] });
  expect(state.message).toContain('đăng nhập lại');
});

test('dailyLimit và nghỉ giữa phiên', async () => {
  await seed([recent('1'), recent('2'), recent('3')], {
    dailyLimit: 2,
    batchLimit: 1,
    sessionBreakMin: 15,
  });
  const before = Date.now();
  expect(await start()).toMatchObject({ status: 'PAUSED', queue: ['10:3'] });
  expect(Date.now() - before).toBeGreaterThanOrEqual(2 * 15 * 60_000);
  expect((await getGuard()).count).toBe(2);
});

test('Bỏ qua khách kế tiếp và bấm Bắt đầu hai lần', async () => {
  respond = async (psid) => {
    if (psid === '1') await sender.skip();
    return json({});
  };
  const first = sender.start({ templateId: 't', keys: null });
  const second = sender.start({ templateId: 't', keys: null });
  await expect(Promise.all([first, second])).rejects.toThrow('Đang có phiên gửi');
  await sender.kick();
  expect(sent).toEqual(['1', '3']);
});

test('điều kiện gửi ở đúng mốc 24 giờ, Do Not Contact, thiếu biến, quá dài', () => {
  const now = 10 * WINDOW_MS;
  const check = (patch: Partial<Customer>, content = 'x') =>
    checkRecipient(customer('1', { lastInboundAt: now - 1, ...patch }), content, 'h', [], now);
  expect(check({ lastInboundAt: now - WINDOW_MS + 1 }).ok).toBe(true);
  expect(check({ lastInboundAt: now - WINDOW_MS })).toMatchObject({ result: 'RESTRICTED' });
  expect(check({ doNotContact: true })).toMatchObject({ result: 'SKIPPED' });
  expect(check({}, 'sđt {{phone}}')).toMatchObject({ reason: 'Thiếu dữ liệu: phone' });
  expect(check({ name: 'a'.repeat(2000) }, '{{customerName}}!')).toMatchObject({ ok: false });
  expect(validateTemplate('a', '{{sai}}')).toContain('không hỗ trợ');
});
