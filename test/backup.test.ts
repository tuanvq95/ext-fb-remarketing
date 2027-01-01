import { beforeEach, expect, test, vi } from 'vitest';
import { handle } from '../src/background/messages';
import { parseBackup, serialize, type Choices, type Mode, type Part } from '../src/services/backup';
import { customerKey } from '../src/services/customerService';
import { collectBackup, getUsage } from '../src/storage/backup';
import { getCampaigns } from '../src/storage/campaigns';
import {
  getCustomers,
  getCustomersWithHistory,
  getHistory,
  toStored,
} from '../src/storage/customers';
import { getImages } from '../src/storage/images';
import { getLedger, getSessions, idleSend } from '../src/storage/sendState';
import { defaultSettings, getSettings, normalizeSettings } from '../src/storage/settings';
import { writeStorage } from '../src/storage/write';
import type { Contact, Customer } from '../src/types';
import { call, draft, people, startCampaign } from './campaign';
import { fakeChrome } from './fakeChrome';
import { customer } from './fixtures';

const IMAGE = 'data:image/jpeg;base64,AAAA';
let fake: ReturnType<typeof fakeChrome>;
beforeEach(() => {
  fake = fakeChrome();
});

const pick = (mode: Mode, patch: Partial<Choices> = {}): Choices => ({
  settings: mode,
  templates: mode,
  customers: mode,
  campaigns: mode,
  history: mode,
  ...patch,
});
const only = (part: Part, mode: Mode) => pick('skip', { [part]: mode });

/** Gửi file thành nhiều đoạn như giao diện. */
async function restore(data: unknown, choices: Choices, size = 1000) {
  const text = typeof data === 'string' ? data : serialize(data);
  let parts = 0;
  for (let at = 0; at < text.length; at += size) {
    await call('backup.part', { id: 'f', index: parts, text: text.slice(at, at + size) });
    parts += 1;
  }
  return call('backup.import', { id: 'f', parts, choices });
}

const sent = (campaignId: string, at = 1): Contact => ({
  campaignId,
  channel: 'INBOX',
  status: 'SENT',
  at,
});
const template = (id: string, images: string[] = []) => ({
  id,
  name: `Mẫu ${id}`,
  content: 'Chào {{customerName}}',
  enabled: true,
  images: images.map((image) => ({ id: image, name: `${image}.jpg` })),
});
const settings = (patch: object = {}) =>
  normalizeSettings({
    version: 2,
    facebook: { pageId: '10' },
    send: { sendFrom: '00:00', sendTo: '00:00' },
    ...patch,
  });
const oldCustomers = (data: Customer[], sentLedger = {}) => ({ version: 1, data, sentLedger });

/** Máy cũ: 3 khách, khách 1 đã nhận tin của chiến dịch còn dở. */
async function oldMachine() {
  await writeStorage({
    settings: settings({ templates: [template('t', ['i1', 'i2'])] }),
    'image:i1': IMAGE,
    'image:i2': IMAGE,
    customers: toStored(people(3, { tags: ['VIP'] })),
  });
  const run = await startCampaign();
  const ledger = { '10:1': [(await getCampaigns())[0]!.template!.hash] };
  await writeStorage({ sentLedger: ledger, 'history:10:1': [sent(run.runId)] });
  await call('send.end');
  return { run, ledger };
}

test('xuất ở máy này, nhập ở máy khác: đủ dữ liệu và chạy lại không gửi trùng', async () => {
  const { run, ledger } = await oldMachine();
  await fake.session.set({ token: 'BI-MAT' });
  const file = await collectBackup(true);
  expect(serialize(file)).not.toContain('BI-MAT');
  const before = await getCustomersWithHistory(customerKey);

  for (const mode of ['merge', 'replace'] as const) {
    fake = fakeChrome();
    await restore(file, pick(mode));
    expect(await getCustomersWithHistory(customerKey)).toEqual(before);
    expect((await getSettings()).templates).toEqual(file.settings!.templates);
    expect(await getImages(['i1', 'i2'])).toEqual({ i1: IMAGE, i2: IMAGE });
    expect(await getLedger()).toEqual(ledger);
    expect(await getCampaigns()).toEqual(file.campaigns);
    expect((await getSessions()).map((s) => s.runId)).toEqual([run.runId]);
    const again = {
      name: 'Lại',
      pageId: '10',
      templateId: 't',
      customText: '',
      recipientKeys: null,
    };
    expect(await call('campaign.plan', again)).toMatchObject({ total: 2 });
  }
});

test('đang chạy thì xuất được, chiến dịch trong file là đã kết thúc', async () => {
  await writeStorage({
    settings: settings({ templates: [template('t')] }),
    customers: toStored(people(2)),
  });
  await startCampaign();
  const file = await collectBackup(false);
  expect(file.campaigns).toMatchObject([{ status: 'ENDED', total: 2 }]);
  expect(file.history).toBeNull();
  await expect(restore(file, pick('merge'))).rejects.toThrow('hãy kết thúc trước');
  await call('send.pause');
  await expect(restore(file, pick('merge'))).rejects.toThrow('hãy kết thúc trước');
  await call('send.end');
  await restore(file, pick('merge'));
});

