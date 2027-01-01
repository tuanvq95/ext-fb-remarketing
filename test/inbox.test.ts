import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { closeOldSession, pauseAfterRestart } from '../src/background/inbox';
import { watch } from '../src/background/queue';
import { pageIdFrom, threadIdFrom } from '../src/content/inbox/selectors';
import { createSentIndex, sentHashes } from '../src/services/duplicates';
import { contentHash } from '../src/services/templateService';
import { getCustomers, getHistory } from '../src/storage/customers';
import { getCampaigns } from '../src/storage/campaigns';
import { getGuard, getLedger, getSendState, SEND_KEY } from '../src/storage/sendState';
import { writeStorage } from '../src/storage/write';
import {
  call,
  draft,
  lastUrl,
  LIST_URL,
  people,
  saveCustomers,
  startCampaign,
  step,
  type Run,
} from './campaign';
import { customer } from './fixtures';
import { fakeChrome } from './fakeChrome';

const CONTENT = 'Chào {{customerName}}';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: START });
  fake = fakeChrome();
  await configure();
});
afterEach(() => vi.useRealTimers());

const configure = (send: object = {}) =>
  writeStorage({
    settings: {
      version: 2,
      send: { sendFrom: '00:00', sendTo: '00:00', ...send },
      templates: [{ id: 't', name: 'KM', content: CONTENT, enabled: true }],
    },
  });

const START = new Date(2027, 0, 5, 10).getTime();
const SEND = 'Chào KH 1';
let fake: ReturnType<typeof fakeChrome>;

const claim = (run: Run, threadId: string, name = `KH ${threadId}`, more: object = {}) =>
  call<{ action: string }>('inbox.claim', { ...run, threadId, name, ...more });
const report = (run: Run, patch: object = {}) =>
  call('inbox.report', { ...run, outcome: 'SENT', ...patch });
const commit = (run: Run) => call<{ action: string }>('inbox.commit', run);
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

/** Gửi trọn một khách rồi qua mốc nghỉ. */
async function sendOne(run: Run, patch: object = {}) {
  const opened = await step(run, fake);
  expect(opened.next.action).toBe('deliver');
  expect(await commit(opened.run)).toEqual({ action: 'send' });
  later(3000);
  await report(opened.run, patch);
  const { nextAt } = await getSendState();
  if (nextAt > Date.now()) vi.setSystemTime(nextAt);
  return opened.run;
}

test('đọc ID hội thoại và Page từ URL', () => {
  expect(threadIdFrom('https://business.facebook.com/x?asset_id=1&selected_item_id=55')).toBe('55');
  expect(threadIdFrom('https://www.facebook.com/messages/t/66/')).toBe('66');
  expect(threadIdFrom('https://www.facebook.com/')).toBe('');
  expect(pageIdFrom('https://business.facebook.com/x?asset_id=9', '1')).toBe('9');
  expect(pageIdFrom('https://www.facebook.com/x', '1')).toBe('1');
});

