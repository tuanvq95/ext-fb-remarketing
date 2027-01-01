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
  const settings = normalizeSettings({ version: 2, send: { delaySec: 'abc', dailyLimit: null } });
  expect(settings.send).toMatchObject({ delaySec: 2, dailyLimit: 1000, autoSubmit: true });
  expect(normalizeSettings(undefined).templates).toEqual([]);
});

test('ép giá trị về đúng khoảng ở hai biên', () => {
  const low = normalizeSettings({ send: { delaySec: 0, batchLimit: 0, maxPerHour: 9 } });
  const high = normalizeSettings({ send: { delaySec: 3601, batchLimit: 1001, maxPerHour: 1001 } });
  expect(low.send).toMatchObject({ delaySec: 1, batchLimit: 1, maxPerHour: 10 });
  expect(high.send).toMatchObject({ delaySec: 3600, batchLimit: 1000, maxPerHour: 1000 });
});

test('hai lần lưu đồng thời không đè nhau', async () => {
  await Promise.all([
    saveSettings({ send: { delaySec: 60 } }),
    saveSettings({ send: { batchLimit: 9 } }),
  ]);
  const settings = await getSettings();
  expect(settings.send).toMatchObject({ delaySec: 60, batchLimit: 9 });
});

test('reset giữ template, kết nối và phần tử đã chọn', async () => {
  const template = { id: 't1', name: 'a', content: 'b', enabled: true };
  await chrome.storage.local.set({
    settings: {
      send: { delaySec: 77 },
      facebook: { appId: '1' },
      inbox: { scrollWaitSec: 9, selectors: { send: '.a' } },
      templates: [template],
    },
  });
  const settings = await resetSettings();
  expect(settings.send.delaySec).toBe(2);
  expect(settings.facebook.appId).toBe('1');
  expect(settings.inbox).toMatchObject({ scrollWaitSec: 5, selectors: { send: '.a' } });
  expect(settings.templates).toMatchObject([template]);
});

test('bản 1 lên bản 2: số chưa đổi lấy mặc định mới, số đã đặt được giữ', () => {
  const template = { id: 't1', name: 'a', content: 'b', enabled: true };
  const settings = normalizeSettings({
    version: 1,
    mode: 'API',
    send: { delaySec: 30, batchLimit: 20, sessionBreakMin: 15, dailyLimit: 80 },
    templates: [template],
  });
  expect(settings.version).toBe(2);
  expect(settings).not.toHaveProperty('mode');
  expect(settings.send).toMatchObject({
    delaySec: 2,
    batchLimit: 20,
    sessionBreakMin: 5,
    dailyLimit: 80,
  });
  expect(settings.templates).toMatchObject([template]);
  // Ở bản 2, người dùng chọn lại đúng số cũ thì không bị đổi.
  expect(normalizeSettings({ version: 2, send: { delaySec: 30 } }).send.delaySec).toBe(30);
});

test('giờ gửi sai dạng thì về mặc định', () => {
  const { send } = normalizeSettings({ version: 2, send: { sendFrom: '24:00', sendTo: '23:59' } });
  expect([send.sendFrom, send.sendTo]).toEqual(['08:00', '23:59']);
});
