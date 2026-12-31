import type { Settings, SettingsPatch, Template } from '../types';
import { asObject } from './raw';
import { createLock, writeStorage } from './write';

export const SETTINGS_KEY = 'settings';

export const LIMITS = {
  send: {
    delaySec: [5, 3600],
    batchLimit: [1, 200],
    sessionBreakMin: [1, 1440],
    dailyLimit: [1, 1000],
    cooldownMin: [1, 1440],
  },
  inbox: { maxEmptyScrolls: [1, 10], scrollWaitSec: [1, 60] },
} as const;

export const defaultSettings = (): Settings => ({
  version: 1,
  mode: 'API',
  facebook: { appId: '', pageId: '', pageName: '' },
  send: {
    delaySec: 30,
    batchLimit: 50,
    sessionBreakMin: 15,
    dailyLimit: 100,
    cooldownMin: 30,
    autoSubmit: true,
  },
  inbox: { maxEmptyScrolls: 3, scrollWaitSec: 5, selectors: {} },
  templates: [],
});

const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

function clamp(value: unknown, [min, max]: readonly [number, number], fallback: number): number {
  const number = typeof value === 'string' && value.trim() === '' ? NaN : Number(value);
  if (value === null || !Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

/** Dữ liệu đọc từ storage có thể thiếu hoặc sai kiểu: luôn trả về cấu hình hợp lệ. */
export function normalizeSettings(input: unknown): Settings {
  const base = defaultSettings();
  const raw = asObject(input);
  const facebook = asObject(raw.facebook);
  const send = asObject(raw.send);
  const inbox = asObject(raw.inbox);
  const num = <K extends keyof typeof LIMITS.send>(key: K) =>
    clamp(send[key], LIMITS.send[key], base.send[key]);

  return {
    version: 1,
    mode: raw.mode === 'INBOX' ? 'INBOX' : 'API',
    facebook: {
      appId: asText(facebook.appId),
      pageId: asText(facebook.pageId),
      pageName: asText(facebook.pageName),
    },
    send: {
      delaySec: num('delaySec'),
      batchLimit: num('batchLimit'),
      sessionBreakMin: num('sessionBreakMin'),
      dailyLimit: num('dailyLimit'),
      cooldownMin: num('cooldownMin'),
      autoSubmit: typeof send.autoSubmit === 'boolean' ? send.autoSubmit : base.send.autoSubmit,
    },
    inbox: {
      maxEmptyScrolls: clamp(
        inbox.maxEmptyScrolls,
        LIMITS.inbox.maxEmptyScrolls,
        base.inbox.maxEmptyScrolls,
      ),
      scrollWaitSec: clamp(
        inbox.scrollWaitSec,
        LIMITS.inbox.scrollWaitSec,
        base.inbox.scrollWaitSec,
      ),
      selectors: asObject(inbox.selectors) as Record<string, string>,
    },
    templates: Array.isArray(raw.templates) ? (raw.templates as Template[]) : [],
  };
}

export async function getSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(stored[SETTINGS_KEY]);
}

// Chỉ Service Worker ghi settings; xếp hàng để hai lần ghi không đè nhau.
const lock = createLock();

const update = (change: (current: Settings) => Settings): Promise<Settings> =>
  lock(async () => {
    const next = normalizeSettings(change(await getSettings()));
    await writeStorage({ [SETTINGS_KEY]: next });
    return next;
  });

export const saveSettings = (patch: SettingsPatch): Promise<Settings> =>
  update((current) => ({
    ...current,
    mode: patch.mode ?? current.mode,
    facebook: { ...current.facebook, ...patch.facebook },
    send: { ...current.send, ...patch.send },
    inbox: { ...current.inbox, ...patch.inbox },
  }));

export const updateTemplates = (change: (templates: Template[]) => Template[]) =>
  update((current) => ({ ...current, templates: change(current.templates) }));

/** Gộp: giữ cấu hình hiện tại, chỉ thêm template chưa có. Thay thế: dùng cấu hình trong file. */
export const importSettings = (incoming: Settings, strategy: 'merge' | 'replace') =>
  update((current) => {
    if (strategy === 'replace') return incoming;
    const ids = new Set(current.templates.map((t) => t.id));
    const added = incoming.templates.filter((t) => !ids.has(t.id));
    return { ...current, templates: [...current.templates, ...added] };
  });

/** Đưa cấu hình về mặc định, giữ template và thông tin kết nối. */
export const resetSettings = (): Promise<Settings> =>
  update((current) => ({
    ...defaultSettings(),
    facebook: current.facebook,
    templates: current.templates,
  }));
