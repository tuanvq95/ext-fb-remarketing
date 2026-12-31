import {
  createGraphClient,
  GraphError,
  INVALID_TOKEN_CODE,
  RATE_LIMIT_CODES,
} from '../api/metaApi';
import { customerKey } from '../services/customerService';
import { createSentIndex, sentHashes } from '../services/duplicates';
import { checkRecipient } from '../services/eligibility';
import { contentHash, validateTemplate } from '../services/templateService';
import { contactItem, customersLock, getCustomers, getHistory } from '../storage/customers';
import * as store from '../storage/sendState';
import { getSettings } from '../storage/settings';
import { createLock, writeStorage } from '../storage/write';
import type { Contact, Customer, SendCounts, SendResult, SendState } from '../types';
import { getPageToken, logout } from './connection';

export const ALARM = 'send';
const MAX_SESSIONS = 200;
const MAX_ERROR_STREAK = 3;
const POLICY_BLOCK_CODE = 368;
const OUTSIDE_WINDOW_SUBCODE = 2018278;
// Lỗi chỉ thuộc về người nhận này: bỏ qua, gửi người tiếp theo.
const RECIPIENT_CODES = new Set([100, 551]);

const stateLock = createLock();
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const ACTIVE = ['RUNNING', 'PAUSED'];
const resultKey: Record<Exclude<SendResult, 'SENDING'>, keyof SendCounts> = {
  SENT: 'sent',
  SKIPPED: 'skipped',
  RESTRICTED: 'restricted',
  FAILED: 'failed',
  UNKNOWN: 'unknown',
};

const save = (state: SendState) => writeStorage({ [store.SEND_KEY]: state });

/** Sửa trạng thái của đúng phiên; change trả về null nghĩa là giữ nguyên. */
export const setState = (
  runId: string | null,
  change: (s: SendState) => Partial<SendState> | null,
) =>
  stateLock(async () => {
    const state = await store.getSendState();
    if (runId !== null && state.runId !== runId) return false;
    const patch = change(state);
    if (!patch) return false;
    await save({ ...state, ...patch });
    return true;
  });

export async function archive(state: SendState): Promise<void> {
  const { runId, template, status, counts, startedAt } = state;
  const session = { runId, templateName: template.name, status, counts, startedAt };
  const sessions = (await store.getSessions()).filter((s) => s.runId !== runId);
  await writeStorage({
    [store.SESSIONS_KEY]: [{ ...session, endedAt: Date.now() }, ...sessions].slice(0, MAX_SESSIONS),
  });
}

async function pageCustomers(pageId: string): Promise<Customer[]> {
  return (await getCustomers()).filter((c) => c.pageId === pageId);
}

// ----- Điều khiển -----

interface StartOptions {
  templateId: string;
  keys: string[] | null;
}

const startLock = createLock();

/** Xếp hàng để bấm Bắt đầu hai lần không tạo hai phiên. */
export const start = (options: StartOptions) => startLock(() => startSession(options));

