// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { saveTemplate } from '../src/background/records';
import type { request } from '../src/components/request';
import { runInbox } from '../src/content/inbox/runner';
import { getHistory } from '../src/storage/customers';
import { getGuard, getLedger, getSendState } from '../src/storage/sendState';
import { writeStorage } from '../src/storage/write';
import { call, draft, people, saveCustomers, type Run } from './campaign';
import { fakeChrome } from './fakeChrome';
import { customer } from './fixtures';

const CONTENT = 'Chào {{customerName}}, shop đang có ưu đãi mới cho bạn';
const DATA = 'data:image/jpeg;base64,AAAA';
const PATH = '/latest/inbox/all/';

interface Sent {
  threadId: string;
  text: string;
  images: number;
}
let fake: ReturnType<typeof fakeChrome>;
let sent: Sent[];
let running: Promise<void>;
/** Đồng hồ giả trôi nhanh gấp chừng này. */
let speed = 1;
/** Các điểm trang giả cư xử khác thường. */
let page: {
  name: (threadId: string) => string;
  url: (url: string) => string;
  noComposer: boolean;
  draft: string;
  old: string;
  /** Số ảnh trang nhận được khi đính n ảnh. */
  accept: (count: number) => number;
  onSend: () => void;
  silent: boolean;
  body: string;
};

const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;

/** Trang giả theo cấu trúc Inbox thật: tên trên đầu, vùng tin nhắn, khung soạn. */
function render() {
  const id = new URLSearchParams(location.search).get('selected_item_id') ?? '';
  document.body.innerHTML = `
    <div data-pagelet="BizInboxDetailViewHeaderSectionWrapper"><span>${page.name(id)}</span></div>
    <div role="region" aria-label="Vùng chứa danh sách tin nhắn">
      <div data-message-id="old">${page.old}</div>
    </div>
    <div id="area">
      ${page.noComposer ? '' : `<div contenteditable="true" role="textbox" data-lexical-editor="true">${page.draft}</div>`}
      <div role="button" aria-label="Đính kèm file"><img alt="" src="https://x/icon.png"></div>
      <div id="files"></div>
      <div role="button" aria-label="Gửi"></div>
    </div>${page.body}`;
  const input = $('[role="textbox"]');
  const files = $('#files');
  input?.addEventListener('paste', (event) => {
    const data = (event as ClipboardEvent).clipboardData as unknown as FakeTransfer;
    if (data.text) input.textContent = data.text;
    for (let i = 0; i < page.accept(data.files.length); i++) {
      files.insertAdjacentHTML(
        'beforeend',
        '<div><img src="blob:x"><div role="button" aria-label="Gỡ ảnh"></div></div>',
      );
    }
  });
  files.addEventListener('click', (event) => (event.target as Element).parentElement!.remove());
  $('[aria-label="Gửi"]').addEventListener('click', () => {
    const images = files.children.length;
    const text = input.textContent;
    sent.push({ threadId: id, text, images });
    page.onSend();
    input.textContent = '';
    files.innerHTML = '';
    if (page.silent) return;
    const photo = '<a aria-label="Hình ảnh đính kèm: 1"></a>';
    $('[role="region"]').insertAdjacentHTML(
      'beforeend',
      `<div data-message-id="n${sent.length}a">${photo.repeat(images)}</div>
       <div data-message-id="n${sent.length}b">${text}</div>`,
    );
  });
}

class FakeTransfer {
  files: File[] = [];
  text = '';
  items = { add: (file: File) => this.files.push(file) };
  setData = (_: string, text: string) => (this.text = text);
}
class FakePaste extends Event {
  clipboardData: unknown;
  constructor(type: string, init: { clipboardData: unknown }) {
    super(type, { bubbles: true });
    this.clipboardData = init.clipboardData;
  }
}

const ask = call as unknown as typeof request;

/** Trình duyệt mở trang mới: nạp lại nội dung rồi content script hỏi việc. */
async function load(url: string) {
  const { pathname, search } = new URL(page.url(url));
  history.replaceState(null, '', pathname + search);
  render();
  const run = await call<Run | null>('inbox.loaded', location.href);
  if (run) running = runInbox(run, ask);
}

/** Chờ tới khi không còn trang nào đang chạy. */
async function settle() {
  for (let last; last !== running;) {
    last = running;
    await last;
    await new Promise((done) => setImmediate(done));
    await new Promise((done) => setImmediate(done));
  }
}