test('gộp: giữ dữ liệu đang có, chỉ lấy mục còn trống hoặc mặc định', async () => {
  await writeStorage({
    settings: settings({
      facebook: { appId: '1', pageId: '10', pageName: 'A' },
      send: { maxPerHour: 300 },
      inbox: { selectors: { send: '.a' } },
      templates: [{ ...template('t'), name: 'Đang dùng' }],
    }),
    customers: toStored([customer('1', { name: 'Đã sửa', tags: ['A'] })]),
  });
  const file = {
    ...settings({
      facebook: { appId: '2', pageId: '20', pageName: 'B' },
      send: { maxPerHour: 100, dailyLimit: 50 },
      inbox: { selectors: { send: '.b', item: '.c' } },
      templates: [template('t'), template('u')],
    }),
    images: {},
  };
  await restore(file, pick('merge'));
  const merged = await getSettings();
  expect(merged.facebook).toEqual({ appId: '1', pageId: '10', pageName: 'A' });
  expect(merged.send).toMatchObject({ maxPerHour: 300, dailyLimit: 50 });
  expect(merged.inbox.selectors).toEqual({ send: '.a', item: '.c' });
  expect(merged.templates.map((t) => t.name)).toEqual(['Đang dùng', 'Mẫu u']);

  await restore(oldCustomers([customer('1', { tags: ['B'] }), customer('2')]), pick('merge'));
  expect(await getCustomers()).toMatchObject([{ name: 'Đã sửa', tags: ['A', 'B'] }, {}]);
});

test('chỉ nhập phần được chọn', async () => {
  await oldMachine();
  const file = await collectBackup(true);
  fake = fakeChrome();
  await restore(file, only('templates', 'replace'));
  expect((await getSettings()).templates).toHaveLength(1);
  expect((await getSettings()).facebook.pageId).toBe('');
  expect(await getCustomers()).toEqual([]);
  expect(await getCampaigns()).toEqual([]);
  // Sổ đã gửi luôn được cộng thêm.
  expect(Object.keys(await getLedger())).toEqual(['10:1']);
  await expect(restore(file, pick('skip'))).rejects.toThrow('Chưa chọn');
});

test('thay thế khách: bỏ lịch sử của khách không còn, sổ đã gửi vẫn giữ', async () => {
  await writeStorage({
    customers: toStored([customer('1', { doNotContact: true }), customer('2')]),
    'history:10:1': [sent('a')],
    'history:10:2': [sent('a')],
    sentLedger: { '10:2': ['x'] },
  });
  await restore(oldCustomers([customer('1')], { '10:1': ['y'] }), only('customers', 'replace'));
  expect(await getCustomers()).toMatchObject([{ psid: '1', doNotContact: true }]);
  expect(await getHistory('10:1')).toEqual([sent('a')]);
  expect(await getHistory('10:2')).toEqual([]);
  expect(await getLedger()).toEqual({ '10:1': ['y'], '10:2': ['x'] });
});

test('lịch sử: gộp thì cộng thêm, thay thế thì bỏ cái cũ', async () => {
  await writeStorage({ customers: toStored([customer('1')]), 'history:10:1': [sent('a', 1)] });
  const file = oldCustomers([
    customer('1', { contactHistory: [{ ...sent('b', 2), status: 'SENDING' }] }),
  ]);
  const added = { ...sent('b', 2), status: 'UNKNOWN' };
  await restore(file, only('history', 'merge'));
  expect(await getHistory('10:1')).toEqual([sent('a', 1), added]);
  await restore(file, only('history', 'replace'));
  expect(await getHistory('10:1')).toEqual([added]);
});

test('đổi Page thì bỏ đăng nhập cũ', async () => {
  await writeStorage({ settings: settings() });
  const clear = vi.spyOn(fake.session, 'remove');
  await restore({ ...settings(), images: {} }, only('settings', 'replace'));
  expect(clear).not.toHaveBeenCalled();
  await restore(
    { ...settings({ facebook: { pageId: '20' } }), images: {} },
    only('settings', 'replace'),
  );
  expect(clear).toHaveBeenCalled();
});

