import type { ScanState } from '../types';

export const SCAN_KEY = 'scanState';

export const idleScan = (): ScanState => ({
  status: 'IDLE',
  runId: '',
  pageId: '',
  next: null,
  done: [],
  stats: { total: 0, added: 0, updated: 0, unchanged: 0, failed: 0 },
  message: '',
});

export async function getScanState(): Promise<ScanState> {
  const stored = await chrome.storage.local.get(SCAN_KEY);
  return (stored[SCAN_KEY] as ScanState | undefined) ?? idleScan();
}
