import { customerKey, upsertCustomers } from '../services/customerService';
import { linkHasThread, sentHashes } from '../services/duplicates';
import { contentHash, render, validateTemplate } from '../services/templateService';
import {
  contactItem,
  CUSTOMERS_KEY,
  customersLock,
  getCustomers,
  getHistory,
  toStored,
} from '../storage/customers';
import * as store from '../storage/sendState';
import { SCAN_DONE_KEY } from '../storage/sendState';
import { getSettings } from '../storage/settings';
import { writeStorage } from '../storage/write';
import type { Contact, Customer, SendResult, SendState } from '../types';
import { archive, setState } from './sender';

const MAX_ERROR_STREAK = 3;

export type Claim =
  | { action: 'send'; text: string }
  | { action: 'next'; known: boolean }
  | { action: 'stop'; reason: string };

export type Outcome = 'SENT' | 'FAILED' | 'UNKNOWN' | 'SKIPPED';

export interface Report {
  runId: string;
  runner: string;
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
} as const;
const ACTIVE = ['RUNNING', 'PAUSED'];

const contact = (runId: string, status: SendResult, at: number, error?: string): Contact => ({
  campaignId: runId,
  channel: 'INBOX',
  status,
  at,
  ...(error ? { error } : {}),
});

async function assertNoCooldown() {
  const { cooldownUntil } = await store.getGuard();
  if (cooldownUntil > Date.now()) {
    const until = new Date(cooldownUntil).toLocaleTimeString('vi-VN');
    throw new Error(`Đang chờ sau cảnh báo của Meta, thử lại sau ${until}`);
  }
}

export async function start(
  options: { templateId: string; pageId: string; scanOnly: boolean; keys?: string[] | null },
  tabId: number,
): Promise<{ runId: string; runner: string }> {
  const settings = await getSettings();
  if (settings.mode !== 'INBOX') throw new Error('Hãy chọn chế độ Inbox trong tab Cài đặt');
  if (!options.pageId) throw new Error('Không xác định được Page: nhập Page ID trong tab Cài đặt');
  const template = settings.templates.find((t) => t.id === options.templateId && t.enabled);
  if (!options.scanOnly) {
    if (!template) throw new Error('Template không tồn tại hoặc đang tắt');
    const invalid = validateTemplate(template.name, template.content);
    if (invalid) throw new Error(invalid);
    await assertNoCooldown();
  }

  const runId = crypto.randomUUID();
  const runner = crypto.randomUUID();
  const content = options.scanOnly ? '' : template!.content;
  const next: SendState = {
    ...store.idleSend(),
    channel: 'INBOX',
    scanOnly: options.scanOnly,
    targets: options.scanOnly || !options.keys?.length ? null : options.keys,
    tabId,
    runner,
    status: 'RUNNING',
    runId,
    pageId: options.pageId,
    template: {
      name: options.scanOnly ? 'Chỉ quét' : template!.name,
      content,
      hash: await contentHash(content),
    },
    startedAt: Date.now(),
  };
  // setState xếp hàng nên hai lần bấm Bắt đầu không tạo hai phiên.
  const started = await setState(null, (s) => (ACTIVE.includes(s.status) ? null : next));
  if (!started) throw new Error('Đang có phiên chạy, hãy Kết thúc hoặc Reset trước');
  return { runId, runner };
}

/** Khách đang gửi dở (tải lại trang, đóng tab): không biết kết quả nên không gửi lại. */
async function abandonCurrent(state: SendState): Promise<void> {
  const key = state.current;
  if (!key) return;
  await customersLock(async () => {
    const last = (await getHistory(key)).at(-1);
    if (last?.status !== 'SENDING') return;
    await writeStorage(await contactItem(key, { ...last, status: 'UNKNOWN' }));
  });
  await setState(state.runId, (s) => ({
    current: null,
    counts: { ...s.counts, unknown: s.counts.unknown + 1 },
  }));
}

export async function resume(tabId: number): Promise<{ runId: string; runner: string }> {
  const state = await store.getSendState();
  if (state.channel !== 'INBOX' || state.status !== 'PAUSED') {
    throw new Error('Không có phiên Inbox đang tạm dừng');
  }
  if (!state.scanOnly) await assertNoCooldown();
  await abandonCurrent(state);
  const runner = crypto.randomUUID();
  await setState(state.runId, (s) =>
    s.status === 'PAUSED'
      ? { status: 'RUNNING', tabId, runner, message: '', errorStreak: 0 }
      : null,
  );
  return { runId: state.runId, runner };
}