test('file hỏng hoặc sai phiên bản bị từ chối, dữ liệu giữ nguyên', async () => {
  await oldMachine();
  const good = await collectBackup(true);
  const snapshot = await fake.local.get(null);
  const files: unknown[] = [
    '{',
    '[]',
    'null',
    { version: 1, templates: [{}] },
    { version: 2, data: [] },
    { version: 1, data: [{ psid: '9' }] },
    { ...good, version: 4 },
    { ...good, app: 'khác' },
    { ...good, customers: [{ psid: '9' }] },
    { ...good, customers: undefined },
    { ...good, sentLedger: undefined },
    { ...good, sentLedger: { '10:1': 'x' } },
    { ...good, campaigns: [{ id: 'c' }] },
    { ...good, history: { contacts: { '10:1': [{}] }, sessions: [] } },
    { ...good, history: { contacts: {}, sessions: [{}] } },
  ];
  for (const file of files) await expect(restore(file, pick('replace'))).rejects.toThrow();
  expect(await fake.local.get(null)).toEqual(snapshot);
});

test('thiếu ảnh: không nhập gì; bỏ phần template thì nhập được', async () => {
  await oldMachine();
  const file = { ...(await collectBackup(true)), images: { i1: IMAGE } };
  fake = fakeChrome();
  await expect(restore(file, pick('replace'))).rejects.toThrow('thiếu hoặc hỏng');
  expect(await fake.local.getKeys()).toEqual([]);
  await restore(file, pick('replace', { templates: 'skip' }));
  expect(await getCustomers()).toHaveLength(3);
});

test('hết dung lượng giữa chừng: dữ liệu cũ còn nguyên, không sót ảnh', async () => {
  await oldMachine();
  const file = await collectBackup(true);
  fake = fakeChrome();
  await writeStorage({
    settings: settings({ templates: [template('cũ')] }),
    customers: toStored([customer('9')]),
  });
  const snapshot = await fake.local.get(null);
  const set = fake.local.set;
  fake.local.set = async (items) => {
    if ('customers' in items) throw new Error('QUOTA_BYTES quota exceeded');
    await set(items);
  };
  await expect(restore(file, pick('replace'))).rejects.toThrow('đầy');
  expect(await fake.local.get(null)).toEqual(snapshot);
});

test('đoạn file bị mất hoặc lẫn file khác thì từ chối', async () => {
  const text = serialize(oldCustomers([customer('1')]));
  await call('backup.part', { id: 'a', index: 0, text });
  const lost = await handle('backup.part', { id: 'a', index: 2, text: '' });
  const other = await handle('backup.part', { id: 'b', index: 1, text: '' });
  const short = await handle('backup.import', { id: 'a', parts: 2, choices: pick('merge') });
  expect([lost.ok, other.ok, short.ok]).toEqual([false, false, false]);
  expect(await getCustomers()).toEqual([]);
});

test('5.000 khách có lịch sử và nhiều ảnh', async () => {
  const ids = Array.from({ length: 10 }, (_, i) => `i${i}`);
  const big = `data:image/jpeg;base64,${'A'.repeat(400_000)}`;
  const all = people(5000, { contactHistory: [sent('c')] });
  const file = {
    app: 'fanpage-remarketing',
    version: 3,
    exportedAt: 1,
    settings: settings({ templates: [template('t', ids)] }),
    images: Object.fromEntries(ids.map((id) => [id, big])),
    customers: all.map((c) => ({ ...c, contactHistory: [] })),
    sentLedger: Object.fromEntries(all.map((c) => [customerKey(c), ['x']])),
    campaigns: [],
    history: {
      contacts: Object.fromEntries(all.map((c) => [customerKey(c), c.contactHistory])),
      sessions: [],
    },
  };
  await restore(file, pick('merge'), 1_000_000);
  expect(await getCustomers()).toHaveLength(5000);
  expect(await getHistory('10:5000')).toEqual([sent('c')]);
  expect(Object.keys(await getImages(ids))).toHaveLength(10);
  const usage = await getUsage();
  expect(usage.images).toBeGreaterThan(4_000_000);
  expect(usage.total).toBeGreaterThan(usage.images);
  const again = await collectBackup(true, 1);
  expect(again).toEqual(file);
});

test('máy trống: xuất được file rỗng và nhập lại được', async () => {
  const file = await collectBackup(true);
  const parsed = parseBackup(`\uFEFF${serialize(file)}`, customerKey);
  expect(parsed).toMatchObject({ customers: [], campaigns: [], history: { sessions: [] } });
  await restore(file, pick('replace'));
  expect(await getSettings()).toEqual(defaultSettings());
});

test('xoá lịch sử: giữ bản nháp và sổ đã gửi, không xoá khi đang chạy', async () => {
  const { ledger } = await oldMachine();
  await writeStorage({ sendState: { ...idleSend(), status: 'PAUSED', queue: [] } });
  await expect(call('history.clear')).rejects.toThrow('Kết thúc');
  await writeStorage({ sendState: idleSend() });
  const id = await draft();
  await call('history.clear');
  expect((await getCampaigns()).map((c) => c.id)).toEqual([id]);
  expect(await getSessions()).toEqual([]);
  expect(await getHistory('10:1')).toEqual([]);
  expect(await getLedger()).toEqual(ledger);
});
