import { threadIdFrom } from '../content/inbox/selectors';
import { canOpen, createFinder, exclusion, RECEIVED } from '../services/campaignService';
import { customerKey } from '../services/customerService';
import { createSentIndex } from '../services/duplicates';
import { inboxListUrl, inboxUrl } from '../services/inboxUrl';
import { nextAllowed } from '../services/schedule';
import {
  contactItem,
  CUSTOMERS_KEY,
  customersLock,
  getCustomers,
  toStored,
} from '../storage/customers';
import * as store from '../storage/sendState';
import { getSettings } from '../storage/settings';
import { writeStorage } from '../storage/write';
import type { SendState, UrlStatus } from '../types';
import { finish, halt, targetOf, type Run, type Target } from './inbox';
import { contact, setState } from './session';

export const ALARM = 'campaign';
/** Hết chừng này khách liên tiếp không mở được bằng URL thì chuyển hẳn sang danh sách. */
const MAX_URL_STREAK = 5;
const LOAD_LIMIT_MS = 60_000;
const IDLE_LIMIT_MS = 30_000;
const STEP_LIMIT_MS = 15 * 60_000;
/** Mở trong khung giờ thì được gửi trễ hơn giờ đóng chừng này. */
const WINDOW_GRACE_MS = 5 * 60_000;

export type Next =
  | { action: 'stop' }
  /** Chưa tới giờ: chờ tới nextAt rồi hỏi lại. */
  | { action: 'wait' }
  /** Tab đang được chuyển sang trang khác. */
  | { action: 'leave' }
  /** Dò danh sách Inbox. */
  | { action: 'list' }
  | { action: 'deliver'; target: Target };

const isLive = (s: SendState, { runId, runner }: Run) =>
  s.runId === runId && s.runner === runner && s.status === 'RUNNING';

const isInbox = (href: string) =>
  URL.canParse(href) && new URL(href).pathname.includes('/latest/inbox');

const shows = (href: string, pageId: string, threadId: string) =>
  isInbox(href) &&
  new URL(href).searchParams.get('asset_id') === pageId &&
  threadIdFrom(href) === threadId;

/** Ghi trạng thái trước rồi mới chuyển trang; runner mới làm vòng lặp ở trang cũ dừng. */
async function navigate(state: SendState, url: string, patch: Partial<SendState>): Promise<Next> {
  const moved = await setState(state.runId, (s) =>
    isLive(s, state)
      ? { ...patch, runner: crypto.randomUUID(), loaded: false, openedAt: Date.now() }
      : null,
  );
  if (!moved) return { action: 'stop' };
  try {
    await chrome.tabs.update(state.tabId!, { url });
  } catch {
    await halt({ runId: state.runId, reason: 'Tab của chiến dịch không còn, bấm Tiếp tục' });
  }
  return { action: 'leave' };
}

