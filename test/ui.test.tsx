// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../src/App';
import { formatLeft } from '../src/components/format';
import { openRow } from '../src/content/inbox/dom';
import { toStored } from '../src/storage/customers';
import { customer } from './fixtures';
import { fakeChrome } from './fakeChrome';

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
let root: Root | null = null;

beforeEach(() => {
  fakeChrome();
  document.body.innerHTML = '<div id="app"></div>';
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

const render = () =>
  act(async () => {
    root = createRoot(document.getElementById('app')!);
    root.render(<App />);
  });
const $ = (selector: string) => document.querySelector<HTMLElement>(selector);
const click = (el: HTMLElement | null | undefined) => act(async () => el!.click());
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);

test('mở, thu gọn và nhớ tab', async () => {
  await render();
  expect($('.app')!.className).toBe('app collapsed');
  expect($('.body')).toBeNull();
  await click($('.edge-toggle'));
  expect($('.app')!.className).toBe('app');
  for (const tab of ['Gửi', 'Khách', 'Lịch sử', 'Cài đặt']) {
    await click(button(tab));
    expect($('.tab.active')!.textContent).toContain(tab);
  }
  await click(button('Khách'));
  const stored = await chrome.storage.local.get('ui');
  expect(stored.ui).toEqual({ collapsed: false, tab: 'customers' });

  await click($('.edge-toggle'));
  expect($('.panel')!.hasAttribute('inert')).toBe(true);
});

test('chọn phần tử: panel tự ẩn, Esc thì mở lại', async () => {
  await chrome.storage.local.set({ ui: { collapsed: false, tab: 'settings' } });
  await render();
  await click(button('Kiểm tra'));
  await click(button('Chọn lại'));
  expect($('.app')!.className).toBe('app collapsed');
  expect($('.edge-toggle')).toBeNull();
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  expect($('.app')!.className).toBe('app');
});

test('mở hội thoại không bấm nút "Chuyển đến thư mục Xong"', () => {
  document.body.innerHTML = `
    <div id="row"><a href="#" id="done"></a><span class="name">Khách A</span><a href="#" id="follow"></a></div>`;
  const clicked: string[] = [];
  const row = $('#row')!;
  row.addEventListener('click', (e) => clicked.push((e.target as Element).id || 'name'));
  openRow(row, '.name');
  openRow(row, '.khong-co');
  expect(clicked).toEqual(['name', 'row']);
});

test('đếm ngược', () => {
  expect([0, 7200, 65_000, 3_661_000].map(formatLeft)).toEqual(['0:00', '0:08', '1:05', '1:01:01']);
});

/** Gõ vào ô nhập do React quản lý. */
const type = (el: HTMLElement, value: string) =>
  act(async () => {
    const proto = Object.getPrototypeOf(el) as object;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const field = (label: string) =>
  [...document.querySelectorAll('label')]
    .find((l) => l.textContent!.startsWith(label))!
    .querySelector<HTMLInputElement>('input, textarea')!;

test('soạn template: chèn biến, xem trước, huỷ và lưu', async () => {
  await chrome.storage.local.set({ ui: { collapsed: false, tab: 'settings' } });
  await render();
  await click(button('Thêm'));

  await type(field('Tên'), 'KM');
  const content = field('Nội dung');
  await type(content, 'Chào , <b>sale</b>');
  content.setSelectionRange(5, 5);
  await click(button('{{customerName}}'));
  expect(content.value).toBe('Chào {{customerName}}, <b>sale</b>');
  expect(content.selectionStart).toBe(21);
  await type(field('Link (mỗi dòng'), 'a.vn/1\na.vn/2');
  expect($('.pv-text')!.textContent).toBe(
    'Chào Nguyễn Văn An, <b>sale</b>\n\nhttps://a.vn/1\nhttps://a.vn/2',
  );
  expect($('.pv-text b')).toBeNull();

  // Sang tab khác rồi quay lại: phần đang soạn vẫn còn.
  await click(button('Khách'));
  await click(button('Cài đặt'));
  expect(field('Tên').value).toBe('KM');

  const ask = vi.fn(() => false);
  vi.stubGlobal('confirm', ask);
  await click(button('Huỷ'));
  expect(ask).toHaveBeenCalledOnce();
  await click(button('Lưu template'));
  expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
    type: 'template.save',
    payload: {
      template: expect.objectContaining({
        name: 'KM',
        links: ['https://a.vn/1', 'https://a.vn/2'],
      }),
      images: {},
    },
  });
  expect(button('Lưu template')).toBeUndefined();
});

test('thêm ảnh bằng URL khi chưa có quyền; ảnh hỏng được báo lỗi', async () => {
  await chrome.storage.local.set({ ui: { collapsed: false, tab: 'settings' } });
  await render();
  await click(button('Thêm'));
  vi.mocked(chrome.runtime.sendMessage).mockImplementationOnce(async () => ({
    ok: true,
    data: { needPermission: true },
  }));
  await type($('[aria-label="URL ảnh"]')!, 'a.vn/x.png');
  await click(button('Thêm'));
  await click(button('Mở trang cấp quyền'));
  expect(chrome.runtime.sendMessage).toHaveBeenLastCalledWith({ type: 'options.open' });

  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => Promise.reject(new Error('bad'))),
  );
  const input = $('input[type=file]') as HTMLInputElement;
  const files = [
    new File(['x'], 'a.txt', { type: 'text/plain' }),
    new File(['x'], 'b.png', { type: 'image/png' }),
    new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'c.png', { type: 'image/png' }),
  ];
  Object.defineProperty(input, 'files', { value: files });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
  const alert = $('[role=alert]')!.textContent;
  expect(alert).toContain('a.txt: chỉ nhận');
  expect(alert).toContain('b.png: ảnh hỏng');
  expect(alert).toContain('c.png: ảnh quá lớn');
});