async function startSession({ templateId, keys }: StartOptions): Promise<null> {
  if (ACTIVE.includes((await store.getSendState()).status)) {
    throw new Error('Đang có phiên gửi, hãy Kết thúc hoặc Reset trước');
  }
  const settings = await getSettings();
  if (settings.mode !== 'API') throw new Error('Gửi ở chế độ Inbox chưa được hỗ trợ');
  if (!(await getPageToken())) throw new Error('Hãy đăng nhập và chọn Fanpage trong tab Cài đặt');
  const template = settings.templates.find((t) => t.id === templateId && t.enabled);
  if (!template) throw new Error('Template không tồn tại hoặc đang tắt');
  const invalid = validateTemplate(template.name, template.content);
  if (invalid) throw new Error(invalid);
  const { cooldownUntil } = await store.getGuard();
  if (cooldownUntil > Date.now()) {
    const until = new Date(cooldownUntil).toLocaleTimeString('vi-VN');
    throw new Error(`Đang chờ sau cảnh báo của Meta, thử lại sau ${until}`);
  }

  const { pageId } = settings.facebook;
  const hash = await contentHash(template.content);
  const ledger = await store.getLedger();
  const chosen = keys && new Set(keys);
  const everyone = await pageCustomers(pageId);
  const sentTo = createSentIndex(everyone, ledger);
  const queue = everyone
    .filter((c) => !chosen || chosen.has(customerKey(c)))
    .filter((c) => checkRecipient(c, template.content, hash, sentTo(c)).ok)
    // Người sắp hết cửa sổ 24 giờ được gửi trước.
    .sort((a, b) => (a.lastInboundAt ?? 0) - (b.lastInboundAt ?? 0))
    .map(customerKey);
  if (!queue.length) throw new Error('Không có khách nào đủ điều kiện nhận nội dung này');

  await stateLock(() =>
    save({
      ...store.idleSend(),
      status: 'RUNNING',
      runId: crypto.randomUUID(),
      pageId,
      template: { name: template.name, content: template.content, hash },
      queue,
      startedAt: Date.now(),
    }),
  );
  return run();
}

export async function pause(): Promise<null> {
  await setState(null, (s) => (s.status === 'RUNNING' ? { status: 'PAUSED' } : null));
  return null;
}

export async function resume(): Promise<null> {
  if (!(await getPageToken())) throw new Error('Hãy đăng nhập và chọn Fanpage trong tab Cài đặt');
  if ((await store.getGuard()).cooldownUntil > Date.now()) {
    throw new Error('Đang chờ sau cảnh báo của Meta, chưa thể tiếp tục');
  }
  await setState(null, (s) =>
    s.channel === 'API' && s.status === 'PAUSED'
      ? { status: 'RUNNING', message: '', errorStreak: 0 }
      : null,
  );
  return run();
}

/** Bỏ khách kế tiếp trong hàng đợi (khách đang gửi thì không chặn được). */
export async function skip(): Promise<null> {
  await setState(null, (s) => {
    if (!ACTIVE.includes(s.status)) return null;
    if (s.channel === 'INBOX') return { skipNext: true };
    if (!s.queue.length) return null;
    return { queue: s.queue.slice(1), counts: { ...s.counts, skipped: s.counts.skipped + 1 } };
  });
  return null;
}

export async function end(): Promise<null> {
  await stateLock(async () => {
    const state = await store.getSendState();
    if (!ACTIVE.includes(state.status)) return;
    const ended: SendState = { ...state, status: 'ENDED', queue: [], message: '' };
    await save(ended);
    await archive(ended);
  });
  return null;
}

export async function reset(): Promise<null> {
  await stateLock(async () => {
    const state = await store.getSendState();
    if (ACTIVE.includes(state.status)) await archive({ ...state, status: 'ENDED' });
    await save(store.idleSend());
  });
  return null;
}

// ----- Vòng gửi -----

async function run(): Promise<null> {
  await chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
  void kick();
  return null;
}

let active: Promise<void> | null = null;

export function kick(): Promise<void> {
  active ??= loop()
    .catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      await setState(null, (s) => (s.status === 'RUNNING' ? { status: 'PAUSED', message } : null));
    })
    .then(async () => {
      active = null;
      const { status, channel } = await store.getSendState();
      if (status === 'RUNNING' && channel === 'API') return kick();
      await chrome.alarms.clear(ALARM);
    });
  return active;
}

async function loop(): Promise<void> {
  for (;;) {
    const state = await store.getSendState();
    // Phiên Inbox do content script điều khiển.
    if (state.status !== 'RUNNING' || state.channel !== 'API') return;
    // current còn lại nghĩa là worker bị dừng giữa lúc gửi.
    if (state.current) await recover(state);
    else if (!state.queue.length) await finish(state.runId);
    else if (state.nextAt > Date.now()) await sleep(Math.min(1000, state.nextAt - Date.now()));
    else await sendNext(state);
  }
}