const advance = (input: Run & { href: string }): Promise<Next> =>
  customersLock(async (): Promise<Next> => {
    const state = await store.getSendState();
    if (!isLive(state, input) || state.scanOnly || state.step === 'SENDING') {
      return { action: 'stop' };
    }
    const { runId, pageId, template } = state;
    const all = await getCustomers();
    const find = createFinder(all.filter((c) => c.pageId === pageId));
    if (state.phase === 'LIST') {
      if (state.loaded) return { action: 'list' };
      return navigate(state, inboxListUrl(pageId), {});
    }
    if (state.current) {
      const customer = find(state.current);
      if (customer) return { action: 'deliver', target: targetOf(customer, template) };
    }

    const received = createSentIndex(all, await store.getLedger());
    const queue = [...state.queue];
    const targets = [...(state.targets ?? [])];
    const items: Record<string, unknown> = {};
    const now = Date.now();
    let { skipNext } = state;
    // Khách đang mở dở mà vừa bị xoá thì tính là bỏ qua.
    let skipped = state.current ? 1 : 0;
    let chosen;
    while (queue.length && !chosen) {
      const key = queue[0]!;
      const customer = find(key);
      let reason = customer
        ? exclusion(customer, template, received(customer))
        : 'Khách đã bị xoá khỏi danh sách';
      if (!reason && skipNext) {
        reason = 'Người dùng bỏ qua';
        skipNext = false;
      }
      if (customer && !reason && canOpen(customer)) {
        chosen = customer;
        break;
      }
      queue.shift();
      if (!reason) targets.push(customerKey(customer!));
      else {
        skipped += 1;
        // Đã nhận hoặc đã xoá thì không ghi thêm lịch sử.
        if (customer && reason !== RECEIVED) {
          const own = customerKey(customer);
          Object.assign(items, await contactItem(own, contact(runId, 'SKIPPED', now, reason)));
        }
      }
    }
    if (Object.keys(items).length) await writeStorage(items);
    const progress = (s: SendState): Partial<SendState> => ({
      queue,
      targets,
      skipNext,
      current: null,
      step: null,
      counts: { ...s.counts, skipped: s.counts.skipped + skipped },
    });
    if (!(await setState(runId, (s) => (isLive(s, input) ? progress(s) : null)))) {
      return { action: 'stop' };
    }

    if (!chosen && !targets.length) return { action: 'stop' };

    // Chỉ xét giới hạn khi thật sự còn người phải gửi.
    const { send } = await getSettings();
    if ((await store.getGuard()).count >= send.dailyLimit) {
      const reason = `Đã đủ ${send.dailyLimit} khách hôm nay, hãy Tiếp tục vào ngày mai`;
      await halt({ runId, reason });
      return { action: 'stop' };
    }
    const allowedAt = nextAllowed(Math.max(now, state.nextAt), send);
    if (allowedAt > now) {
      await setState(runId, () => ({ nextAt: allowedAt }));
      return { action: 'wait' };
    }

    if (!chosen) return navigate(state, inboxListUrl(pageId), { phase: 'LIST' });

    const { threadId } = chosen;
    const opening: Partial<SendState> = {
      queue: queue.slice(1),
      current: customerKey(chosen),
      threadId,
      step: 'OPENING',
    };
    if (!shows(input.href, pageId, threadId)) {
      return navigate(state, inboxUrl(pageId, threadId), opening);
    }
    // Khách đang mở sẵn: không tải lại trang.
    const opened = await setState(runId, (s) =>
      isLive(s, input) ? { ...opening, loaded: true, openedAt: now } : null,
    );
    return opened ? { action: 'deliver', target: targetOf(chosen, template) } : { action: 'stop' };
  });

/** Việc kế tiếp của trang đang chạy chiến dịch; hết việc thì đóng chiến dịch. */
export async function next(input: Run & { href: string }): Promise<Next> {
  const result = await advance(input);
  if (result.action !== 'stop') return result;
  const s = await store.getSendState();
  const empty = s.phase === 'URL' && !s.queue.length && !s.targets?.length && !s.current;
  // finish dùng cùng khoá với advance nên gọi sau.
  if (!s.scanOnly && empty && isLive(s, input)) await finish(input);
  return result;
}

/**
 * Trang trong tab chiến dịch vừa tải xong. Đúng trang do extension mở, hoặc tải lại khi chưa bấm
 * gửi, thì nhận tiếp việc; còn lại là người dùng tự chuyển trang nên tạm dừng.
 */
export async function pageLoaded(tabId: number, href: string): Promise<Run | null> {
  const runner = crypto.randomUUID();
  let runId = '';
  await setState(null, (s) => {
    if (s.status !== 'RUNNING' || s.tabId !== tabId) return null;
    const ours = !s.loaded && isInbox(href);
    const again = s.step === 'OPENING' && s.phase === 'URL' && threadIdFrom(href) === s.threadId;
    if (!s.scanOnly && s.step !== 'SENDING' && (ours || (again && isInbox(href)))) {
      runId = s.runId;
      return { runner, loaded: true };
    }
    const message =
      !s.loaded && !isInbox(href)
        ? 'Không vào được Inbox, hãy kiểm tra đăng nhập Facebook rồi bấm Tiếp tục'
        : 'Trang Inbox đã đóng hoặc tải lại, bấm Tiếp tục để chạy tiếp';
    return { status: 'PAUSED', message };
  });
  return runId ? { runId, runner } : null;
}

const setUrlStatus = (key: string, urlStatus: UrlStatus) =>
  customersLock(async () => {
    const all = await getCustomers();
    if (all.find((c) => customerKey(c) === key)?.urlStatus === urlStatus) return;
    const changed = all.map((c) => (customerKey(c) === key ? { ...c, urlStatus } : c));
    await writeStorage({ [CUSTOMERS_KEY]: toStored(changed) });
  });

