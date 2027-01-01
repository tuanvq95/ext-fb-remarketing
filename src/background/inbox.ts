import { exclusion, RECEIVED } from '../services/campaignService';
import { customerKey, safeAvatar } from '../services/customerService';
import { sentHashes } from '../services/duplicates';
import { linkInbox } from '../services/inboxMatch';
import { nextAllowed, nextSendAt } from '../services/schedule';
import { render } from '../services/templateService';
import {
  contactItem,
  CUSTOMERS_KEY,
  customersLock,
  getCustomers,
  getHistory,
  historyKey,
  removeHistory,
  toStored,
} from '../storage/customers';
import * as store from '../storage/sendState';
import { SCAN_DONE_KEY } from '../storage/sendState';
import { getSettings } from '../storage/settings';
import { writeStorage } from '../storage/write';
import type { Customer, SendState, TemplateSnapshot } from '../types';
import { ACTIVE, archive, assertNoCooldown, contact, end, setState } from './session';

const MAX_ERROR_STREAK = 3;
const MAX_RESTRICTED_STREAK = 5;
const MAX_RECENT = 20;

export interface Run {
  runId: string;
  runner: string;
}

/** Việc gửi cho một khách, trang Inbox thực hiện. */
export interface Target {
  pageId: string;
  threadId: string;
  name: string;
  text: string;
  /** ID các ảnh. */
  images: string[];
}

export const targetOf = (customer: Customer, template: TemplateSnapshot): Target => ({
  pageId: customer.pageId,
  threadId: customer.threadId,
  name: customer.name,
  text: render(template.content, customer).text,
  images: template.images,
});

export type Claim =
  | { action: 'deliver'; target: Target }
  | { action: 'next'; known: boolean }
  /** Ngoài khung giờ gửi: chờ tới nextAt rồi hỏi lại. */
  | { action: 'wait' }
  | { action: 'stop'; reason: string };

export type Outcome = 'SENT' | 'FAILED' | 'UNKNOWN' | 'SKIPPED' | 'RESTRICTED';

export interface Report extends Run {
  outcome: Outcome;
  error?: string;
  /** Chắc chắn chưa bấm gửi: gỡ khỏi sổ đã gửi. */
  notSent?: boolean;
  /** Gặp cảnh báo của Meta. */
  warning?: boolean;
}

const counterOf = {
  SENT: 'sent',
  FAILED: 'failed',
  UNKNOWN: 'unknown',
  SKIPPED: 'skipped',
  RESTRICTED: 'restricted',
} as const;

/** Quét danh sách Inbox để lưu khách, không gửi. */
export async function startScan(
  { pageId, fullScan }: { pageId: string; fullScan: boolean },
  tabId: number,
): Promise<Run> {
  if (!pageId) throw new Error('Không xác định được Page: nhập Page ID trong tab Cài đặt');
  const run = { runId: crypto.randomUUID(), runner: crypto.randomUUID() };
  const idle = store.idleSend();
  await begin({
    ...idle,
    ...run,
    status: 'RUNNING',
    scanOnly: true,
    fullScan,
    tabId,
    pageId,
    template: { ...idle.template, name: 'Chỉ quét' },
    startedAt: Date.now(),
  });
  return run;
}

/** Kiểm tra và ghi trong cùng một lượt khoá nên hai lần bấm không tạo hai phiên. */
export async function begin(next: SendState): Promise<void> {
  const started = await setState(null, (s) => (ACTIVE.includes(s.status) ? null : next));
  if (!started) throw new Error('Đang có phiên chạy, hãy Kết thúc hoặc Reset trước');
}

/**
 * Khách đang gửi dở (tải lại trang, đóng tab). Chưa tới bước bấm gửi thì trả về đầu hàng đợi;
 * đã tới thì không biết kết quả nên không gửi lại.
 */
