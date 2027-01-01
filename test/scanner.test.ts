import { beforeEach, expect, test, vi } from 'vitest';
import * as scanner from '../src/background/scanner';
import { getCustomers } from '../src/storage/customers';
import { getScanState } from '../src/storage/scanState';
import { writeStorage } from '../src/storage/write';
import { fakeChrome } from './fakeChrome';

let chromeStub: ReturnType<typeof fakeChrome>;
let pages: string[][];
let failure: { id: string; status: number; code: number } | null;
let onDetail: (id: string) => Promise<unknown>;
let details: string[];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const conversation = (id: string, pageId: string) => ({
  id,
  updated_time: '2026-12-01T00:00:00+0000',
  participants: { data: [{ id: pageId }, { id: `u${id}`, name: `KH ${id}` }] },
});

beforeEach(async () => {
  // Bỏ khoảng nghỉ giữa các request.
  vi.stubGlobal('setTimeout', (fn: () => void) => queueMicrotask(fn));
  chromeStub = fakeChrome();
  pages = [['1', '2']];
  failure = null;
  details = [];
  onDetail = async () => {};
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/conversations')) {
      const pageId = url.pathname.split('/').at(-2)!;
      const index = Number(url.searchParams.get('after') ?? 0);
      const next =
        index + 1 < pages.length
          ? `${url.origin}${url.pathname}?after=${index + 1}&access_token=LEAK`
          : undefined;
      return json({ data: pages[index]!.map((id) => conversation(id, pageId)), paging: { next } });
    }
    const id = url.pathname.split('/').pop()!;
    await onDetail(id);
    if (failure?.id === id) return json({ error: { code: failure.code } }, failure.status);
    details.push(id);
    return json({
      messages: {
        data: [
          { from: { id: '10' }, message: '0988888888', created_time: '2026-12-02T00:00:00+0000' },
          { from: { id: `u${id}` }, message: '0901234567', created_time: '2026-12-01T00:00:00Z' },
        ],
      },
    });
  });
  await chrome.storage.session.set({ auth: { userToken: 'U', pageToken: 'P' } });
  await writeStorage({ settings: { facebook: { pageId: '10' } } });
});

async function scan() {
  await scanner.start();
  await scanner.kick();
  return getScanState();
}

test('quét nhiều trang; quét lại chỉ thêm khách mới', async () => {
  pages = [['1', '2'], ['3']];
  expect((await scan()).stats).toMatchObject({ total: 3, added: 3 });

  pages = [
    ['4', '1'],
    ['2', '3'],
  ];
  details = [];
  const second = await scan();
  expect(second).toMatchObject({ status: 'DONE', stats: { added: 1, unchanged: 3 } });
  expect(details).toEqual(['4']);
  expect(await getCustomers()).toHaveLength(4);
  expect((await getCustomers())[0]).toMatchObject({ psid: 'u1', phone: '0901234567' });
});

test('URL phân trang lưu xuống không chứa token', async () => {
  pages = [['1'], ['2']];
  onDetail = async (id) => id === '1' && (await scanner.pause());
  await scan();
  const state = await getScanState();
  expect(state.next).toContain('after=1');
  expect(JSON.stringify([...chromeStub.local.data])).not.toContain('LEAK');
});

test('tạm dừng rồi tiếp tục không đếm trùng', async () => {
  pages = [['1', '2', '3']];
  onDetail = async (id) => id === '2' && (await scanner.pause());
  expect(await scan()).toMatchObject({ status: 'PAUSED', done: ['1', '2'] });

  onDetail = async () => {};
  await scanner.resume();
  await scanner.kick();
  expect(await getScanState()).toMatchObject({
    status: 'DONE',
    stats: { total: 3, added: 3, unchanged: 0 },
  });
});

test('huỷ giữa chừng giữ khách đã quét', async () => {
  onDetail = async (id) => id === '1' && (await scanner.cancel());
  expect((await scan()).status).toBe('CANCELLED');
  expect(await getCustomers()).toHaveLength(1);
});

test('token hỏng: tạm dừng, xoá phiên, không bỏ qua khách', async () => {
  failure = { id: '2', status: 400, code: 190 };
  const state = await scan();
  expect(state).toMatchObject({ status: 'PAUSED', stats: { total: 1, failed: 0 } });
  expect(state.message).toContain('đăng nhập lại');
  expect(chromeStub.session.data.size).toBe(0);
});

