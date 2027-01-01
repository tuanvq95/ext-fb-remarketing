import type { Campaign, Contact, Customer, SendSession, SendState, SendStatus } from '../types';
import { canOpen } from './campaignService';
import { customerKey } from './customerService';

export const RESULT_LABELS: Record<string, string> = {
  SENT: 'Đã gửi',
  FAILED: 'Lỗi',
  SKIPPED: 'Bỏ qua',
  RESTRICTED: 'Bị chặn',
  UNKNOWN: 'Không rõ',
  SENDING: 'Đang gửi',
};

export type LiveCampaign = Omit<Campaign, 'status'> & { status: SendStatus | 'DRAFT' };

const sum = (counts: object) => Object.values(counts).reduce((a: number, b) => a + Number(b), 0);

/** Chiến dịch đang chạy thì lấy trạng thái và số đếm trong phiên. */
export const liveCampaigns = (campaigns: Campaign[], state: SendState | null): LiveCampaign[] =>
  campaigns.map((c) => {
    const live = state?.runId === c.id ? state : null;
    const counts = live?.counts ?? c.counts;
    return {
      ...c,
      // Ghi đang chạy mà không còn phiên là đã bị ngắt giữa chừng.
      status: live?.status ?? (c.status === 'RUNNING' ? 'ENDED' : c.status),
      counts,
      failedKeys: live?.failed ?? c.failedKeys,
      total: Math.max(c.total ?? 0, sum(counts)),
    };
  });

/** Một lần chạy: chiến dịch, hoặc phiên quét và phiên của bản cũ. */
export interface HistoryRun {
  id: string;
  name: string;
  templateName: string;
  status: SendStatus;
  counts: Campaign['counts'];
  /** Chưa xử lý. */
  left: number;
  startedAt: number;
  scan: boolean;
}

export function listRuns(
  campaigns: Campaign[],
  sessions: SendSession[],
  state: SendState | null,
): HistoryRun[] {
  const runs: HistoryRun[] = [];
  for (const c of liveCampaigns(campaigns, state)) {
    if (c.status === 'DRAFT') continue;
    const { id, name, status, counts, startedAt } = c;
    const templateName = c.template?.name ?? '';
    const left = c.total - sum(counts);
    runs.push({ id, name, templateName, status, counts, left, startedAt, scan: false });
  }
  const known = new Set(campaigns.map((c) => c.id));
  for (const s of sessions) {
    if (known.has(s.runId)) continue;
    const { runId: id, templateName, status, counts, startedAt } = s;
    const scan = templateName === 'Chỉ quét';
    runs.push({ id, name: templateName, templateName, status, counts, left: 0, startedAt, scan });
  }
  return runs.sort((a, b) => b.startedAt - a.startedAt);
}

/** Kết quả gửi cho một khách trong một lần chạy. */
export interface HistoryRow {
  key: string;
  name: string;
  runId: string;
  campaign: string;
  templateName: string;
  status: string;
  at: number;
  error: string;
  /** Mở được Inbox của khách bằng địa chỉ. */
  canOpen: boolean;
}

/** Mới nhất trước. customers phải kèm contactHistory. */
export function historyRows(customers: Customer[], runs: HistoryRun[]): HistoryRow[] {
  const byId = new Map(runs.map((run) => [run.id, run]));
  const row = (c: Customer, h: Contact): HistoryRow => ({
    key: customerKey(c),
    name: c.name || c.psid || c.threadId,
    runId: h.campaignId,
    campaign: byId.get(h.campaignId)?.name ?? 'Chiến dịch đã xoá',
    templateName: byId.get(h.campaignId)?.templateName ?? '',
    status: h.status,
    at: h.at,
    error: h.error ?? '',
    canOpen: canOpen(c),
  });
  return customers
    .flatMap((c) => c.contactHistory.map((h) => row(c, h)))
    .sort((a, b) => b.at - a.at);
}

export interface HistoryFilter {
  text: string;
  /** Rỗng là tất cả. */
  status: string;
  runId: string;
}

export const NO_HISTORY_FILTER: HistoryFilter = { text: '', status: '', runId: '' };

/** Tìm theo tên khách, chiến dịch, template hoặc lý do lỗi. */
export function filterHistory(rows: HistoryRow[], f: HistoryFilter): HistoryRow[] {
  const text = f.text.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!f.runId || r.runId === f.runId) &&
      (!f.status || r.status === f.status) &&
      (!text ||
        [r.name, r.campaign, r.templateName, r.error].some((v) => v.toLowerCase().includes(text))),
  );
}