async function abandonCurrent(state: SendState): Promise<void> {
  const key = state.current;
  if (!key) return;
  if (state.step === 'OPENING') {
    await setState(state.runId, (s) => ({
      current: null,
      step: null,
      ...(s.phase === 'URL'
        ? { queue: [key, ...s.queue] }
        : { targets: [key, ...(s.targets ?? [])] }),
    }));
    return;
  }
  await customersLock(async () => {
    const last = (await getHistory(key)).at(-1);
    if (last?.status !== 'SENDING') return;
    await writeStorage(await contactItem(key, { ...last, status: 'UNKNOWN' }));
  });
  await setState(state.runId, (s) => ({
    current: null,
    step: null,
    counts: { ...s.counts, unknown: s.counts.unknown + 1 },
  }));
}

export async function resume(tabId: number): Promise<Run> {
  const state = await store.getSendState();
  if (state.status !== 'PAUSED') throw new Error('Không có phiên nào đang tạm dừng');
  if (!state.scanOnly) await assertNoCooldown();
  await abandonCurrent(state);
  const runner = crypto.randomUUID();
  // Tính lại khung giờ: người dùng có thể vừa đổi cài đặt.
  const nextAt = state.scanOnly ? 0 : nextAllowed(Date.now(), (await getSettings()).send);
  const resumed = await setState(state.runId, (s) =>
    s.status === 'PAUSED'
      ? {
          status: 'RUNNING',
          tabId,
          runner,
          nextAt,
          message: '',
          errorStreak: 0,
          urlStreak: 0,
          restrictedStreak: 0,
          recent: [],
          // Dò danh sách thì phải mở lại từ đầu danh sách.
          loaded: s.scanOnly || s.phase === 'URL',
          openedAt: 0,
          // Chạy lại từ đầu danh sách: phần vừa quét đã thành khách quen, không được dừng ở đó.
          fullScan: true,
        }
      : null,
  );
  if (!resumed) throw new Error('Phiên vừa được tiếp tục ở nơi khác');
  return { runId: state.runId, runner };
}

/** Phiên gửi của bản 0.1.0 (có ghi kênh gửi) không chạy tiếp được: đóng lại. */
export async function closeOldSession(): Promise<void> {
  const stored = await chrome.storage.local.get(store.SEND_KEY);
  const raw = stored[store.SEND_KEY] as Record<string, unknown> | undefined;
  if (!raw || raw.scanOnly || (!('channel' in raw) && Array.isArray(raw.queue))) return;
  const state = await store.getSendState();
  if (!ACTIVE.includes(state.status)) return;
  await abandonCurrent(state);
  await end();
}

/** Chrome vừa mở lại: trang cũ không còn chạy. */
export async function pauseAfterRestart(): Promise<void> {
  await setState(null, (s) =>
    s.status === 'RUNNING'
      ? { status: 'PAUSED', message: 'Chrome đã khởi động lại, bấm Tiếp tục để chạy tiếp' }
      : null,
  );
}

/** Trang chạy vòng lặp bị tải lại hoặc đóng: tạm dừng, chờ người dùng bấm Tiếp tục. */
export async function tabGone(tabId: number): Promise<null> {
  await setState(null, (s) =>
    s.status === 'RUNNING' && s.tabId === tabId
      ? { status: 'PAUSED', message: 'Trang Inbox đã đóng hoặc tải lại, bấm Tiếp tục để chạy tiếp' }
      : null,
  );
  return null;
}

export async function halt({ runId, reason }: { runId: string; reason: string }): Promise<null> {
  await setState(runId, (s) =>
    s.status === 'RUNNING' ? { status: 'PAUSED', message: reason } : null,
  );
  return null;
}

export interface ClaimInput extends Run {
  threadId: string;
  name: string;
  /** Giờ tin cuối hiện trên dòng (ms). */
  lastAt?: number | null;
  avatarUrl?: string;
}