/** Trang chạy vòng lặp bị tải lại hoặc đóng: tạm dừng, chờ người dùng bấm Tiếp tục. */
export async function tabGone(tabId: number): Promise<null> {
  await setState(null, (s) =>
    s.channel === 'INBOX' && s.status === 'RUNNING' && s.tabId === tabId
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

/** Lưu khách, kiểm tra điều kiện và ghi sổ TRƯỚC khi trang được phép gửi. */
export async function claim(input: {
  runId: string;
  runner: string;
  threadId: string;
  name: string;
}): Promise<Claim> {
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
  return customersLock(async (): Promise<Claim> => {
    let customers = await getCustomers();
    const { pageId, template } = state;
    const matches = (c: Customer) =>
      c.pageId === pageId &&
      (c.threadId === threadId || linkHasThread(c.conversationLink, threadId));
    let customer = customers.find(matches);
    const known = Boolean(customer);
    if (!customer) {
      customer = {
        pageId,
        psid: '',
        threadId,
        conversationId: '',
        conversationLink: '',
        name,
        phone: '',
        address: '',
        note: '',
        lastInboundAt: null,
        conversationUpdatedAt: '',
        doNotContact: false,
        contactHistory: [],
        scannedAt: at,
        updatedAt: at,
      };
      customers = upsertCustomers(customers, [customer]);
    }
    const key = customerKey(customer);
    // Đang gửi theo danh sách: người ngoài danh sách không được lưu, ghi lịch sử hay đếm.
    if (state.targets && !state.targets.includes(key)) return { action: 'next', known };
    const items: Record<string, unknown> = known ? {} : { [CUSTOMERS_KEY]: toStored(customers) };
    const count = (patch: Partial<SendState>) => setState(runId, () => patch).then(() => undefined);

    if (state.scanOnly) {
      await writeStorage(items);
      // Ở chế độ chỉ quét, skipped là số hội thoại đã đi qua.
      await count({ counts: { ...state.counts, skipped: state.counts.skipped + 1 } });
      return { action: 'next', known };
    }

    const ledger = await store.getLedger();
    const { text, missing } = render(template.content, customer);
    let reason = '';
    if (customer.doNotContact) reason = 'Không liên hệ';
    else if (sentHashes(customer, customers, ledger).includes(template.hash)) {
      reason = 'Đã nhận nội dung này';
    } else if (state.skipNext) reason = 'Người dùng bỏ qua';
    else if (missing.length) reason = `Thiếu dữ liệu: ${missing.join(', ')}`;

    if (reason) {
      // Đã nhận rồi thì không ghi thêm lịch sử mỗi lần đi ngang qua.
      if (reason !== 'Đã nhận nội dung này') {
        Object.assign(items, await contactItem(key, contact(runId, 'SKIPPED', at, reason)));
      }
      await writeStorage(items);
      await count({
        targets: state.targets?.filter((t) => t !== key) ?? null,
        skipNext: false,
        counts: { ...state.counts, skipped: state.counts.skipped + 1 },
      });
      return { action: 'next', known };
    }

    Object.assign(items, await contactItem(key, contact(runId, 'SENDING', at)));
    items[store.LEDGER_KEY] = { ...ledger, [key]: [...(ledger[key] ?? []), template.hash] };
    items[store.GUARD_KEY] = { ...guard, count: guard.count + 1 };
    await writeStorage(items);
    await count({ current: key, targets: state.targets?.filter((t) => t !== key) ?? null });
    return { action: 'send', text };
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
    const entry = contact(runId, outcome, last?.at ?? Date.now(), error);
    const items: Record<string, unknown> = await contactItem(key, entry);
    if (notSent) {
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

  await setState(runId, (s) => {
    const errorStreak = outcome === 'SENT' || outcome === 'SKIPPED' ? 0 : s.errorStreak + 1;
    let stop = warning ? `Meta cảnh báo, đã dừng: ${error ?? ''}` : '';
    if (!stop && errorStreak >= MAX_ERROR_STREAK) {
      stop = 'Lỗi liên tiếp, hãy kiểm tra trước khi tiếp tục';
    }
    const inBatch = s.inBatch + 1;
    const batchDone = inBatch >= settings.send.batchLimit;
    const waitMs = batchDone
      ? settings.send.sessionBreakMin * 60_000
      : settings.send.delaySec * 1000;
    return {
      current: null,
      counts: { ...s.counts, [counterOf[outcome]]: s.counts[counterOf[outcome]] + 1 },
      errorStreak,
      inBatch: batchDone ? 0 : inBatch,
      nextAt: Date.now() + waitMs,
      status: stop && s.status === 'RUNNING' ? 'PAUSED' : s.status,
      message: stop || (batchDone ? 'Đang nghỉ giữa phiên' : ''),
    };
  });
  const final = await store.getSendState();
  if (final.runId === runId && final.status === 'ENDED') await archive(final);
  return null;
}

/** Đã cuộn hết danh sách. */
export async function finish({ runId, runner }: { runId: string; runner: string }): Promise<null> {
  const left = (await store.getSendState()).targets?.length ?? 0;
  const message = left ? `Không tìm thấy ${left} khách đã chọn trong danh sách Inbox` : '';
  const done = await setState(runId, (s) =>
    s.runner === runner && s.status === 'RUNNING' ? { status: 'DONE', message } : null,
  );
  if (!done) return null;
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
