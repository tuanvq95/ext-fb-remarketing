// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { InboxCheck } from '../src/background/inboxLink';
import { handle } from '../src/background/messages';
import type { request } from '../src/components/request';
import { headerShows } from '../src/content/inbox/dom';
import { runInbox } from '../src/content/inbox/runner';
import { rowId, withDefaults } from '../src/content/inbox/selectors';
import { verifyInbox } from '../src/content/inbox/verify';
import { getCustomers, getHistory, toStored } from '../src/storage/customers';
import { getSendState } from '../src/storage/sendState';
import { writeStorage } from '../src/storage/write';
import { customer } from './fixtures';
import { fakeChrome } from './fakeChrome';

const ROW = 94;
const VIEW = 1000;
const TAB = 7;
const START = 1_790_000_000;

interface Person {
  id: string;
  name: string;
}
const people = (count: number): Person[] =>
  Array.from({ length: count }, (_, i) => ({ id: String(900_000 + i), name: `Khách ${i}` }));

const HEADER = `<div data-pagelet="BizInboxDetailViewHeaderSectionWrapper"></div>`;
let clicks: string[];
let fake: ReturnType<typeof fakeChrome>;

const showHeader = (name: string) => {
  document.querySelector('[data-pagelet="BizInboxDetailViewHeaderSectionWrapper"]')!.innerHTML =
    `<div><span>${name}</span></div><div role="button">Giao cho Nhân viên B</div><a href="#">Hồ sơ</a>`;
};

/** Cấu trúc theo trang Inbox thật (chỉ dựng dòng đang thấy); tên và ID là bịa. */
function inboxPage(list: Person[]) {
  document.body.innerHTML = `
    <div data-pagelet="BizP13NInboxUinifiedThreadListView">
      <div id="scroller" style="overflow-y: auto"><div id="rows"></div></div>
    </div>${HEADER}`;
  const scroller = document.getElementById('scroller')!;
  const rows = document.getElementById('rows')!;
  let top = 0;
  const draw = () => {
    const first = Math.floor(top / ROW);
    rows.innerHTML = list
      .slice(first, first + Math.ceil(VIEW / ROW) + 1)
      .map(
        ({ id, name }, i) => `
        <div role="presentation" data-maiba-contact-id="${id}" data-maiba-contact-type="fb_user">
          <img alt="" src="https://scontent.fbcdn.net/${id}.jpg"><img alt="" src="https://x/i.png">
          <span data-surface="/a/thread_row${first + i}/lib:thread_title">${name}</span>
          <abbr data-utime="${START - first - i}.81">1 giờ</abbr>
          <a href="#">Xong</a><a href="#">Theo dõi</a>
        </div>`,
      )
      .join('');
  };
  Object.defineProperties(scroller, {
    clientHeight: { value: VIEW },
    scrollHeight: { value: Math.max(VIEW, list.length * ROW) },
    scrollTop: {
      get: () => top,
      set: (value: number) => {
        top = Math.max(0, Math.min(value, list.length * ROW - VIEW));
        draw();
      },
    },
  });
  rows.addEventListener('click', (event) => {
    const row = (event.target as Element).closest('[data-maiba-contact-id]')!;
    clicks.push(row.getAttribute('data-maiba-contact-id')!);
  });
  draw();
}

const call = (async (type: string, payload?: unknown) => {
  const response = await handle(type, payload, TAB);
  if (!response.ok) throw new Error(response.error);
  return response.data;
}) as typeof request;

const loaded = async () => (await call('inbox.loaded', location.href)) as InboxCheck | null;

async function scan(fullScan = false) {
  const run = await call('inbox.scan', { pageId: '10', fullScan });
  await runInbox(run, call);
  return getSendState();
}