/** URL không mở được đúng khách: để dành tìm trong danh sách Inbox. */
export async function unopened({ status, ...run }: Run & { status: UrlStatus }): Promise<null> {
  const state = await store.getSendState();
  const key = state.current;
  if (!isLive(state, run) || state.step !== 'OPENING' || !key) return null;
  await setUrlStatus(key, status);
  await setState(run.runId, (s) => {
    if (!isLive(s, run) || s.current !== key) return null;
    const urlStreak = s.urlStreak + 1;
    const giveUp = urlStreak >= MAX_URL_STREAK;
    return {
      current: null,
      step: null,
      urlStreak,
      targets: [...(s.targets ?? []), key, ...(giveUp ? s.queue : [])],
      queue: giveUp ? [] : s.queue,
    };
  });
  return null;
}

export type Commit =
  /** Đã ghi sổ: trang được bấm gửi đúng một lần. */
  | { action: 'send' }
  /** Không được gửi nữa: dọn ô soạn. */
  | { action: 'drop'; reason: string }
  | { action: 'stop' };

/** Kiểm tra lần cuối và ghi sổ TRƯỚC khi trang được phép bấm gửi. */
export const commit = (run: Run): Promise<Commit> =>
  customersLock(async (): Promise<Commit> => {
    const state = await store.getSendState();
    const key = state.current;
    if (!isLive(state, run) || state.step !== 'OPENING' || !key) return { action: 'stop' };
    const all = await getCustomers();
    const customer = all.find((c) => customerKey(c) === key);
    if (!customer) return { action: 'drop', reason: 'Khách đã bị xoá khỏi danh sách' };
    const ledger = await store.getLedger();
    if (customer.doNotContact) return { action: 'drop', reason: 'Không liên hệ' };
    if (createSentIndex(all, ledger)(customer).includes(state.template.hash)) {
      return { action: 'drop', reason: RECEIVED };
    }
    const now = Date.now();
    const { send } = await getSettings();
    if (nextAllowed(now, send) > now && now - state.openedAt > WINDOW_GRACE_MS) {
      await halt({ runId: run.runId, reason: 'Đã hết khung giờ gửi, hãy Tiếp tục khi tới giờ' });
      return { action: 'stop' };
    }

    // Đổi bước trước: worker dừng ở giữa thì khách này là "không rõ", không bị gửi lại.
    const going = await setState(run.runId, (s) =>
      isLive(s, run) && s.step === 'OPENING' ? { step: 'SENDING' } : null,
    );
    if (!going) return { action: 'stop' };
    try {
      const guard = await store.getGuard();
      const items: Record<string, unknown> = {
        ...(await contactItem(key, contact(run.runId, 'SENDING', now))),
        [store.LEDGER_KEY]: { ...ledger, [key]: [...(ledger[key] ?? []), state.template.hash] },
        [store.GUARD_KEY]: { ...guard, count: guard.count + 1 },
      };
      if (state.phase === 'URL' && customer.urlStatus !== 'valid') {
        const changed = all.map((c) =>
          c === customer ? { ...c, urlStatus: 'valid' as const } : c,
        );
        items[CUSTOMERS_KEY] = toStored(changed);
      }
      await writeStorage(items);
    } catch (error) {
      // Chưa ghi được sổ thì trang không được bấm gửi.
      await setState(run.runId, () => ({ step: 'OPENING' }));
      throw error;
    }
    await setState(run.runId, () => ({ urlStreak: 0 }));
    return { action: 'send' };
  });

/** Alarm ngắn nhất là 30 giây, chỉ dùng để phát hiện trang không còn chạy. */
export const startWatchdog = () => void chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });

export async function watch(): Promise<void> {
  const s = await store.getSendState();
  if (s.status !== 'RUNNING' || s.scanOnly) {
    await chrome.alarms.clear(ALARM);
    return;
  }
  const { runId } = s;
  const now = Date.now();
  const since = now - s.openedAt;
  if (!s.loaded && s.openedAt) {
    if (since > LOAD_LIMIT_MS) {
      await halt({ runId, reason: 'Trang Inbox không tải được, hãy kiểm tra mạng' });
    }
  } else if (s.step) {
    if (since > STEP_LIMIT_MS) {
      await halt({ runId, reason: 'Trang Inbox không phản hồi, hãy kiểm tra rồi Tiếp tục' });
    }
  } else if (s.phase === 'URL' && now - s.nextAt > IDLE_LIMIT_MS) {
    // Tab chạy nền bị Chrome làm chậm hoặc đã dỡ trang: tự chuyển sang khách kế.
    await next({ runId, runner: s.runner, href: '' });
  }
}
