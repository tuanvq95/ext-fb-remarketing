import type { request as send } from '../../components/request';
import { customerKey } from '../../services/customerService';
import { getCustomers } from '../../storage/customers';
import { getSendState, SCAN_DONE_KEY } from '../../storage/sendState';
import { getSettings } from '../../storage/settings';
import {
  composerText,
  fill,
  findWarning,
  query,
  queryAll,
  scrollContainer,
  sleep,
  squash,
  textOf,
  waitFor,
} from './dom';
import { missingSelectors, threadIdFrom, type Selectors } from './selectors';

const OPEN_TIMEOUT = 10_000;
const CONFIRM_TIMEOUT = 20_000;
const MANUAL_TIMEOUT = 10 * 60_000;
const KNOWN_STREAK_STOP = 30;
const PREVIEW_LENGTH = 30;
const SETTLE_MS = 1500;

export interface Run {
  runId: string;
  runner: string;
}

/** Lỗi làm dừng cả đợt. */
class Halt extends Error {}

let active: Promise<void> = Promise.resolve();

/** Chạy vòng lặp; phiên mới chờ vòng cũ thoát hẳn để không có hai vòng cùng chạy. */
export function runInbox(run: Run, request: typeof send): Promise<void> {
  active = active.then(() =>
    loop(run, request).catch(async (error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      await request('inbox.halt', { runId: run.runId, reason }).catch(() => undefined);
    }),
  );
  return active;
}

async function current(run: Run) {
  const state = await getSendState();
  const mine = state.runId === run.runId && state.runner === run.runner;
  return mine && state.status === 'RUNNING' ? state : null;
}

async function loop(run: Run, request: typeof send): Promise<void> {
  const settings = await getSettings();
  const selectors = settings.inbox.selectors as Selectors;
  const missing = missingSelectors(selectors);
  if (missing.length) throw new Halt(`Chưa chọn phần tử: ${missing.join('; ')}`);
  const { item, name } = selectors as Required<Selectors>;

  const state = await current(run);
  if (!state) return;
  const stored = await chrome.storage.local.get(SCAN_DONE_KEY);
  const scannedBefore = Boolean(
    (stored[SCAN_DONE_KEY] as Record<string, number> | undefined)?.[state.pageId],
  );
  const savedThreads = new Set((await getCustomers()).map((c) => c.threadId).filter(Boolean));

  // ID đã xử lý trong phiên này; dòng đã mở để khỏi mở lại.
  const seen = new Set<string>();
  const opened = new WeakMap<Element, string>();
  let emptyScrolls = 0;
  let knownStreak = 0;

  // Gửi theo danh sách: chỉ mở dòng có tên trùng khách đã chọn.
  const targets = state.targets && new Set(state.targets);
  const wanted =
    targets &&
    new Set(
      (await getCustomers())
        .filter((c) => targets.has(customerKey(c)))
        .map((c) => c.name.trim().toLowerCase()),
    );

  for (;;) {
    let live = await current(run);
    if (!live) return;
    if (live.targets && !live.targets.length && !live.current) {
      await request('inbox.finish', run);
      return;
    }
    const items = queryAll(item);
    if (!items.length) throw new Halt('Không thấy danh sách hội thoại: giao diện có thể đã đổi');

    // Dòng đã hiện đoạn đầu của đúng nội dung này là đã nhận: khỏi mở lại.
    const alreadyShows = (el: HTMLElement) => {
      if (state.scanOnly) return false;
      const nameElement = query(el, name);
      const who = nameElement ? textOf(nameElement) : '';
      const message = squash(state.template.content.replaceAll('{{customerName}}', who));
      const preview = message.slice(0, PREVIEW_LENGTH);
      return preview.length === PREVIEW_LENGTH && squash(textOf(el)).includes(preview);
    };

    const next = items.find((el) => {
      if (opened.get(el) === textOf(el) || alreadyShows(el)) return false;
      const rowName = query(el, name);
      if (wanted && !wanted.has((rowName ? textOf(rowName) : '').toLowerCase())) return false;
      const id = threadIdFrom(el.querySelector('a[href]')?.getAttribute('href') ?? '');
      return !id || !seen.has(id);
    });

    if (!next) {
      if (emptyScrolls >= settings.inbox.maxEmptyScrolls) {
        await request('inbox.finish', run);
        return;
      }
      const container = scrollContainer(items[0]!);
      const top = container?.scrollTop;
      if (container) container.scrollTop += Math.max(100, container.clientHeight * 0.8);
      else items.at(-1)!.scrollIntoView({ block: 'end' });
      // Chỉ đếm khi đã ở đáy: còn cuộn được nghĩa là chưa hết danh sách.
      emptyScrolls = container && container.scrollTop !== top ? 0 : emptyScrolls + 1;
      await sleep(settings.inbox.scrollWaitSec * 1000);
      continue;
    }

    opened.set(next, textOf(next));
    const nameElement = query(next, name);
    const customerName = nameElement ? textOf(nameElement) : '';
    if (!customerName) throw new Halt('Không đọc được tên khách: chọn lại phần tử tên');

    let threadId = threadIdFrom(next.querySelector('a[href]')?.getAttribute('href') ?? '');
    // Chỉ quét và đã có ID trong liên kết thì không cần mở hội thoại (tránh đánh dấu đã đọc).
    if (!state.scanOnly || !threadId) {
      threadId = await open(next, selectors as Required<Selectors>, customerName, threadId);
    }
    if (seen.has(threadId)) continue;
    seen.add(threadId);
    emptyScrolls = 0;

    live = await current(run);
    if (!live) return;
    const claim = await request('inbox.claim', { ...run, threadId, name: customerName });
    if (claim.action === 'stop') return;
    if (claim.action === 'next') {
      knownStreak = claim.known || savedThreads.has(threadId) ? knownStreak + 1 : 0;
      if (state.scanOnly && scannedBefore && knownStreak >= KNOWN_STREAK_STOP) {
        await request('inbox.finish', run);
        return;
      }
      continue;
    }
    knownStreak = 0;
    await deliver(run, request, selectors as Required<Selectors>, {
      threadId,
      customerName,
      text: claim.text,
      autoSubmit: settings.send.autoSubmit,
    });
    if (!(await pace(run))) return;
  }
}