/** Lưu khách của một dòng trong danh sách Inbox và cho biết có gửi hay không. */
export async function claim(input: ClaimInput): Promise<Claim> {
  const { runId, runner, threadId, name } = input;
  const state = await store.getSendState();
  if (state.runId !== runId || state.runner !== runner || state.status !== 'RUNNING') {
    return { action: 'stop', reason: '' };
  }
  if (state.current) return { action: 'stop', reason: 'Khách trước chưa có kết quả' };
  const settings = await getSettings();
  const guard = await store.getGuard();
  if (!state.scanOnly && guard.count >= settings.send.dailyLimit) {
    const reason = `Đã đủ ${settings.send.dailyLimit} khách hôm nay, hãy Tiếp tục vào ngày mai`;
    await halt({ runId, reason });
    return { action: 'stop', reason };
  }

  const at = Date.now();
  // Lướt qua nhiều khách đã nhận có thể kéo dài quá giờ đóng.
  const allowedAt = state.scanOnly ? at : nextAllowed(at, settings.send);
  if (allowedAt > at) {
    await setState(runId, () => ({ nextAt: allowedAt }));
    return { action: 'wait' };
  }
  return customersLock(async (): Promise<Claim> => {
    const { pageId, template } = state;
    const row = {
      pageId,
      threadId,
      name,
      lastAt: input.lastAt ?? null,
      avatarUrl: safeAvatar(input.avatarUrl),
    };
    const linked = linkInbox(await getCustomers(), row, at);
    const { customers, customer, known, mergedKey } = linked;
    const key = customerKey(customer);
    // Đang gửi theo danh sách: người ngoài danh sách không được lưu, ghi lịch sử hay đếm.
    // Khách chọn theo khoá Inbox cũ vẫn tính sau khi gộp vào khách API.
    const isTarget = (t: string) => t === key || t === mergedKey;
    if (state.targets && !state.targets.some(isTarget)) return { action: 'next', known };
    const targets = state.targets?.filter((t) => !isTarget(t)) ?? null;
    const items: Record<string, unknown> = linked.changed
      ? { [CUSTOMERS_KEY]: toStored(customers) }
      : {};
    if (mergedKey) {
      // Chuyển lịch sử sang khách API trước, các bước sau ghi tiếp vào đó.
      const history = [...(await getHistory(mergedKey)), ...(await getHistory(key))];
      await writeStorage({ [historyKey(key)]: history.sort((a, b) => a.at - b.at) });
      await removeHistory([mergedKey]);
    }
    const count = (patch: Partial<SendState>) => setState(runId, () => patch).then(() => undefined);

    if (state.scanOnly) {
      await writeStorage(items);
      // Ở chế độ chỉ quét, skipped là số hội thoại đã đi qua.
      await count({ counts: { ...state.counts, skipped: state.counts.skipped + 1 } });
      return { action: 'next', known };
    }

    const received = sentHashes(customer, customers, await store.getLedger());
    const reason =
      exclusion(customer, template, received) || (state.skipNext ? 'Người dùng bỏ qua' : '');
    if (reason) {
      // Đã nhận rồi thì không ghi thêm lịch sử mỗi lần đi ngang qua.
      if (reason !== RECEIVED) {
        Object.assign(items, await contactItem(key, contact(runId, 'SKIPPED', at, reason)));
      }
      await writeStorage(items);
      await count({
        targets,
        skipNext: false,
        counts: { ...state.counts, skipped: state.counts.skipped + 1 },
      });
      return { action: 'next', known };
    }

    await writeStorage(items);
    await count({ current: key, targets, threadId, step: 'OPENING', openedAt: at });
    return { action: 'deliver', target: { ...targetOf(customer, template), name } };
  });
}