const finish = (runId: string) =>
  stateLock(async () => {
    const state = await store.getSendState();
    if (state.runId !== runId || state.status !== 'RUNNING' || state.current) return;
    const done: SendState = { ...state, status: 'DONE', message: '' };
    await save(done);
    await archive(done);
  });

/** Ghi kết quả; release = chắc chắn chưa gửi nên gỡ khỏi sổ. */
const record = (key: string, hash: string, contact: Contact, release: boolean) =>
  customersLock(async () => {
    const items: Record<string, unknown> = await contactItem(key, contact);
    if (release) {
      const ledger = await store.getLedger();
      ledger[key] = (ledger[key] ?? []).filter((h) => h !== hash);
      items[store.LEDGER_KEY] = ledger;
    }
    await writeStorage(items);
  });

const contactOf = (runId: string, status: SendResult, at: number, error?: string): Contact => ({
  campaignId: runId,
  channel: 'API',
  status,
  at,
  ...(error ? { error } : {}),
});

const counted = (s: SendState, result: Exclude<SendResult, 'SENDING'>): SendCounts => ({
  ...s.counts,
  [resultKey[result]]: s.counts[resultKey[result]] + 1,
});

async function recover({ runId, current, template }: SendState): Promise<void> {
  const key = current!;
  const sent = (await store.getLedger())[key]?.includes(template.hash);
  if (sent) {
    const contact = (await getHistory(key)).find(
      (h) => h.campaignId === runId && h.status === 'SENDING',
    );
    if (contact) await record(key, template.hash, { ...contact, status: 'UNKNOWN' }, false);
  }
  await setState(runId, (s) =>
    sent
      ? { current: null, counts: counted(s, 'UNKNOWN') }
      : { current: null, queue: [key, ...s.queue] },
  );
}

