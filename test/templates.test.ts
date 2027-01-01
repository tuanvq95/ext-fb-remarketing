import { beforeEach, expect, test, vi } from 'vitest';
import { fetchImage, isPrivateHost, MAX_DOWNLOAD } from '../src/background/fetchImage';
import { importBackup, receive } from '../src/background/importBackup';
import { deleteTemplate, saveTemplate } from '../src/background/records';
import {
  compose,
  normalizeTemplate,
  parseLinks,
  render,
  templateHash,
  unusedLinks,
  validateTemplate,
} from '../src/services/templateService';
import { getImages } from '../src/storage/images';
import { getSendState } from '../src/storage/sendState';
import { getSettings } from '../src/storage/settings';
import type { TemplateInput } from '../src/types';
import { call, draft, people, saveCustomers } from './campaign';
import { fakeChrome } from './fakeChrome';

/** SHA-256 tính ngoài code này, đúng như sổ đã gửi của bản cũ. */
const OLD_HASH = 'f54e6e24677728965eae38c1ea29ebd1271583fdbe0b1a27586727a020232a3f';

let fake: ReturnType<typeof fakeChrome>;
beforeEach(() => {
  fake = fakeChrome();
});

const DATA = 'data:image/jpeg;base64,AAAA';
const make = (patch: Partial<TemplateInput> = {}): TemplateInput => ({
  name: 'KM',
  description: '',
  content: 'Chào',
  links: [],
  linkPosition: 'END',
  images: [],
  enabled: true,
  ...patch,
});
const pictures = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `i${i}`, name: `${i}.jpg` }));
const links = (count: number) => Array.from({ length: count }, (_, i) => `https://a.vn/${i}`);
const imageKeys = () => [...fake.local.data.keys()].filter((key) => key.startsWith('image:'));

test('link ở đầu, cuối hoặc đúng chỗ đặt trong nội dung', () => {
  const two = { links: ['https://a.vn/1', 'https://a.vn/2'] };
  expect(compose(make(two))).toBe('Chào\n\nhttps://a.vn/1\nhttps://a.vn/2');
  expect(compose(make({ ...two, linkPosition: 'START' }))).toBe(
    'https://a.vn/1\nhttps://a.vn/2\n\nChào',
  );
  const inside = make({ ...two, content: 'Xem {{link2}} nhé' });
  expect(compose(inside)).toBe('Xem https://a.vn/2 nhé');
  expect(unusedLinks(inside)).toEqual(['https://a.vn/1']);
  expect(compose(make({ ...two, content: '' }))).toBe('https://a.vn/1\nhttps://a.vn/2');
});

test('đọc danh sách link', () => {
  expect(parseLinks('a.vn/x\n\nhttps://a.vn/x\njavascript:alert(1)\nhai từ')).toEqual({
    links: ['https://a.vn/x'],
    invalid: ['javascript:alert(1)', 'hai từ'],
  });
});

test('ngày giờ, nội dung nhập thêm và biến thiếu', () => {
  const person = { name: 'An', phone: '', address: '' };
  const text = compose(make({ content: '{{customerName}} {{datetime}} {{custom_text}}' }), ' $& ');
  expect(render(text, person, new Date(2027, 0, 2, 3, 4))).toEqual({
    text: 'An 02/01/2027 03:04 $&',
    missing: [],
  });
  expect(render('{{phone}} {{custom_text}}', person).missing).toEqual(['phone', 'custom_text']);
});

test('giới hạn của template', () => {
  const ok = (patch: Partial<TemplateInput>) => validateTemplate(make(patch)) === '';
  expect(ok({ content: '' })).toBe(false);
  expect(ok({ content: '', links: links(1) })).toBe(true);
  expect(ok({ content: '', images: pictures(1) })).toBe(true);
  expect([ok({ images: pictures(10) }), ok({ images: pictures(11) })]).toEqual([true, false]);
  expect([ok({ links: links(10) }), ok({ links: links(11) })]).toEqual([true, false]);
  expect([ok({ content: 'a'.repeat(2000) }), ok({ content: 'a'.repeat(2001) })]).toEqual([
    true,
    false,
  ]);
  // Link cuối tin: hai dấu xuống dòng và 14 ký tự của link.
  expect(ok({ content: 'a'.repeat(1984), links: links(1) })).toBe(true);
  expect(ok({ content: 'a'.repeat(1985), links: links(1) })).toBe(false);
  expect(ok({ content: '{{link1}}' })).toBe(false);
  expect(ok({ content: '{{la}}' })).toBe(false);
});

