// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../src/App';
import { handle } from '../src/background/messages';
import { serialize } from '../src/services/backup';
import { getCustomers, toStored } from '../src/storage/customers';
import { emptyCounts } from '../src/storage/sendState';
import type { Contact } from '../src/types';
import { fakeChrome } from './fakeChrome';
import { customer } from './fixtures';

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
let root: Root | null = null;
let saved: { name: string; text: Promise<string> } | null = null;

beforeEach(() => {
  fakeChrome();
  const message = async ({ type, payload }: { type: string; payload: unknown }) =>
    handle(type, payload, 7);
  vi.mocked(chrome.runtime.sendMessage).mockImplementation(message as never);
  document.body.innerHTML = '<div id="app"></div>';
  saved = null;
  let blob: Blob;
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: (b: Blob) => ((blob = b), 'blob:x'),
      revokeObjectURL: () => undefined,
    }),
  );
  HTMLAnchorElement.prototype.click = function () {
    saved = { name: this.download, text: blob.text() };
  };
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

const open = async (tab: string) => {
  await chrome.storage.local.set({ ui: { collapsed: false, tab } });
  await act(async () => {
    root = createRoot(document.getElementById('app')!);
    root.render(<App />);
  });
  await settle();
};
const settle = () => act(async () => new Promise((done) => setTimeout(done, 30)));
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent!.trim().startsWith(text));
const exact = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent!.trim() === text);
const click = async (text: string) => {
  await act(async () => (exact(text) ?? button(text))!.click());
  await settle();
};
const choose = (label: string, value: string) =>
  act(async () => {
    const select =
      document.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`) ??
      [...document.querySelectorAll('label')]
        .find((l) => l.textContent!.startsWith(label))!
        .querySelector('select')!;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
const items = () =>
  [...document.querySelectorAll('.card')].at(-1)!.querySelectorAll('.hist').length;

const contact = (at: number, status = 'SENT'): Contact => ({
  campaignId: 'c1',
  channel: 'INBOX',
  status,
  at,
});

async function seed(rows: number) {
  const people = Array.from({ length: rows }, (_, i) => customer(String(i), { threadId: `${i}` }));
  const counts = { ...emptyCounts(), sent: rows };
  const campaign = {
    ...{ id: 'c1', name: 'Đợt 1', pageId: '10', templateId: 't', customText: '', status: 'DONE' },
    ...{ recipientKeys: null, template: null, total: rows + 2, counts, failedKeys: [] },
    ...{ createdAt: 1, startedAt: 1, endedAt: 1 },
  };
  await chrome.storage.local.set({
    customers: toStored(people),
    campaigns: [campaign],
    ...Object.fromEntries(
      people.map((_, i) => [`history:10:${i}`, [contact(i, i ? 'SENT' : 'FAILED')]]),
    ),
  });
}

test('lịch sử: 50 dòng thì hết, 51 dòng thì có Xem thêm', async () => {
  await seed(50);
  await open('history');
  expect(items()).toBe(50);
  expect(button('Xem thêm')).toBeUndefined();
  await act(async () => root?.unmount());

  await seed(51);
  await open('history');
  expect(items()).toBe(50);
  await click('Xem thêm (1)');
  expect(items()).toBe(51);
  expect(button('Xem thêm')).toBeUndefined();
});

test('mở chiến dịch, lọc, mở Inbox và xuất phần đang lọc', async () => {
  await seed(3);
  await open('history');
  await click('Đợt 1');
  expect(document.body.textContent).toContain('Còn lại 2');
  await choose('Trạng thái', 'FAILED');
  expect(items()).toBe(1);
  await act(async () => document.querySelector<HTMLElement>('[aria-label="Mở Inbox"]')!.click());
  await settle();
  expect(chrome.tabs.create).toHaveBeenCalledWith({
    url: expect.stringContaining('selected_item_id=0'),
  });
  expect(document.body.textContent).toContain('1/3 lượt gửi');
  await click('Xuất JSON');
  expect(saved!.name).toMatch(/^lich-su-.*\.export\.json$/);
  expect(JSON.parse(await saved!.text)).toMatchObject({
    filter: { status: 'FAILED', campaign: 'Đợt 1' },
    rows: [{ customer: 'KH 0', campaign: 'Đợt 1', status: 'FAILED' }],
  });
});

test('không có lịch sử', async () => {
  await open('history');
  expect(document.body.textContent).toContain('Chưa có phiên gửi nào');
  expect(button('Xuất JSON')!.disabled).toBe(true);
  expect(button('Xoá lịch sử')!.disabled).toBe(true);
});

test('nhập sao lưu: xem trước, thay thế phải xác nhận', async () => {
  await chrome.storage.local.set({ customers: toStored([customer('9')]) });
  await open('settings');
  const input = [...document.querySelectorAll<HTMLInputElement>('input[type="file"]')].at(-1)!;
  const load = async (text: string) => {
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [{ text: async () => text }],
    });
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
    await settle();
  };
  await load('{');
  expect(document.querySelector('[role="status"]')!.textContent).toContain('JSON');
  expect(exact('Nhập')).toBeUndefined();

  await load(serialize({ version: 1, data: [customer('1'), customer('2')] }));
  expect(document.body.textContent).toContain('2 khách');
  expect(document.querySelector<HTMLSelectElement>('select[aria-label="Template"]')!.disabled).toBe(
    true,
  );
  expect(await getCustomers()).toHaveLength(1);

  await choose('Khách và tag', 'replace');
  const ask = vi.fn(() => false);
  vi.stubGlobal('confirm', ask);
  await click('Nhập');
  expect(ask).toHaveBeenCalledWith(expect.stringContaining('Khách và tag'));
  expect(await getCustomers()).toHaveLength(1);
  ask.mockReturnValue(true);
  await click('Nhập');
  expect((await getCustomers()).map((c) => c.psid)).toEqual(['1', '2']);
  expect(exact('Nhập')).toBeUndefined();
});