export async function report(input: Report): Promise<null> {
  const { runId, runner, outcome, error, notSent, warning } = input;
  const state = await store.getSendState();
  const key = state.current;
  if (state.runId !== runId || state.runner !== runner || !key) return null;
  const settings = await getSettings();

  await customersLock(async () => {
    const last = (await getHistory(key)).at(-1);
    const sending = last?.status === 'SENDING' && last.campaignId === runId;
    const entry = contact(runId, outcome, sending ? last.at : Date.now(), error);
    const items: Record<string, unknown> = await contactItem(key, entry);
    // Sổ chỉ được ghi từ bước SENDING.
    if (notSent && state.step === 'SENDING') {
      const ledger = await store.getLedger();
      ledger[key] = (ledger[key] ?? []).filter((h) => h !== state.template.hash);
      items[store.LEDGER_KEY] = ledger;
    }
    if (warning) {
      const guard = await store.getGuard();
      items[store.GUARD_KEY] = {
        ...guard,
        cooldownUntil: Date.now() + settings.send.cooldownMin * 60_000,
      };
    }
    await writeStorage(items);
  });

  const now = Date.now();
  await setState(runId, (s) => {
    const failed = outcome === 'FAILED' || outcome === 'UNKNOWN';
    const passed = outcome === 'SENT' || outcome === 'SKIPPED';
    const errorStreak = passed ? 0 : s.errorStreak + (failed ? 1 : 0);
    const restrictedStreak = outcome === 'RESTRICTED' ? s.restrictedStreak + 1 : 0;
    let stop = warning ? `Meta cảnh báo, đã dừng: ${error ?? ''}` : '';
    if (!stop && errorStreak >= MAX_ERROR_STREAK) {
      stop = 'Lỗi liên tiếp, hãy kiểm tra trước khi tiếp tục';
    }
    if (!stop && restrictedStreak >= MAX_RESTRICTED_STREAK) {
      stop = `${restrictedStreak} khách liên tiếp không nhập được tin, hãy mở thử một khách để xem lý do`;
    }
    const inBatch = s.inBatch + 1;
    const batchDone = inBatch >= settings.send.batchLimit;
    // Khách cuối thì xong luôn, không nghỉ nữa.
    const more = s.queue.length > 0 || Boolean(s.targets?.length);
    return {
      current: null,
      step: null,
      counts: { ...s.counts, [counterOf[outcome]]: s.counts[counterOf[outcome]] + 1 },
      failed: outcome === 'FAILED' && notSent ? [...s.failed, key] : s.failed,
      errorStreak,
      restrictedStreak,
      recent: [...s.recent, now].slice(-MAX_RECENT),
      inBatch: batchDone ? 0 : inBatch,
      nextAt: more ? nextSendAt(s.openedAt || now, now, batchDone, settings.send) : 0,
      status: stop && s.status === 'RUNNING' ? 'PAUSED' : s.status,
      message: stop || (batchDone && more ? 'Đang nghỉ giữa phiên' : ''),
    };
  });
  const final = await store.getSendState();
  if (final.runId === runId && final.status === 'ENDED') await archive(final);
  return null;
}

/** Xong phiên: hết hàng đợi, hoặc đã cuộn hết danh sách. */
export async function finish({ runId, runner }: Run): Promise<null> {
  const before = await store.getSendState();
  if (before.runId !== runId || before.runner !== runner) return null;
  const left = before.targets ?? [];
  const done = await setState(runId, (s) =>
    s.runner === runner && s.status === 'RUNNING'
      ? {
          status: 'DONE',
          targets: null,
          counts: { ...s.counts, skipped: s.counts.skipped + left.length },
          message: left.length ? `Không tìm thấy ${left.length} khách trong danh sách Inbox` : '',
        }
      : null,
  );
  if (!done) return null;
  if (left.length) {
    const entry = contact(runId, 'SKIPPED', Date.now(), 'Không tìm thấy trong danh sách Inbox');
    await customersLock(async () => {
      const items = await Promise.all(left.map((key) => contactItem(key, entry)));
      await writeStorage(Object.assign({}, ...items) as Record<string, unknown>);
    });
  }
  const state = await store.getSendState();
  await archive(state);
  if (state.scanOnly) {
    const stored = await chrome.storage.local.get(SCAN_DONE_KEY);
    await writeStorage({
      [SCAN_DONE_KEY]: { ...(stored[SCAN_DONE_KEY] as object), [state.pageId]: Date.now() },
    });
  }
  return null;
}