test('mã băm: chỉ có chữ giữ mã cũ; link và ảnh làm đổi mã', async () => {
  const text = 'Chào {{customerName}}, shop có ưu đãi';
  expect(await templateHash(compose(make({ content: text })), [])).toBe(OLD_HASH);
  const hashes = await Promise.all([
    templateHash(compose(make({ content: text, links: links(1) })), []),
    templateHash(text, [DATA]),
    templateHash(text, [DATA, `${DATA}BBBB`]),
  ]);
  expect(new Set([OLD_HASH, ...hashes]).size).toBe(4);
  expect(await templateHash(text, [`${DATA}BBBB`, DATA])).toBe(hashes[2]);
});

test('template bản cũ vẫn gửi được', async () => {
  const old = { id: 't', name: 'KM', content: 'Chào', enabled: true };
  await chrome.storage.local.set({ settings: { templates: [old] } });
  expect(normalizeTemplate(old)).toMatchObject({ ...old, links: [], images: [], description: '' });
  await saveCustomers(people(1));
  await call('campaign.start', await draft());
  expect((await getSendState()).template.content).toBe('Chào');
});

test('phiên gửi ghép sẵn link và nội dung nhập thêm; thiếu thì không chạy', async () => {
  const saved = await saveTemplate({
    template: make({ content: 'Chào {{custom_text}}', links: links(1) }),
  });
  await saveCustomers(people(1));
  const templateId = saved.templates[0]!.id;
  const id = await draft(null, { templateId });
  await expect(call('campaign.start', id)).rejects.toThrow('custom_text');
  await draft(null, { id, templateId, customText: 'Tết' });
  await call('campaign.start', id);
  await expect(draft(null, { id })).rejects.toThrow('đã chạy');
  expect((await getSendState()).template.content).toBe('Chào Tết\n\nhttps://a.vn/0');
});

test('ảnh của chiến dịch đang chạy không bị dọn khi sửa hoặc xoá template', async () => {
  const saved = await saveTemplate({
    template: make({ images: pictures(1) }),
    images: { i0: DATA },
  });
  const templateId = saved.templates[0]!.id;
  await saveCustomers(people(1));
  const id = await draft(null, { templateId });
  await call('campaign.start', id);
  const { template } = await getSendState();
  expect(template.images).toHaveLength(1);
  await deleteTemplate(templateId);
  expect(Object.keys(await getImages(template.images))).toHaveLength(1);

  await call('send.end');
  const other = { ...pictures(1)[0]!, id: 'i9' };
  await saveTemplate({ template: make({ images: [other] }), images: { i9: DATA } });
  expect(await getImages(template.images)).toEqual({});
});

test('ảnh: lưu, nhân bản, bỏ khỏi template, xoá template', async () => {
  const images = { i0: DATA, i1: DATA, i2: DATA };
  let all = (await saveTemplate({ template: make({ images: pictures(3) }), images })).templates;
  const first = all[0]!;
  expect(imageKeys()).toHaveLength(3);

  // Bản sao dùng chung ảnh: xoá bản gốc không làm mất ảnh.
  all = (await saveTemplate({ template: { ...first, id: undefined, images: pictures(2) } }))
    .templates;
  await deleteTemplate(first.id);
  expect(imageKeys()).toEqual(['image:i0', 'image:i1']);

  const copy = all.find((t) => t.id !== first.id)!;
  await saveTemplate({ template: { ...copy, images: [copy.images[1]!] } });
  expect(imageKeys()).toEqual(['image:i1']);
  await deleteTemplate(copy.id);
  expect(imageKeys()).toEqual([]);
});