const go = async (run: Run) => {
  running = runInbox(run, ask);
  await settle();
  return getSendState();
};
const start = async (patch: object = {}) =>
  go(await call<Run>('campaign.start', await draft(null, patch)));
const resume = async () => go(await call<Run>('inbox.resume'));

async function withImages(count: number, content: string) {
  const list = Array.from({ length: count }, (_, i) => ({
    id: `i${i}`,
    name: `${i}.jpg`,
    width: 1,
    height: 1,
    size: 3,
  }));
  const template = {
    name: 'Ảnh',
    description: '',
    content,
    links: [],
    linkPosition: 'END' as const,
    images: list,
    enabled: true,
  };
  const images = Object.fromEntries(list.map((image) => [image.id, DATA]));
  const saved = await saveTemplate({ template, images });
  return { templateId: saved.templates.at(-1)!.id };
}

beforeEach(async () => {
  // Thời gian trôi theo các lần chờ của code, không theo đồng hồ thật.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 5, 10) });
  vi.stubGlobal('setTimeout', (fn: () => void, ms = 0) => {
    vi.setSystemTime(Date.now() + ms * speed);
    return setImmediate(fn);
  });
  vi.stubGlobal('DataTransfer', FakeTransfer);
  vi.stubGlobal('ClipboardEvent', FakePaste);
  vi.stubGlobal('DragEvent', class extends Event {});
  document.execCommand = (command: string) => {
    if (command === 'delete') $('[role="textbox"]').textContent = '';
    return true;
  };
  fake = fakeChrome();
  fake.tabs.update.mockImplementation(async (id, { url }) => {
    setImmediate(() => void load(url));
    return { id, url };
  });
  speed = 1;
  sent = [];
  running = Promise.resolve();
  page = {
    name: (id) => `KH ${Number(id) - 100}`,
    url: (url) => url,
    noComposer: false,
    draft: '',
    old: 'Giá bao nhiêu shop',
    accept: (count) => count,
    onSend: () => undefined,
    silent: false,
    body: '',
  };
  history.replaceState(null, '', `${PATH}?asset_id=10`);
  render();
  await configure();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const configure = (send: object = {}) =>
  writeStorage({
    settings: {
      send: { sendFrom: '00:00', sendTo: '00:00', ...send },
      templates: [{ id: 't', name: 'KM', content: CONTENT, enabled: true }],
    },
  });
const textFor = (i: number) => `Chào KH ${i}, shop đang có ưu đãi mới cho bạn`;

test('gửi chữ cho từng khách, mỗi người một lần, đúng tốc độ', async () => {
  await saveCustomers(people(3));
  const began = Date.now();
  expect(await start()).toMatchObject({ status: 'DONE', counts: { sent: 3, failed: 0 } });
  expect(sent).toEqual(
    [1, 2, 3].map((i) => ({ threadId: String(100 + i), text: textFor(i), images: 0 })),
  );
  // 500 khách/giờ: hai khoảng nghỉ 7,2 giây.
  expect(Date.now() - began).toBeGreaterThanOrEqual(14_400);
  expect(Date.now() - began).toBeLessThan(18_000);
});

test.each([
  [1, 'Chào {{customerName}}'],
  [3, 'Chào {{customerName}}'],
  [2, ''],
])('gửi %i ảnh, chữ "%s"', async (count, content) => {
  await saveCustomers(people(2));
  const state = await start(await withImages(count, content));
  expect(state).toMatchObject({ status: 'DONE', counts: { sent: 2 } });
  expect(sent.map((s) => s.images)).toEqual([count, count]);
  expect(sent[1]!.text).toBe(content ? 'Chào KH 2' : '');
});

test('thiếu ảnh thì không gửi gì, dọn ô soạn, ghi lỗi gửi lại được', async () => {
  await saveCustomers(people(1));
  page.accept = (count) => count - 1;
  const state = await start(await withImages(2, 'Chào'));
  expect(state).toMatchObject({ counts: { failed: 1 }, failed: ['10:1'] });
  expect(sent).toEqual([]);
  expect($('#files').children).toHaveLength(0);
  expect(await getLedger()).toEqual({});
});

test('mở nhầm khách: không gửi, dò trong danh sách', async () => {
  await saveCustomers(people(1));
  page.name = () => 'Người khác';
  const state = await start();
  expect(sent).toEqual([]);
  expect(state).toMatchObject({ phase: 'LIST', status: 'PAUSED', message: /danh sách/ });
});

test('hai khách trùng tên: gửi đúng từng ID', async () => {
  await saveCustomers(
    ['101', '102'].map((threadId, i) => customer(String(i + 1), { threadId, name: 'Trùng' })),
  );
  page.name = () => 'Trùng';
  expect((await start()).counts.sent).toBe(2);
  expect(sent.map((s) => s.threadId)).toEqual(['101', '102']);
});

test('URL bị đổi sang Page khác thì không gửi', async () => {
  await saveCustomers(people(1));
  page.url = (url) => url.replaceAll('=10&', '=11&');
  await start();
  expect(sent).toEqual([]);
});

test('không có ô nhập là bị chặn; ô soạn đang có chữ thì dừng, không ghi đè', async () => {
  await saveCustomers(people(1));
  page.noComposer = true;
  expect(await start()).toMatchObject({ status: 'DONE', counts: { restricted: 1 } });

  page.noComposer = false;
  page.draft = 'nhân viên đang gõ';
  render();
  expect(await start()).toMatchObject({ status: 'PAUSED', message: /Ô soạn đang có/ });
  expect($('[role="textbox"]').textContent).toBe('nhân viên đang gõ');
  page.draft = '';
  render();
  expect(await resume()).toMatchObject({ status: 'DONE', counts: { sent: 1 } });
});

test('mất mạng: dừng, không tính lỗi, có mạng lại thì gửi tiếp', async () => {
  await saveCustomers(people(1));
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const state = await start();
  expect(state).toMatchObject({ status: 'PAUSED', message: /Mất mạng/, counts: { failed: 0 } });
  online.mockReturnValue(true);
  expect((await resume()).counts.sent).toBe(1);
  expect(sent).toHaveLength(1);
});

test('Meta cảnh báo trước khi gửi: dừng, cooldown, không ghi sổ', async () => {
  await saveCustomers(people(2));
  page.body = '<div role="alert">Bạn tạm thời bị chặn gửi tin</div>';
  expect(await start()).toMatchObject({ status: 'PAUSED', message: /Meta cảnh báo/ });
  expect(sent).toEqual([]);
  expect((await getGuard()).cooldownUntil).toBeGreaterThan(Date.now());
  expect((await getLedger())['10:1'] ?? []).toEqual([]);
});

test('bấm gửi mà không thấy tin hiện ra: không rõ, không gửi lại', async () => {
  await saveCustomers(people(1));
  page.silent = true;
  expect(await start()).toMatchObject({ status: 'DONE', counts: { unknown: 1 }, failed: [] });
  expect((await getHistory('10:1')).at(-1)?.status).toBe('UNKNOWN');
  expect((await getLedger())['10:1']).toHaveLength(1);
});

test('Tạm dừng ngay lúc bấm gửi vẫn ghi đúng kết quả, không mở khách kế', async () => {
  await saveCustomers(people(2));
  page.onSend = () => void call('send.pause');
  expect(await start()).toMatchObject({ status: 'PAUSED', counts: { sent: 1 } });
  page.onSend = () => undefined;
  expect(await resume()).toMatchObject({ status: 'DONE', counts: { sent: 2 } });
  expect(sent.map((s) => s.threadId)).toEqual(['101', '102']);
});

test('hội thoại đã có sẵn tin này thì bỏ qua', async () => {
  await saveCustomers(people(1));
  page.old = textFor(1);
  expect((await start()).counts).toMatchObject({ sent: 0, skipped: 1 });
  expect(sent).toEqual([]);
});

test('tắt tự bấm: điền sẵn, chờ người dùng; không bấm thì dọn và bỏ qua', async () => {
  speed = 20;
  await configure({ autoSubmit: false });
  await saveCustomers(people(1));
  expect((await start()).counts).toMatchObject({ sent: 0, skipped: 1 });
  expect(sent).toEqual([]);
  expect($('[role="textbox"]').textContent).toBe('');
  expect((await getLedger())['10:1']).toEqual([]);
});

test('nội dung sửa tạm được gửi thay nội dung template, và tính là tin khác', async () => {
  await saveCustomers(people(1));
  await start();
  await expect(start({ content: CONTENT })).rejects.toThrow('Không có khách nào');
  await expect(start({ content: 'Chào {{sai}}' })).rejects.toThrow('{{sai}}');
  await start({ content: 'Tin riêng cho {{customerName}}, chỉ trong đợt này' });
  expect(sent.map((s) => s.text)).toEqual([textFor(1), 'Tin riêng cho KH 1, chỉ trong đợt này']);
});