test('lỗi riêng một hội thoại được tính là lỗi và thử lại lần sau', async () => {
  failure = { id: '1', status: 400, code: 100 };
  expect(await scan()).toMatchObject({ status: 'DONE', stats: { failed: 1, added: 1 } });
  failure = null;
  expect((await scan()).stats).toMatchObject({ added: 1, unchanged: 1 });
});

test('không có hội thoại nào', async () => {
  pages = [[]];
  expect(await scan()).toMatchObject({ status: 'DONE', stats: { total: 0 } });
});

test('worker khởi động lại chạy tiếp từ checkpoint đã lưu', async () => {
  pages = [['1'], ['2', '3']];
  await writeStorage({
    scanState: {
      status: 'RUNNING',
      runId: 'r',
      pageId: '10',
      next: 'https://graph.facebook.com/v24.0/10/conversations?after=1',
      done: ['2'],
      stats: { total: 2, added: 2, updated: 0, unchanged: 0, failed: 0 },
      message: '',
    },
  });
  await scanner.kick();
  expect(details).toEqual(['3']);
  expect(await getScanState()).toMatchObject({ status: 'DONE', stats: { total: 3, added: 3 } });
});

test('quét bổ sung dừng ở trang không đổi; quét toàn bộ thì đi hết', async () => {
  pages = [['1'], ['2'], ['3']];
  await scan();
  pages = [['4'], ['1'], ['2'], ['3']];
  expect(await scan()).toMatchObject({ status: 'DONE', stats: { total: 2, added: 1 } });
  await scanner.start(true);
  await scanner.kick();
  expect((await getScanState()).stats).toMatchObject({ total: 4, unchanged: 4 });
});

test('lần quét bị huỷ không lập mốc; khách API không trả về nữa vẫn được giữ', async () => {
  pages = [['1'], ['2'], ['3']];
  onDetail = async (id) => id === '2' && (await scanner.cancel());
  await scan();
  onDetail = async () => {};
  expect((await scan()).stats).toMatchObject({ total: 3 });

  pages = [['3']];
  await scan();
  expect(await getCustomers()).toHaveLength(3);
});

test('khách không có tên vẫn được lưu; giới hạn truy vấn thì tạm dừng', async () => {
  const noName = { id: '1', updated_time: '2026-12-01T00:00:00+0000' };
  const plain = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: string) =>
    new URL(input).pathname.endsWith('/conversations')
      ? json({ data: [{ ...noName, participants: { data: [{ id: 'u1' }] } }] })
      : plain(input),
  );
  await scan();
  expect(await getCustomers()).toMatchObject([{ psid: 'u1', name: '' }]);

  vi.stubGlobal('fetch', async () => json({ error: { code: 32, message: 'limit' } }, 400));
  expect(await scan()).toMatchObject({ status: 'PAUSED', stats: { failed: 0 } });
});

test('tự quét khi mở trình duyệt: mặc định tắt, đăng nhập ngầm một lần, hỏng thì báo', async () => {
  const login = chromeStub.launchWebAuthFlow;
  await chrome.storage.session.remove('auth');
  await scanner.autoSync();
  expect(login).not.toHaveBeenCalled();

  const settings = { facebook: { appId: '5', pageId: '10' }, customers: { autoSync: true } };
  await writeStorage({ settings });
  login.mockRejectedValue(new Error('User interaction required'));
  await scanner.autoSync();
  expect(login).toHaveBeenCalledOnce();
  expect(login).toHaveBeenCalledWith(expect.objectContaining({ interactive: false }));
  expect(await getScanState()).toMatchObject({ status: 'IDLE', message: /đăng nhập/ });

  await chrome.storage.session.set({ auth: { userToken: 'U', pageToken: 'P' } });
  await scanner.autoSync();
  await scanner.kick();
  expect(await getScanState()).toMatchObject({ status: 'DONE', message: '' });
  expect(login).toHaveBeenCalledOnce();
});

test('nhiều Page: mỗi Page có mốc đồng bộ và khách riêng', async () => {
  await scan();
  await writeStorage({ settings: { facebook: { pageId: '20' } } });
  await scan();
  expect(await chrome.storage.local.get('scanSynced')).toEqual({
    scanSynced: { 10: expect.any(Number), 20: expect.any(Number) },
  });
  const byPage = (id: string) => (c: { pageId: string }) => c.pageId === id;
  const saved = await getCustomers();
  expect(saved.filter(byPage('10'))).toHaveLength(2);
  expect(saved.filter(byPage('20'))).toHaveLength(2);
});
