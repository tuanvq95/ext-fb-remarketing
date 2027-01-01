import type { Ledger, SendSession, SendState } from '../types';

export const SEND_KEY = 'sendState';
export const SCAN_DONE_KEY = 'inboxScanDone';
export const LEDGER_KEY = 'sentLedger';
export const GUARD_KEY = 'sendGuard';
export const SESSIONS_KEY = 'sendSessions';

/** Giới hạn ngày và cooldown; Reset không xoá. */
export interface SendGuard {
  date: string;
  count: number;
  cooldownUntil: number;
}

export const emptyCounts = () => ({ sent: 0, skipped: 0, restricted: 0, failed: 0, unknown: 0 });

export const idleSend = (): SendState => ({
  status: 'IDLE',
  scanOnly: false,
  fullScan: false,
  tabId: null,
  runner: '',
  skipNext: false,
  phase: 'URL',
  queue: [],
  targets: null,
  total: 0,
  runId: '',
  pageId: '',
  template: { name: '', content: '', hash: '', images: [] },
  current: null,
  threadId: '',
  step: null,
  loaded: true,
  openedAt: 0,
  counts: emptyCounts(),
  failed: [],
  urlStreak: 0,
  restrictedStreak: 0,
  recent: [],
  inBatch: 0,
  errorStreak: 0,
  nextAt: 0,
  message: '',
  startedAt: 0,
});

async function read<T>(key: string, fallback: T): Promise<T> {
  const stored = await chrome.storage.local.get(key);
  return (stored[key] as T | undefined) ?? fallback;
}

/** Trạng thái của bản cũ thiếu các trường thêm sau. */
export async function getSendState(): Promise<SendState> {
  const idle = idleSend();
  const stored = await read<Partial<SendState> & { channel?: string }>(SEND_KEY, {});
  // Dấu của bản 0.1.0, không được theo sang phiên mới.
  delete stored.channel;
  return { ...idle, ...stored, template: { ...idle.template, ...stored.template } };
}
export const getLedger = () => read<Ledger>(LEDGER_KEY, {});
export const getSessions = () => read<SendSession[]>(SESSIONS_KEY, []);

export async function getGuard(now = new Date()): Promise<SendGuard> {
  const date = now.toLocaleDateString('sv-SE'); // YYYY-MM-DD theo giờ máy
  const guard = await read<SendGuard>(GUARD_KEY, { date, count: 0, cooldownUntil: 0 });
  return guard.date === date ? guard : { ...guard, date, count: 0 };
}

export function mergeLedger(a: Ledger, b: Ledger): Ledger {
  const result: Ledger = { ...a };
  for (const [key, hashes] of Object.entries(b)) {
    result[key] = [...new Set([...(result[key] ?? []), ...hashes])];
  }
  return result;
}
