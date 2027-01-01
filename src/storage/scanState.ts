import type { ScanState } from '../types';

export const SCAN_KEY = 'scanState';

/** pageId -> lúc bắt đầu của lần quét gần nhất đã chạy trọn vẹn. */
export const SYNCED_KEY = 'scanSynced';

export async function getSynced(): Promise<Record<string, number>> {
  const stored = await chrome.storage.local.get(SYNCED_KEY);
  return (stored[SYNCED_KEY] as Record<string, number> | undefined) ?? {};
}

export const idleScan = (): ScanState => ({
  status: 'IDLE',
  runId: '',
  pageId: '',
  next: null,
  done: [],
  stats: { total: 0, added: 0, updated: 0, unchanged: 0, failed: 0 },
  startedAt: 0,
  until: 0,
  message: '',
});

export async function getScanState(): Promise<ScanState> {
  const stored = await chrome.storage.local.get(SCAN_KEY);
  return { ...idleScan(), ...(stored[SCAN_KEY] as ScanState | undefined) };
}
