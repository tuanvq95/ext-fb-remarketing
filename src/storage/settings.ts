import { cleanSelectors } from '../content/inbox/selectors';
import { normalizeTemplate } from '../services/templateService';
import type { Settings, SettingsPatch, Template } from '../types';
import { asObject } from './raw';
import { createLock, writeStorage } from './write';

export const SETTINGS_KEY = 'settings';

export const LIMITS = {
  send: {
    maxPerHour: [10, 1000],
    delaySec: [1, 3600],
    batchLimit: [1, 1000],
    sessionBreakMin: [1, 1440],
    dailyLimit: [1, 10000],
    cooldownMin: [1, 1440],
  },
  inbox: { maxEmptyScrolls: [1, 10], scrollWaitSec: [1, 60] },
  customers: { inactiveDays: [1, 3650] },
} as const;

// Mặc định của bản 1: giá trị đang đúng bằng số này coi như người dùng chưa đổi.
const V1_DEFAULTS = { delaySec: 30, batchLimit: 50, sessionBreakMin: 15, dailyLimit: 100 };

export const defaultSettings = (): Settings => ({
  version: 2,
  facebook: { appId: '', pageId: '', pageName: '' },
  send: {
    maxPerHour: 500,
    delaySec: 2,
    batchLimit: 500,
    sessionBreakMin: 5,
    dailyLimit: 1000,
    cooldownMin: 30,
    sendFrom: '08:00',
    sendTo: '21:00',
    autoSubmit: true,
  },
  inbox: { maxEmptyScrolls: 3, scrollWaitSec: 5, selectors: {} },
  customers: { inactiveDays: 90, autoSync: false },
  templates: [],
});

const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const asTime = (value: unknown, fallback: string): string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback;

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
  const send = { ...asObject(raw.send) };
  if (raw.version !== 2) {
    for (const [key, value] of Object.entries(V1_DEFAULTS)) {
      if (send[key] === value) delete send[key];
    }
  }
  const inbox = asObject(raw.inbox);
  const num = <K extends keyof typeof LIMITS.send>(key: K) =>
    clamp(send[key], LIMITS.send[key], base.send[key]);

  return {
    version: 2,
    facebook: {
      appId: asText(facebook.appId),
      pageId: asText(facebook.pageId),
      pageName: asText(facebook.pageName),
    },
    send: {
      maxPerHour: num('maxPerHour'),
      delaySec: num('delaySec'),
      batchLimit: num('batchLimit'),
      sessionBreakMin: num('sessionBreakMin'),
      dailyLimit: num('dailyLimit'),
      cooldownMin: num('cooldownMin'),
      sendFrom: asTime(send.sendFrom, base.send.sendFrom),
      sendTo: asTime(send.sendTo, base.send.sendTo),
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
      selectors: cleanSelectors(asObject(inbox.selectors)),
    },
    customers: {
      inactiveDays: clamp(
        asObject(raw.customers).inactiveDays,
        LIMITS.customers.inactiveDays,
        base.customers.inactiveDays,
      ),
      autoSync: asObject(raw.customers).autoSync === true,
    },
    templates: Array.isArray(raw.templates)
      ? raw.templates.map((t) => normalizeTemplate(asObject(t)))
      : [],
  };
}

export async function getSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(stored[SETTINGS_KEY]);
}

// Chỉ Service Worker ghi settings; xếp hàng để hai lần ghi không đè nhau.
export const settingsLock = createLock();

const update = (change: (current: Settings) => Settings): Promise<Settings> =>
  settingsLock(async () => {
    const next = normalizeSettings(change(await getSettings()));
    await writeStorage({ [SETTINGS_KEY]: next });
    return next;
  });

export const saveSettings = (patch: SettingsPatch): Promise<Settings> =>
  update((current) => ({
    ...current,
    facebook: { ...current.facebook, ...patch.facebook },
    send: { ...current.send, ...patch.send },
    inbox: { ...current.inbox, ...patch.inbox },
    customers: { ...current.customers, ...patch.customers },
  }));

export const updateTemplates = (change: (templates: Template[]) => Template[]) =>
  update((current) => ({ ...current, templates: change(current.templates) }));

type Config = Omit<Settings, 'templates'>;

/** Mục nào đang để trống hoặc đúng bằng mặc định thì lấy từ file. */
export function fillSettings(current: Config, incoming: Config): Config {
  const base = defaultSettings();
  const fill = <T extends object>(now: T, from: T, initial: T): T => {
    const keys = Object.keys(now) as (keyof T)[];
    const taken = keys.filter((key) => now[key] === initial[key]).map((key) => [key, from[key]]);
    return { ...now, ...Object.fromEntries(taken) };
  };
  const { facebook } = current;
  return {
    version: 2,
    facebook: {
      ...(facebook.pageId ? facebook : incoming.facebook),
      appId: facebook.appId || incoming.facebook.appId,
    },
    send: fill(current.send, incoming.send, base.send),
    inbox: {
      ...fill(current.inbox, incoming.inbox, base.inbox),
      selectors: { ...incoming.inbox.selectors, ...current.inbox.selectors },
    },
    customers: fill(current.customers, incoming.customers, base.customers),
  };
}

/** Đưa cấu hình về mặc định, giữ template, thông tin kết nối và phần tử đã chọn. */
export const resetSettings = (): Promise<Settings> =>
  update((current) => ({
    ...defaultSettings(),
    facebook: current.facebook,
    inbox: { ...defaultSettings().inbox, selectors: current.inbox.selectors },
    templates: current.templates,
  }));