beforeEach(async () => {
  // Thời gian trôi theo các lần chờ của code, không theo đồng hồ thật.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 5, 10) });
  vi.stubGlobal('setTimeout', (fn: () => void, ms = 0) => {
    vi.setSystemTime(Date.now() + ms);
    return setImmediate(fn);
  });
  fake = fakeChrome();
  clicks = [];
  await writeStorage({ settings: { inbox: { maxEmptyScrolls: 1, scrollWaitSec: 1 } } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('quét danh sách chỉ dựng một phần: đủ khách, không mở hội thoại nào', async () => {
  inboxPage(people(60));
  expect(await scan()).toMatchObject({ status: 'DONE', counts: { skipped: 60 } });
  const saved = await getCustomers();
  expect(saved).toHaveLength(60);
  expect(new Set(saved.map((c) => c.threadId)).size).toBe(60);
  expect(saved[59]).toMatchObject({
    threadId: '900059',
    name: 'Khách 59',
    avatarUrl: 'https://scontent.fbcdn.net/900059.jpg',
    conversationUpdatedAt: new Date((START - 59) * 1000 + 810).toISOString(),
  });
  expect(clicks).toEqual([]);

  // Lần sau dừng khi gặp nhiều khách quen; quét lại toàn bộ thì đi hết.
  inboxPage(people(60));
  expect((await scan()).counts.skipped).toBe(30);
  inboxPage(people(60));
  expect((await scan(true)).counts.skipped).toBe(60);
  expect(await getCustomers()).toHaveLength(60);
});

test('quét Inbox ghép ID và lịch sử vào khách API', async () => {
  const at = new Date(START * 1000).toISOString();
  const alone = customer('', { threadId: '900000', name: 'Khách 0' });
  await writeStorage({
    customers: toStored([alone, customer('1', { name: 'Khách 0', conversationUpdatedAt: at })]),
    'history:10:t:900000': [{ campaignId: 'r', channel: 'INBOX', status: 'SENT', at: 5 }],
  });
  inboxPage(people(1));
  await scan();
  expect(await getCustomers()).toMatchObject([{ psid: '1', threadId: '900000' }]);
  expect(await getHistory('10:1')).toMatchObject([{ status: 'SENT', at: 5 }]);
  expect(await getHistory('10:t:900000')).toEqual([]);
});

test('danh sách trống hoặc không đọc được tên thì dừng và báo', async () => {
  inboxPage([]);
  expect(await scan()).toMatchObject({ status: 'PAUSED', message: /Không thấy danh sách/ });
  await call('send.end');
  inboxPage([{ id: '1', name: '' }]);
  expect(await scan()).toMatchObject({ status: 'PAUSED', message: /Không đọc được tên/ });
});

test('mẫu mặc định, mẫu tự chọn và ID của dòng', () => {
  expect(withDefaults({ item: '.x', name: '' })).toMatchObject({
    item: '.x',
    name: '[data-surface$="/lib:thread_title"]',
  });
  document.body.innerHTML = `
    <div id="a" data-maiba-contact-id="12"></div>
    <div id="b"><p data-maiba-contact-id="13"></p></div>
    <div id="c"><a href="/messages/t/14/"></a></div><div id="d"><a href="#"></a></div>`;
  const ids = ['a', 'b', 'c', 'd'].map((id) => rowId(document.getElementById(id)!));
  expect(ids).toEqual(['12', '13', '14', '']);
});

test('tên trên đầu hội thoại: bỏ qua nút, nhận emoji và dấu tổ hợp', () => {
  document.body.innerHTML = HEADER;
  const header = document.querySelector('[data-pagelet]')!;
  showHeader('Trần <img alt="🌸"> Hoà</span><span>Đang hoạt động');
  expect(headerShows(header, 'Trần 🌸 Hoà'.normalize('NFD'))).toBe(true);
  expect(headerShows(header, 'Trần')).toBe(false);
  expect(headerShows(header, 'Giao cho Nhân viên B')).toBe(false);
  expect(headerShows(header, '')).toBe(false);
  expect(headerShows(null, 'Trần')).toBe(false);
});

test('mở bằng URL rồi kiểm tra đúng khách', async () => {
  const a = customer('1', { threadId: '55', name: 'Khách A' });
  await writeStorage({ customers: toStored([a, customer('2')]) });
  await expect(call('inbox.open', '10:2')).rejects.toThrow('ID Inbox');

  const check = async (
    name: string | null,
    url = '/latest/inbox/all/?asset_id=10&selected_item_id=55',
  ) => {
    await call('inbox.open', '10:1');
    document.body.innerHTML = HEADER;
    if (name) showHeader(name);
    history.replaceState(null, '', url);
    const pending = await loaded();
    expect(pending).toEqual({ pageId: '10', threadId: '55', name: 'Khách A' });
    await verifyInbox(pending!, call);
    return (await getCustomers())[0]!.urlStatus;
  };
  expect(await check('Khách B')).toBe('mismatch');
  expect(await check(null)).toBe('invalid');
  expect(await check('Khách A', '/latest/inbox/all/?asset_id=10&selected_item_id=56')).toBe(
    'invalid',
  );
  expect(await check('Khách A')).toBe('valid');
  expect(await loaded()).toBeNull();
  // Bị chuyển sang trang đăng nhập: giữ nguyên, chờ lần tải sau.
  expect(await check(null, '/login/')).toBe('valid');
  expect(await loaded()).not.toBeNull();
  expect(fake.tabs.create).toHaveBeenCalledWith({
    url: expect.stringContaining('selected_item_id=55'),
  });
});

test('đang quét mà trang chuyển sang Page khác: dừng, không lưu nhầm khách', async () => {
  history.replaceState(null, '', '/latest/inbox/all/?asset_id=10');
  inboxPage(people(60));
  const rows = document.getElementById('rows')!;
  const swap = (async (type: string, payload?: unknown) => {
    const result = await call(type as 'inbox.claim', payload as never);
    if ((await getCustomers()).length === 5) {
      history.replaceState(null, '', '/latest/inbox/all/?asset_id=20');
      for (const el of rows.querySelectorAll('[data-maiba-contact-id]')) {
        el.setAttribute('data-maiba-contact-id', `77${el.getAttribute('data-maiba-contact-id')}`);
      }
    }
    return result;
  }) as typeof request;
  const run = await call('inbox.scan', { pageId: '10', fullScan: false });
  await runInbox(run, swap);
  expect(await getSendState()).toMatchObject({
    status: 'PAUSED',
    message: expect.stringContaining('Page khác'),
  });
  expect((await getCustomers()).map((c) => c.threadId)).toEqual(people(5).map((p) => p.id));
  history.replaceState(null, '', '/');
});