test('chỉ quét: lưu khách, không ghi sổ', async () => {
  const run = await call<Run>('inbox.scan', { pageId: '10', fullScan: false });
  expect(await claim(run, '1')).toEqual({ action: 'next', known: false });
  expect(await claim(run, '1')).toEqual({ action: 'next', known: true });
  expect(await getCustomers()).toHaveLength(1);
  expect(await getLedger()).toEqual({});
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

test('mở bằng URL, ghi sổ trước khi gửi, chiến dịch mới không gửi lại', async () => {
  await saveCustomers(people(1));
  const first = await startCampaign();
  const { run, next } = await step(first, fake);
  expect(lastUrl(fake)).toContain('asset_id=10&mailbox_id=10&selected_item_id=101');
  expect(next).toMatchObject({ action: 'deliver', target: { threadId: '101', text: SEND } });
  expect(run.runner).not.toBe(first.runner);
  expect(await getLedger()).toEqual({});
  expect(await commit(run)).toEqual({ action: 'send' });
  expect((await getLedger())['10:1']).toHaveLength(1);
  expect(await commit(run)).toEqual({ action: 'stop' });
  await report(run);
  expect((await step(run, fake)).next.action).toBe('stop');
  expect(await getSendState()).toMatchObject({ status: 'DONE', counts: { sent: 1 } });
  expect((await getCampaigns())[0]).toMatchObject({ status: 'DONE', counts: { sent: 1 } });
  expect((await getCustomers())[0]!.urlStatus).toBe('valid');
  await expect(startCampaign()).rejects.toThrow('Không có khách nào');
});

test('khách đang mở sẵn thì không tải lại trang', async () => {
  await saveCustomers(people(1));
  const run = await startCampaign();
  const href = `${LIST_URL}&selected_item_id=101`;
  expect((await step(run, fake, href)).next.action).toBe('deliver');
  expect(fake.tabs.update).not.toHaveBeenCalled();
});

test('chỉ tab của chiến dịch nhận việc; tải hai lần chỉ một trang được gửi', async () => {
  await saveCustomers(people(1));
  await call('inbox.next', { ...(await startCampaign()), href: LIST_URL });
  const href = lastUrl(fake);
  expect(await call('inbox.loaded', href, 99)).toBeNull();
  const one = await call<Run>('inbox.loaded', href);
  const two = await call<Run>('inbox.loaded', href);
  expect(await commit(one)).toEqual({ action: 'stop' });
  expect(await commit(two)).toEqual({ action: 'send' });
});

test('tải lại trang lúc đang gửi: không rõ kết quả, không gửi lại', async () => {
  await saveCustomers(people(2));
  const { run } = await step(await startCampaign(), fake);
  await commit(run);
  expect(await call('inbox.loaded', lastUrl(fake))).toBeNull();
  expect((await getSendState()).status).toBe('PAUSED');
  const resumed = await call<Run>('inbox.resume');
  expect(await getSendState()).toMatchObject({ current: null, counts: { unknown: 1 } });
  expect((await getHistory('10:1')).at(-1)?.status).toBe('UNKNOWN');
  expect((await step(resumed, fake)).next).toMatchObject({ target: { threadId: '102' } });
});

test('Chrome tắt lúc đang mở khách: Tiếp tục thì làm lại đúng khách đó', async () => {
  await saveCustomers(people(2));
  await step(await startCampaign(), fake);
  await pauseAfterRestart();
  expect((await getSendState()).status).toBe('PAUSED');
  const { next } = await step(await call<Run>('inbox.resume'), fake);
  expect(next).toMatchObject({ target: { threadId: '101' } });
  expect((await getSendState()).queue).toEqual(['10:2']);
});

test('người dùng chuyển trang, đóng tab, mất đăng nhập thì tạm dừng', async () => {
  await saveCustomers(people(1));
  await step(await startCampaign(), fake);
  await call('inbox.loaded', `${LIST_URL}&selected_item_id=999`);
  expect((await getSendState()).status).toBe('PAUSED');

  await call('inbox.next', { ...(await call<Run>('inbox.resume')), href: LIST_URL });
  await call('inbox.loaded', 'https://business.facebook.com/business/loginpage/');
  expect(await getSendState()).toMatchObject({ status: 'PAUSED', message: /đăng nhập/ });

  fake.tabs.update.mockRejectedValueOnce(new Error('No tab'));
  await call('inbox.next', { ...(await call<Run>('inbox.resume')), href: LIST_URL });
  expect(await getSendState()).toMatchObject({ status: 'PAUSED', message: /Tab/ });
});

test('URL mở sai khách: đánh dấu, chuyển sang dò danh sách đúng một lần', async () => {
  await saveCustomers([...people(2), customer('3')]);
  const { run } = await step(await startCampaign(), fake);
  await call('inbox.unopened', { ...run, status: 'mismatch' });
  expect((await getCustomers())[0]!.urlStatus).toBe('mismatch');
  const list = await step(await sendOne(run), fake);
  expect(list.next).toEqual({ action: 'list' });
  expect(lastUrl(fake)).not.toContain('selected_item_id');
  expect(await getSendState()).toMatchObject({ phase: 'LIST', targets: ['10:1', '10:3'] });

  expect(await claim(list.run, '777', 'Người lạ')).toMatchObject({ action: 'next' });
  expect(await getCustomers()).toHaveLength(3);
  expect(await claim(list.run, '101', 'KH 1')).toMatchObject({ action: 'deliver' });
  expect(await commit(list.run)).toEqual({ action: 'send' });
  await report(list.run);
  await call('inbox.finish', list.run);
  expect(await getSendState()).toMatchObject({
    status: 'DONE',
    message: /Không tìm thấy 1/,
    counts: { sent: 2, skipped: 1 },
  });
  expect((await getHistory('10:3')).at(-1)?.status).toBe('SKIPPED');
});

test('5 khách liên tiếp không mở được bằng URL thì chuyển hẳn sang danh sách', async () => {
  await saveCustomers(people(8));
  let run = await startCampaign();
  for (let i = 0; i < 5; i++) {
    const opened = await step(run, fake);
    expect(opened.next.action).toBe('deliver');
    run = opened.run;
    await call('inbox.unopened', { ...run, status: 'invalid' });
  }
  expect((await step(run, fake)).next).toEqual({ action: 'list' });
  expect((await getSendState()).targets).toHaveLength(8);
});

test('đúng dailyLimit thì tạm dừng; xong đúng số đó thì vẫn là hoàn tất', async () => {
  await configure({ dailyLimit: 2 });
  await saveCustomers(people(3));
  let run = await startCampaign();
  for (let i = 0; i < 2; i++) run = await sendOne(run);
  expect((await step(run, fake)).next.action).toBe('stop');
  expect(await getSendState()).toMatchObject({ status: 'PAUSED', message: /Đã đủ 2/ });
  later(86_400_000);
  run = await sendOne(await call<Run>('inbox.resume'));
  await step(run, fake);
  expect(await getSendState()).toMatchObject({ status: 'DONE', counts: { sent: 3 } });
});

test('đúng batchLimit thì nghỉ giữa phiên; đổi tốc độ áp dụng từ khách kế', async () => {
  await configure({ batchLimit: 2, sessionBreakMin: 15, maxPerHour: 1000, delaySec: 0 });
  await saveCustomers(people(4));
  let run = await sendOne(await startCampaign());
  const second = await step(run, fake);
  await commit(second.run);
  await report(second.run);
  const state = await getSendState();
  expect(state).toMatchObject({ inBatch: 0, message: 'Đang nghỉ giữa phiên' });
  expect(state.nextAt - Date.now()).toBe(15 * 60_000);
  expect((await step(second.run, fake)).next).toEqual({ action: 'wait' });

  later(15 * 60_000);
  await call('settings.save', { send: { maxPerHour: 10 } });
  const third = await step(second.run, fake);
  await commit(third.run);
  await report(third.run);
  expect((await getSendState()).nextAt - Date.now()).toBe(360_000);
  run = third.run;
  expect((await step(run, fake)).next).toEqual({ action: 'wait' });
});

test('khung giờ: phút cuối vẫn gửi, đúng giờ đóng thì chờ tới giờ mở', async () => {
  await configure({ sendFrom: '08:00', sendTo: '21:00' });
  await saveCustomers(people(2));
  vi.setSystemTime(new Date(2027, 0, 5, 20, 59, 50));
  const { run } = await step(await startCampaign(), fake);
  later(20_000);
  expect(await commit(run)).toEqual({ action: 'send' });
  await report(run);
  expect((await step(run, fake)).next).toEqual({ action: 'wait' });
  const open = new Date(2027, 0, 6, 8).getTime();
  expect((await getSendState()).nextAt).toBe(open);
  vi.setSystemTime(open);
  expect((await step(run, fake)).next.action).toBe('deliver');
});

test('4 khách không nhập được tin thì đi tiếp, 5 khách thì tạm dừng', async () => {
  await saveCustomers(people(6));
  let run = await startCampaign();
  for (let i = 1; i <= 5; i++) {
    run = (await step(run, fake)).run;
    await report(run, { outcome: 'RESTRICTED', notSent: true });
    expect((await getSendState()).status).toBe(i < 5 ? 'RUNNING' : 'PAUSED');
    vi.setSystemTime((await getSendState()).nextAt);
  }
  expect(await getLedger()).toEqual({});
});

test('lỗi chắc chắn chưa gửi: gỡ khỏi sổ, vào danh sách gửi lại; không rõ thì không', async () => {
  await saveCustomers(people(2));
  let run = await sendOne(await startCampaign(), { outcome: 'FAILED', notSent: true });
  run = await sendOne(run, { outcome: 'UNKNOWN' });
  await step(run, fake);
  expect((await getLedger())['10:1']).toEqual([]);
  expect((await getLedger())['10:2']).toHaveLength(1);
  expect((await getCampaigns())[0]).toMatchObject({
    failedKeys: ['10:1'],
    counts: { failed: 1, unknown: 1 },
  });
});

test('cảnh báo của Meta: dừng và cooldown', async () => {
  await saveCustomers(people(2));
  const { run } = await step(await startCampaign(), fake);
  await commit(run);
  await report(run, { outcome: 'UNKNOWN', warning: true });
  expect((await getSendState()).status).toBe('PAUSED');
  expect((await getGuard()).cooldownUntil).toBeGreaterThan(Date.now());
  await expect(call('inbox.resume')).rejects.toThrow('cảnh báo');
});

test('Không liên hệ, Bỏ qua, và đổi ý ngay trước khi gửi', async () => {
  const list = people(4);
  list[0]!.doNotContact = true;
  await saveCustomers(list);
  const first = await startCampaign();
  expect((await getSendState()).queue).toEqual(['10:2', '10:3', '10:4']);
  await call('send.skip');
  const { run, next } = await step(first, fake);
  expect(next).toMatchObject({ target: { threadId: '103' } });
  await saveCustomers(list.map((c) => ({ ...c, doNotContact: true })));
  expect(await commit(run)).toMatchObject({ action: 'drop' });
  expect(await getLedger()).toEqual({});
});

test('đã nhận qua khách trùng (liên kết hoặc tên) thì bị loại từ đầu', async () => {
  const hash = await contentHash(CONTENT);
  const linked = customer('1', { name: 'Tên khác', conversationLink: '/inbox/t/500/' });
  const list = [linked, customer('', { threadId: '500', name: 'KH A' }), ...people(3).slice(1)];
  await saveCustomers(list);
  await writeStorage({ sentLedger: { '10:1': [hash] } });
  await startCampaign();
  expect((await getSendState()).queue).toEqual(['10:2', '10:3']);

  // Chiều ngược lại: đã gửi qua Inbox thì khách API cũng nhận ra.
  const inbox = customer('', { threadId: '9', name: 'KH 3' });
  const api = customer('3', { name: 'KH 3' });
  expect(sentHashes(api, [inbox, api], { '10:t:9': [hash] })).toContain(hash);
});

test('bấm đúp không mở hai chiến dịch; không có khách thì không chạy', async () => {
  await expect(startCampaign()).rejects.toThrow('Không có khách nào');
  await saveCustomers(people(1));
  const id = await draft();
  const twice = [call('campaign.start', id), call('campaign.start', id)];
  const results = await Promise.allSettled(twice);
  expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  await expect(call('campaign.delete', id)).rejects.toThrow('đang chạy');
});

test('bảng xác nhận: quá 24 giờ, bị loại, phải dò danh sách, số ngày', async () => {
  await configure({ dailyLimit: 2, maxPerHour: 500 });
  const list = people(5);
  list[0]!.lastInboundAt = Date.now() - 1000;
  list[1]!.doNotContact = true;
  list[2]!.threadId = '';
  await saveCustomers(list);
  const input = { name: 'x', pageId: '10', templateId: 't', customText: '', recipientKeys: null };
  expect(await call('campaign.plan', input)).toMatchObject({
    total: 4,
    late: 3,
    fallback: 1,
    excluded: [{ reason: 'Không liên hệ', count: 1 }],
    days: 2,
  });
});

test('Reset, xoá lịch sử rồi chạy lại vẫn không gửi lại', async () => {
  await saveCustomers(people(1));
  await sendOne(await startCampaign());
  await call('send.reset');
  await chrome.storage.local.remove(['history:10:1', 'sessions']);
  await expect(startCampaign()).rejects.toThrow('Không có khách nào');
});

test('đồng hồ canh: trang không tải được thì dừng, đứng yên thì tự mở khách kế', async () => {
  await saveCustomers(people(2));
  await call('inbox.next', { ...(await startCampaign()), href: LIST_URL });
  later(50_000);
  await watch();
  expect((await getSendState()).status).toBe('RUNNING');
  later(11_000);
  await watch();
  expect(await getSendState()).toMatchObject({ status: 'PAUSED', message: /không tải được/ });

  await sendOne(await call<Run>('inbox.resume'));
  later(31_000);
  await watch();
  expect(lastUrl(fake)).toContain('selected_item_id=102');
});

test('phiên gửi của bản cũ còn dở: đóng lại, khách đang gửi là UNKNOWN', async () => {
  const old = { ...(await getSendState()), runId: 'r', status: 'RUNNING', current: '10:t:1' };
  await writeStorage({
    // Bản 0.1.0 có sẵn queue rỗng và ghi kênh gửi.
    [SEND_KEY]: { ...old, channel: 'INBOX', queue: [], step: undefined, phase: undefined },
    'history:10:t:1': [{ campaignId: 'r', channel: 'INBOX', status: 'SENDING', at: 5 }],
  });
  await closeOldSession();
  expect(await getSendState()).toMatchObject({ status: 'ENDED', counts: { unknown: 1 } });

  await saveCustomers(people(1));
  const run = await startCampaign();
  await closeOldSession();
  expect(await getSendState()).toMatchObject({ runId: run.runId, status: 'RUNNING' });
});

test('khách chọn theo khoá Inbox vẫn được gửi khi vừa gộp vào khách API', async () => {
  const at = '2026-12-01T00:00:00+0000';
  const alone = customer('', { threadId: '55', name: 'Khách A', urlStatus: 'mismatch' });
  const api = customer('1', { name: 'Khách A', conversationUpdatedAt: at });
  await saveCustomers([alone, api]);
  const { run, next } = await step(await startCampaign(['10:t:55']), fake);
  expect(next).toEqual({ action: 'list' });
  const found = await claim(run, '55', 'Khách A', { lastAt: Date.parse(at) });
  expect(found).toMatchObject({ action: 'deliver' });
  expect(await getSendState()).toMatchObject({ current: '10:1', targets: [] });
  await commit(run);
  await report(run);
  expect((await getHistory('10:1')).at(-1)?.status).toBe('SENT');
});

test('nhiều Page: chỉ gửi cho khách của đúng Page, kể cả khi trùng tên và trùng ID', async () => {
  const other = { pageId: '20', name: 'KH 1' };
  await saveCustomers([...people(2), ...people(2, other)]);
  await expect(startCampaign(['20:1'])).rejects.toThrow('Không có khách nào');
  await call('campaign.delete', (await getCampaigns())[0]!.id);

  const run = await startCampaign();
  expect((await getSendState()).queue).toEqual(['10:1', '10:2']);
  const next = await sendOne(run);
  expect(lastUrl(fake)).toContain('asset_id=10&mailbox_id=10');
  await sendOne(next);
  expect(Object.keys(await getLedger())).toEqual(['10:1', '10:2']);

  // Khách của Page kia chưa nhận gì, dù trùng tên và trùng ID.
  await call('send.reset');
  const id = await draft(null, { pageId: '20' });
  await call('campaign.start', id);
  expect((await getSendState()).queue).toEqual(['20:1', '20:2']);
});
