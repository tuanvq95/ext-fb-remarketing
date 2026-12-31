import { beforeEach, expect, test } from 'vitest';
import {
  getSettings,
  normalizeSettings,
  resetSettings,
  saveSettings,
} from '../src/storage/settings';
import { fakeChrome } from './fakeChrome';

beforeEach(() => fakeChrome());

test('điền mặc định khi thiếu hoặc sai kiểu', () => {
  const settings = normalizeSettings({ mode: 'X', send: { delaySec: 'abc', dailyLimit: null } });
  expect(settings.mode).toBe('API');
  expect(settings.send).toMatchObject({ delaySec: 30, dailyLimit: 100, autoSubmit: true });
  expect(normalizeSettings(undefined).templates).toEqual([]);
});

test('ép giá trị về đúng khoảng ở hai biên', () => {
  const low = normalizeSettings({ send: { delaySec: 4, batchLimit: 0 } });
  const high = normalizeSettings({ send: { delaySec: 3601, batchLimit: 201 } });
  expect([low.send.delaySec, low.send.batchLimit]).toEqual([5, 1]);
  expect([high.send.delaySec, high.send.batchLimit]).toEqual([3600, 200]);
});

test('hai lần lưu đồng thời không đè nhau', async () => {
  await Promise.all([saveSettings({ send: { delaySec: 60 } }), saveSettings({ mode: 'INBOX' })]);
  const settings = await getSettings();
  expect([settings.mode, settings.send.delaySec]).toEqual(['INBOX', 60]);
});

test('reset giữ template và kết nối', async () => {
  const template = { id: 't1', name: 'a', content: 'b', enabled: true };
  await chrome.storage.local.set({
    settings: { mode: 'INBOX', facebook: { appId: '1' }, templates: [template] },
  });
  const settings = await resetSettings();
  expect(settings.mode).toBe('API');
  expect(settings.facebook.appId).toBe('1');
  expect(settings.templates).toEqual([template]);
});