/** Mở hội thoại và xác minh đúng khách; trả về ID hội thoại. */
async function open(
  el: HTMLElement,
  selectors: Required<Selectors>,
  customerName: string,
  expectedId: string,
): Promise<string> {
  const before = threadIdFrom(location.href);
  (el.querySelector<HTMLElement>('a[href]') ?? el).click();
  let waited = 0;
  const matched = await waitFor(() => {
    const id = threadIdFrom(location.href);
    const header = query(document, selectors.header);
    waited += 200;
    // Dòng đang mở sẵn thì ID không đổi: chờ một nhịp rồi chấp nhận.
    const arrived = expectedId
      ? id === expectedId
      : id !== '' && (id !== before || waited > SETTLE_MS);
    return arrived && header !== null && squash(textOf(header)) === squash(customerName);
  }, OPEN_TIMEOUT);
  if (!matched) throw new Halt(`Không xác minh được hội thoại của "${customerName}"`);
  return threadIdFrom(location.href);
}

interface Delivery {
  threadId: string;
  customerName: string;
  text: string;
  autoSubmit: boolean;
}

async function deliver(
  run: Run,
  request: typeof send,
  selectors: Required<Selectors>,
  { threadId, customerName, text, autoSubmit }: Delivery,
): Promise<void> {
  const notSent = async (error: string, outcome: 'FAILED' | 'SKIPPED' = 'FAILED') => {
    await request('inbox.report', { ...run, outcome, error, notSent: true });
  };
  const onThread = () => {
    const header = query(document, selectors.header);
    return (
      threadIdFrom(location.href) === threadId &&
      header !== null &&
      squash(textOf(header)) === squash(customerName)
    );
  };
  const occurrences = () => {
    const area = query(document, selectors.messages);
    return area ? squash(textOf(area)).split(squash(text)).length - 1 : -1;
  };

  await waitFor(() => query(document, selectors.composer) !== null, OPEN_TIMEOUT);
  const composer = query(document, selectors.composer);
  if (!composer || occurrences() < 0) {
    await notSent('Không thấy ô soạn hoặc vùng tin nhắn');
    throw new Halt('Không thấy ô soạn hoặc vùng tin nhắn: chọn lại phần tử');
  }
  // Ô đang có chữ (nhân viên đang gõ dở): không ghi đè.
  if (composerText(composer)) {
    await notSent('Ô soạn đang có chữ', 'SKIPPED');
    throw new Halt('Ô soạn đang có chữ: xoá rồi bấm Tiếp tục');
  }
  const before = occurrences();
  if (!(await fill(composer, text))) {
    await notSent('Không dán được nội dung');
    throw new Halt('Không dán được nội dung vào ô soạn');
  }
  // Kiểm tra lần cuối ngay trước khi gửi.
  if (!(await current(run))) return notSent('Đã dừng trước khi gửi', 'SKIPPED');
  if (!onThread()) {
    await notSent('Hội thoại đã đổi trước khi gửi', 'SKIPPED');
    throw new Halt('Hội thoại đang mở đã đổi, đã dừng');
  }
  const warned = findWarning();
  if (warned) {
    await request('inbox.report', {
      ...run,
      outcome: 'FAILED',
      error: warned,
      notSent: true,
      warning: true,
    });
    return;
  }

  if (autoSubmit) {
    const button = query(document, selectors.send);
    if (!button) {
      await notSent('Không thấy nút gửi');
      throw new Halt('Không thấy nút gửi: chọn lại phần tử');
    }
    button.click();
  }

  const confirmed = () => occurrences() > before && composerText(composer) === '';
  let sent = await waitFor(confirmed, autoSubmit ? CONFIRM_TIMEOUT : 0);
  // Tự bấm tay: chờ người dùng, nhưng Dừng hoặc Kết thúc phải có tác dụng ngay.
  for (let waited = 0; !autoSubmit && !sent && waited < MANUAL_TIMEOUT; waited += 1000) {
    sent = await waitFor(confirmed, 1000);
    if (!(await current(run))) break;
  }
  // Nội dung vẫn nằm trong ô soạn khi chưa hề bấm gửi: chắc chắn chưa gửi.
  if (!autoSubmit && !sent && composerText(composer) === squash(text)) {
    return notSent('Người dùng chưa bấm gửi', 'SKIPPED');
  }
  const warning = findWarning();
  await request('inbox.report', {
    ...run,
    outcome: sent && !warning ? 'SENT' : 'UNKNOWN',
    error: warning || (sent ? '' : 'Không xác nhận được tin đã gửi'),
    warning: Boolean(warning),
  });
}

/** Nghỉ đến mốc nextAt; false nếu phiên đã dừng. */
async function pace(run: Run): Promise<boolean> {
  for (;;) {
    const state = await current(run);
    if (!state) return false;
    const left = state.nextAt - Date.now();
    if (left <= 0) return true;
    await sleep(Math.min(1000, left));
  }
}