async function sendNext({ runId, pageId }: SendState): Promise<void> {
  const token = await getPageToken();
  const settings = await getSettings();
  const halt = (message: string) =>
    setState(runId, (s) => (s.status === 'RUNNING' ? { status: 'PAUSED', message } : null));

  if (!token || settings.facebook.pageId !== pageId || settings.mode !== 'API') {
    await halt('Đăng nhập, chọn đúng Fanpage và chế độ API rồi bấm Tiếp tục');
    return;
  }
  const guard = await store.getGuard();
  if (guard.count >= settings.send.dailyLimit) {
    await halt(`Đã đủ ${settings.send.dailyLimit} khách hôm nay, hãy Tiếp tục vào ngày mai`);
    return;
  }

  // Lấy khách ra khỏi hàng đợi.
  let key = '';
  let template!: SendState['template'];
  const taken = await setState(runId, (s) => {
    if (s.status !== 'RUNNING' || s.current || !s.queue.length) return null;
    key = s.queue[0]!;
    template = s.template;
    return { queue: s.queue.slice(1), current: key };
  });
  if (!taken) return;

  const at = Date.now();
  // Kiểm tra và ghi sổ TRƯỚC khi gửi. Ghi không được thì không gửi.
  const claim = await customersLock(async () => {
    const customers = await getCustomers();
    const customer = customers.find((c) => customerKey(c) === key);
    if (!customer) return null;
    const ledger = await store.getLedger();
    const verdict = checkRecipient(
      customer,
      template.content,
      template.hash,
      sentHashes(customer, customers, ledger),
      at,
    );
    const contact = verdict.ok
      ? contactOf(runId, 'SENDING', at)
      : contactOf(runId, verdict.result, at, verdict.reason);
    const items: Record<string, unknown> = await contactItem(key, contact);
    if (verdict.ok) {
      items[store.LEDGER_KEY] = { ...ledger, [key]: [...(ledger[key] ?? []), template.hash] };
      items[store.GUARD_KEY] = { ...guard, count: guard.count + 1 };
    }
    await writeStorage(items);
    return { customer, verdict };
  });

  if (!claim || !claim.verdict.ok) {
    const result = claim && !claim.verdict.ok ? claim.verdict.result : 'SKIPPED';
    await setState(runId, (s) => ({ current: null, counts: counted(s, result) }));
    return;
  }

  // Người dùng có thể vừa bấm Dừng, Kết thúc hoặc Reset.
  const latest = await store.getSendState();
  if (latest.runId !== runId || latest.status !== 'RUNNING') {
    await record(
      key,
      template.hash,
      contactOf(runId, 'SKIPPED', at, 'Đã dừng trước khi gửi'),
      true,
    );
    await setState(runId, (s) => ({
      current: null,
      queue: s.status === 'ENDED' ? [] : [key, ...s.queue],
    }));
    return;
  }

  let result: Exclude<SendResult, 'SENDING'> = 'SENT';
  let release = false;
  let requeue = false;
  let stop = '';
  let cooldown = false;
  let message = '';
  try {
    await createGraphClient({ token }).sendText(pageId, claim.customer.psid, claim.verdict.text);
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
    const graph = error instanceof GraphError ? error : null;
    // Không có phản hồi rõ ràng (mạng, timeout, 5xx): có thể Meta đã nhận tin.
    if (!graph?.status || graph.status >= 500) {
      result = 'UNKNOWN';
    } else {
      release = true;
      result = 'FAILED';
      if (graph.code === INVALID_TOKEN_CODE) {
        await logout();
        requeue = true;
        stop = 'Phiên đăng nhập hết hạn, đăng nhập lại rồi bấm Tiếp tục';
      } else if (graph.code === POLICY_BLOCK_CODE || RATE_LIMIT_CODES.has(graph.code ?? 0)) {
        requeue = true;
        cooldown = true;
        stop = `Meta chặn hoặc giới hạn gửi: ${message}`;
      } else if (graph.subcode === OUTSIDE_WINDOW_SUBCODE) {
        result = 'RESTRICTED';
      } else if (!RECIPIENT_CODES.has(graph.code ?? 0)) {
        stop = `Meta từ chối, đã dừng để kiểm tra: ${message}`;
      }
    }
  }

  await record(key, template.hash, contactOf(runId, result, at, message), release);
  if (cooldown) {
    const current = await store.getGuard();
    const cooldownUntil = Date.now() + settings.send.cooldownMin * 60_000;
    await writeStorage({ [store.GUARD_KEY]: { ...current, cooldownUntil } });
  }

  await setState(runId, (s) => {
    const errorStreak = result === 'SENT' ? 0 : s.errorStreak + 1;
    if (!stop && errorStreak >= MAX_ERROR_STREAK)
      stop = 'Lỗi liên tiếp, hãy kiểm tra trước khi tiếp tục';
    const inBatch = s.inBatch + 1;
    const batchDone = inBatch >= settings.send.batchLimit;
    const waitMs = batchDone
      ? settings.send.sessionBreakMin * 60_000
      : settings.send.delaySec * 1000;
    return {
      current: null,
      queue: requeue && s.status !== 'ENDED' ? [key, ...s.queue] : s.queue,
      counts: requeue ? s.counts : counted(s, result),
      errorStreak,
      inBatch: batchDone ? 0 : inBatch,
      nextAt: Date.now() + waitMs,
      status: stop && s.status === 'RUNNING' ? 'PAUSED' : s.status,
      message: stop || (batchDone && s.queue.length ? 'Đang nghỉ giữa phiên' : ''),
    };
  });
  // Phiên đã Kết thúc trong lúc gửi: cập nhật tổng kết.
  const final = await store.getSendState();
  if (final.runId === runId && final.status === 'ENDED') await archive(final);
}