test('ảnh thiếu, sai dạng hoặc hết dung lượng thì không lưu gì', async () => {
  const template = make({ images: pictures(1) });
  await expect(saveTemplate({ template })).rejects.toThrow('thiếu hoặc hỏng');
  const svg = { i0: 'data:image/svg+xml;base64,AAAA' };
  await expect(saveTemplate({ template, images: svg })).rejects.toThrow('thiếu hoặc hỏng');

  const set = fake.local.set;
  fake.local.set = async (items) => {
    if ('settings' in items) throw new Error('QUOTA_BYTES quota exceeded');
    await set(items);
  };
  await expect(saveTemplate({ template, images: { i0: DATA } })).rejects.toThrow('đầy');
  expect(imageKeys()).toEqual([]);
  expect((await getSettings()).templates).toEqual([]);
});

test('khôi phục cấu hình kèm ảnh', async () => {
  const { templates } = await saveTemplate({
    template: make({ images: pictures(1) }),
    images: { i0: DATA },
  });
  const file = JSON.stringify({ ...(await getSettings()), images: await getImages(['i0']) });
  await deleteTemplate(templates[0]!.id);
  expect(imageKeys()).toEqual([]);
  await receive({ id: 'f', index: 0, text: file });
  const skip = { settings: 'skip', customers: 'skip', campaigns: 'skip', history: 'skip' } as const;
  await importBackup({ id: 'f', parts: 1, choices: { ...skip, templates: 'replace' } });
  expect(await getImages(['i0'])).toEqual({ i0: DATA });
  expect((await getSettings()).templates).toEqual(templates);
});

test('chặn địa chỉ nội bộ', () => {
  const host = (url: string) => new URL(url).hostname;
  for (const url of [
    'http://localhost',
    'http://localhost.',
    'http://router',
    'http://nas.local',
    'http://127.0.0.1',
    'http://2130706433',
    'http://0x7f.1',
    'http://10.1.1.1',
    'http://172.16.0.1',
    'http://192.168.1.1',
    'http://169.254.169.254',
    'http://[::1]',
  ]) {
    expect(isPrivateHost(host(url)), url).toBe(true);
  }
  for (const url of ['https://a.vn', 'http://172.32.0.1', 'http://8.8.8.8', 'https://10.vn']) {
    expect(isPrivateHost(host(url)), url).toBe(false);
  }
});

test('tải ảnh từ URL', async () => {
  const reply = (body: BodyInit, type: string, url = 'https://a.vn/x.png') => {
    const response = new Response(body, { headers: { 'content-type': type } });
    Object.defineProperty(response, 'url', { value: url });
    return response;
  };
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  const get = () => fetchImage('https://a.vn/x.png');

  fetcher.mockResolvedValueOnce(reply('abc', 'image/png'));
  expect(await get()).toEqual({ dataUrl: 'data:image/png;base64,YWJj' });
  fetcher.mockResolvedValueOnce(reply(new Uint8Array(MAX_DOWNLOAD), 'image/png'));
  expect(await get()).toHaveProperty('dataUrl');
  fetcher.mockResolvedValueOnce(reply(new Uint8Array(MAX_DOWNLOAD + 1), 'image/png'));
  await expect(get()).rejects.toThrow('8MB');
  fetcher.mockResolvedValueOnce(reply('<html>', 'text/html'));
  await expect(get()).rejects.toThrow('không phải ảnh');
  fetcher.mockResolvedValueOnce(reply('abc', 'image/png', 'http://192.168.1.1/x.png'));
  await expect(get()).rejects.toThrow('nội bộ');
  fetcher.mockRejectedValueOnce(new DOMException('', 'TimeoutError'));
  await expect(get()).rejects.toThrow('15 giây');

  fetcher.mockClear();
  await expect(fetchImage('http://127.0.0.1/x.png')).rejects.toThrow('nội bộ');
  await expect(fetchImage('file:///c:/x.png')).rejects.toThrow('http');
  vi.mocked(chrome.permissions.contains).mockImplementationOnce(async () => false);
  expect(await get()).toEqual({ needPermission: true });
  expect(fetcher).not.toHaveBeenCalled();
});