test('lọc, chọn hết và gắn tag cho 5.000 khách', async () => {
  const all = Array.from({ length: 5000 }, (_, i) =>
    customer(String(i), { phone: i < 120 ? '0901' : '', doNotContact: i === 0, tags: ['Cũ'] }),
  );
  await chrome.storage.local.set({
    ui: { collapsed: false, tab: 'customers' },
    customers: toStored(all),
  });
  await render();
  expect(document.querySelectorAll('.item')).toHaveLength(50);
  expect($('.avatar')!.textContent).toBe('K');
  await click(button('Thêm bộ lọc'));
  const phone = [...document.querySelectorAll('.filters label')]
    .find((l) => l.textContent!.startsWith('Số điện thoại'))!
    .querySelector('select')!;
  await act(async () => {
    phone.value = 'yes';
    phone.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await click(button('Chọn 120 khách'));
  expect($('.summary')!.textContent).toContain('Đã chọn 120 khách');
  expect($('.summary')!.textContent).toContain('120 chưa có ID Inbox');
  expect($('.summary')!.textContent).toContain('1 Không liên hệ');

  await type($('[aria-label=Tag]')!, 'Tết');
  await click(button('Gắn tag'));
  const sent = vi.mocked(chrome.runtime.sendMessage).mock.calls.at(-1) as unknown as [
    { type: string; payload: { keys: string[] } },
  ];
  expect(sent[0]).toMatchObject({ type: 'customer.tag', payload: { tag: 'Tết', remove: false } });
  expect(sent[0].payload.keys).toHaveLength(120);

  await click($('.item .link'));
  expect($('.ids')!.textContent).toContain('ID InboxChưa có');
  expect((button('Mở Inbox') as HTMLButtonElement).disabled).toBe(true);
  await click(button('Xoá bộ lọc'));
  expect(button('Chọn 5000 khách')).toBeDefined();
});

test('tên khách, tag, chiến dịch, lỗi chứa HTML chỉ hiện thành chữ', async () => {
  const bad = '<img src=x onerror=alert(1)><script>1</script>';
  const counts = { sent: 0, skipped: 0, restricted: 0, failed: 1, unknown: 0 };
  const error = bad;
  await chrome.storage.local.set({
    ui: { collapsed: false, tab: 'customers' },
    customers: toStored([customer('1', { name: bad, note: bad, tags: ['<b>x</b>'] })]),
    campaigns: [
      { id: 'c', name: bad, pageId: '10', templateId: 't', customText: bad, recipientKeys: null },
    ].map((c) => ({ ...c, status: 'DONE', template: null, total: 1, counts, failedKeys: [] })),
    'history:10:1': [{ campaignId: 'c', channel: 'INBOX', status: 'FAILED', at: 1, error }],
  });
  await render();
  await click($('.item .link'));
  for (const tab of ['Khách', 'Lịch sử', 'Gửi']) {
    await click(button(tab));
    expect($('.body')!.textContent).toContain(bad);
    expect($('.body script, .body b, .body [onerror]')).toBeNull();
  }
});

test('tab Gửi: sửa tạm nội dung, xem trước, xác nhận; đổi khách đã chọn thì phải xác nhận lại', async () => {
  // Chrome mới trả về Promise.
  Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as never;
  const template = { id: 't', name: 'Mẫu', content: 'Chào {{customerName}}', enabled: true };
  await chrome.storage.local.set({
    ui: { collapsed: false, tab: 'send' },
    customers: toStored([customer('1'), customer('2')]),
    settings: { version: 2, facebook: { pageId: '10', pageName: 'P' }, templates: [template] },
  });
  const plan = { total: 1, late: 0, fallback: 0, excluded: [], seconds: 60, days: 1 };
  const send = vi.mocked(chrome.runtime.sendMessage);
  send.mockImplementation((async () => ({ ok: true, data: plan })) as never);
  await render();
  expect([...document.querySelectorAll('.card h2')].map((h) => h.textContent)).toEqual([
    'Chiến dịch',
    'Template',
    'Người nhận',
    'Nội dung',
    'Xem trước nội dung',
    'Điều khiển',
    'Giới hạn hiện tại',
  ]);

  await type($('[aria-label="Nội dung"]')!, 'Xin chào {{customerName}}');
  expect($('.pv-text')!.textContent).toBe('Xin chào KH 1');
  await click(button('Đã chọn (0)'));
  expect((button('Bắt đầu') as HTMLButtonElement).disabled).toBe(true);
  await click(button('Lọc và chọn khách'));
  await click($('.item input'));
  await click(button('Gửi'));
  await click(button('Bắt đầu'));
  expect(send).toHaveBeenLastCalledWith({
    type: 'campaign.plan',
    payload: expect.objectContaining({
      content: 'Xin chào {{customerName}}',
      recipientKeys: ['10:1'],
    }),
  });
  expect(button('Xác nhận gửi')).toBeDefined();

  await click(button('Khách'));
  await click(document.querySelectorAll<HTMLElement>('.item input')[1]);
  await click(button('Gửi'));
  expect(button('Xác nhận gửi')).toBeUndefined();

  await click(button('Khôi phục nội dung gốc'));
  expect($('.pv-text')!.textContent).toBe('Chào KH 1');
});
