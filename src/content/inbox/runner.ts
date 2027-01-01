import type { Target } from '../../background/inbox';
import type { request as send } from '../../components/request';
import { customerKey } from '../../services/customerService';
import { dataUrlToBlob } from '../../services/imageFile';
import { getCustomers } from '../../storage/customers';
import { getImages } from '../../storage/images';
import { getSendState, SCAN_DONE_KEY } from '../../storage/sendState';
import { getSettings } from '../../storage/settings';
import type { SendConfig } from '../../types';
import { Composer, watchMessages } from './composer';
import {
  composerText,
  contentOf,
  fill,
  findWarning,
  headerShows,
  nameOf,
  openRow,
  query,
  queryAll,
  scrollContainer,
  sleep,
  squash,
  textOf,
  waitFor,
} from './dom';
import { pageIdFrom, rowId, threadIdFrom, withDefaults, type Selectors } from './selectors';
import { isOpen, waitOpen } from './verify';

const OPEN_TIMEOUT = 10_000;
const CONFIRM_TIMEOUT = 20_000;
const MANUAL_TIMEOUT = 10 * 60_000;
const KNOWN_STREAK_STOP = 30;
const PREVIEW_LENGTH = 30;
const NAME_TIMEOUT = 2000;
/** Danh sách đổi dòng rồi thì chờ thêm một nhịp cho các dòng dựng xong. */
const RENDER_MS = 300;
const SETTLE_MS = 1500;
/** Chờ tin cũ hiện ra để biết tin nào là tin vừa gửi. */
const MESSAGES_TIMEOUT = 5000;
const SEND_TIMEOUT = 5000;
/** Tin ngắn hơn có thể trùng ngẫu nhiên với tin cũ. */
const SAME_TEXT_LENGTH = 30;

export interface Run {
  runId: string;
  runner: string;
}

/** Lỗi làm dừng cả đợt. */
class Halt extends Error {}

const BUSY = 'Ô soạn đang có chữ hoặc ảnh: gửi hoặc xoá đi rồi bấm Tiếp tục';

function assertOnline() {
  if (!navigator.onLine) throw new Halt('Mất mạng: kiểm tra kết nối rồi bấm Tiếp tục');
}

/** Danh sách chỉ thuộc về Page đang mở: đổi Page thì khách đọc được là của Page khác. */
function assertPage(pageId: string) {
  if (pageIdFrom(location.href, pageId) !== pageId) {
    throw new Halt('Trang đang mở Page khác: mở lại Inbox đúng Page rồi bấm Tiếp tục');
  }
}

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
  const state = await current(run);
  if (!state) return;
  if (state.scanOnly) return walk(run, request);
  for (;;) {
    const thread = threadIdFrom(location.href);
    if (!(await pace(run))) return;
    const { inbox, send } = await getSettings();
    const selectors = withDefaults(inbox.selectors);
    // Người dùng đang dùng tab này thì không được chuyển trang của họ.
    if (threadIdFrom(location.href) !== thread) {
      throw new Halt('Bạn đã chuyển sang hội thoại khác, bấm Tiếp tục để chạy tiếp');
    }
    const composer = query(document, selectors.composer);
    if (composer && composerText(composer)) throw new Halt(BUSY);
    assertOnline();

    const step = await request('inbox.next', { ...run, href: location.href });
    if (step.action === 'stop' || step.action === 'leave') return;
    if (step.action === 'list') return walk(run, request);
    if (step.action === 'wait') continue;

    const status = await waitOpen(step.target, selectors.header);
    assertOnline();
    if (!status) throw new Halt('Đã mất đăng nhập Facebook: đăng nhập lại rồi bấm Tiếp tục');
    if (!(await current(run))) return;
    if (status === 'valid') await deliver(run, request, selectors, step.target, send);
    else if (!(await reportWarning(run, request))) {
      await request('inbox.unopened', { ...run, status });
    }
  }
}

/** Đi dọc danh sách hội thoại: quét khách, hoặc tìm các khách không mở được bằng URL. */
async function walk(run: Run, request: typeof send): Promise<void> {
  const settings = await getSettings();
  const selectors = withDefaults(settings.inbox.selectors);
  const { item, name } = selectors;

  const state = await current(run);
  if (!state) return;
  const stored = await chrome.storage.local.get(SCAN_DONE_KEY);
  const scannedBefore = Boolean(
    (stored[SCAN_DONE_KEY] as Record<string, number> | undefined)?.[state.pageId],
  );

  // ID đã xử lý trong phiên này; dòng không ghi ID thì nhớ theo nội dung để khỏi mở lại.
  const seen = new Set<string>();
  const opened = new WeakMap<Element, string>();
  let emptyScrolls = 0;
  let knownStreak = 0;

  // Gửi theo danh sách: chỉ mở dòng có ID hoặc tên trùng khách đã chọn.
  const nameKey = (text: string) => squash(text).toLowerCase();
  const targets = state.targets && new Set(state.targets);
  const chosen = targets && (await getCustomers()).filter((c) => targets.has(customerKey(c)));
  const wantedIds = new Set(chosen?.map((c) => c.threadId).filter(Boolean));
  const wantedNames = new Set(chosen?.map((c) => nameKey(c.name)).filter(Boolean));
  const isWanted = (el: HTMLElement) =>
    !chosen || wantedIds.has(rowId(el)) || wantedNames.has(nameKey(nameOf(query(el, name))));

  const rowsNow = () =>
    queryAll(item)
      .map((el) => rowId(el) || textOf(el))
      .join();

  for (;;) {
    const live = await current(run);
    if (!live) return;
    if (live.targets && !live.targets.length && !live.current) {
      await request('inbox.finish', run);
      return;
    }
    assertPage(state.pageId);
    // Trang vừa mở thì danh sách cần thời gian để hiện.
    await waitFor(() => queryAll(item).length > 0, OPEN_TIMEOUT);
    const items = queryAll(item);
    if (!items.length) throw new Halt('Không thấy danh sách hội thoại: giao diện có thể đã đổi');

    // Dòng đã hiện đoạn đầu của đúng nội dung này là đã nhận: khỏi mở lại.
    const alreadyShows = (el: HTMLElement) => {
      if (state.scanOnly) return false;
      const who = nameOf(query(el, name));
      const message = squash(state.template.content.replaceAll('{{customerName}}', who));
      // Link ở đầu tin không đủ phân biệt hai nội dung khác nhau: để sổ đã gửi quyết định.
      if (message.startsWith('http')) return false;
      const preview = message.slice(0, PREVIEW_LENGTH);
      return preview.length === PREVIEW_LENGTH && contentOf(el).includes(preview);
    };

    const next = items.find((el) => {
      const id = rowId(el);
      if (id ? seen.has(id) : opened.get(el) === textOf(el)) return false;
      return isWanted(el) && !alreadyShows(el);
    });

    if (!next) {
      if (emptyScrolls >= settings.inbox.maxEmptyScrolls) {
        await request('inbox.finish', run);
        return;
      }
      const shown = rowsNow();
      const container = scrollContainer(items[0]!);
      const top = container?.scrollTop;
      if (container) container.scrollTop += Math.max(100, container.clientHeight * 0.8);
      else items.at(-1)!.scrollIntoView({ block: 'end' });
      // Chỉ đếm khi đã ở đáy: còn cuộn được nghĩa là chưa hết danh sách.
      emptyScrolls = container && container.scrollTop !== top ? 0 : emptyScrolls + 1;
      // Danh sách chỉ dựng phần đang thấy: dòng đổi là đã tải xong, khỏi chờ hết thời gian.
      if (await waitFor(() => rowsNow() !== shown, settings.inbox.scrollWaitSec * 1000)) {
        await sleep(RENDER_MS);
      }
      continue;
    }

    // Đọc hết dữ liệu của dòng trước khi chờ: danh sách dùng lại phần tử cho khách khác.
    let threadId = rowId(next);
    const customerName = nameOf(query(next, name));
    const seconds = Number(query(next, '[data-utime]')?.getAttribute('data-utime'));
    const lastAt = seconds > 0 ? Math.round(seconds * 1000) : null;
    const avatarUrl = query(next, 'img')?.getAttribute('src') ?? '';
    if (!customerName) {
      if (await waitFor(() => nameOf(query(next, name)) !== '', NAME_TIMEOUT)) continue;
      throw new Halt('Không đọc được tên khách: chọn lại phần tử tên');
    }
    opened.set(next, textOf(next));

    // Dòng đã ghi ID thì hỏi trước, chỉ mở khi cần gửi (tránh đánh dấu đã đọc).
    let opening = threadId === '';
    if (opening) threadId = await open(next, selectors, customerName, '');
    if (seen.has(threadId)) continue;
    seen.add(threadId);
    emptyScrolls = 0;

    // Chờ khung giờ gửi hoặc mốc nghỉ chưa hết.
    if (!(await pace(run))) return;
    assertOnline();
    assertPage(state.pageId);
    const row = { threadId, name: customerName, lastAt, avatarUrl };
    const ask = () => request('inbox.claim', { ...run, ...row });
    let claim = await ask();
    while (claim.action === 'wait') {
      if (!(await pace(run))) return;
      claim = await ask();
    }
    if (claim.action === 'stop') return;
    if (claim.action === 'next') {
      knownStreak = claim.known ? knownStreak + 1 : 0;
      if (state.scanOnly && !state.fullScan && scannedBefore && knownStreak >= KNOWN_STREAK_STOP) {
        await request('inbox.finish', run);
        return;
      }
      continue;
    }
    knownStreak = 0;
    if (!opening) {
      // Danh sách có thể đã đổi trong lúc nghỉ: tìm lại dòng theo ID.
      const line = queryAll(item).find((el) => rowId(el) === threadId);
      opening = line !== undefined && (await tryOpen(line, selectors, customerName, threadId));
    }
    if (opening) await deliver(run, request, selectors, claim.target, settings.send);
    else if (!(await reportWarning(run, request))) {
      const error = 'Không mở được đúng hội thoại trong danh sách Inbox';
      await request('inbox.report', { ...run, outcome: 'FAILED', error, notSent: true });
    }
    if (!(await pace(run))) return;
  }
}

/** Mở hội thoại của một dòng; false nếu không hiện đúng khách. */
async function tryOpen(
  el: HTMLElement,
  selectors: Required<Selectors>,
  customerName: string,
  expectedId: string,
): Promise<boolean> {
  const before = threadIdFrom(location.href);
  openRow(el, selectors.name);
  let waited = 0;
  return waitFor(() => {
    const id = threadIdFrom(location.href);
    waited += 200;
    // Dòng đang mở sẵn thì ID không đổi: chờ một nhịp rồi chấp nhận.
    const arrived = expectedId
      ? id === expectedId
      : id !== '' && (id !== before || waited > SETTLE_MS);
    return arrived && headerShows(query(document, selectors.header), customerName);
  }, OPEN_TIMEOUT);
}

/** Mở một dòng không ghi ID để biết ID hội thoại. */
async function open(...args: Parameters<typeof tryOpen>): Promise<string> {
  if (!(await tryOpen(...args))) throw new Halt(`Không xác minh được hội thoại của "${args[2]}"`);
  return threadIdFrom(location.href);
}

/** Trang đang hiện cảnh báo của Meta: báo lại để dừng cả chiến dịch. Chỉ gọi khi chưa bấm gửi. */
async function reportWarning(run: Run, request: typeof send): Promise<boolean> {
  const error = findWarning();
  if (!error) return false;
  const outcome = 'FAILED' as const;
  await request('inbox.report', { ...run, outcome, error, notSent: true, warning: true });
  return true;
}

/**
 * Gửi cho khách đang mở. Dừng trước khi bấm gửi thì ném Halt mà không báo kết quả: khách vẫn ở
 * bước OPENING và được làm lại khi Tiếp tục.
 */
async function deliver(
  run: Run,
  request: typeof send,
  selectors: Required<Selectors>,
  target: Target,
  { autoSubmit }: SendConfig,
): Promise<void> {
  const { text, images } = target;
  const report = (
    outcome: 'FAILED' | 'SKIPPED' | 'RESTRICTED' | 'SENT' | 'UNKNOWN',
    error = '',
    notSent = false,
  ) => request('inbox.report', { ...run, outcome, error, notSent });
  const region = () => query(document, selectors.messages);

  const stored = getImages(images);
  await waitFor(
    () => query(document, selectors.composer) !== null && region() !== null,
    OPEN_TIMEOUT,
  );
  if (await reportWarning(run, request)) return;
  if (!region()) throw new Halt('Không thấy vùng tin nhắn: chọn lại phần tử trong tab Cài đặt');
  const input = query(document, selectors.composer);
  if (!input) {
    await report('RESTRICTED', 'Inbox không cho nhập tin cho khách này', true);
    return;
  }
  await waitFor(() => query(region()!, '[data-message-id]') !== null, MESSAGES_TIMEOUT);

  const composer = new Composer(input, selectors);
  // Nhân viên đang soạn dở: không ghi đè.
  if (composer.isBusy()) throw new Halt(BUSY);
  const wanted = squash(text);
  if (!images.length && wanted.length >= SAME_TEXT_LENGTH) {
    const old = [...(region()?.querySelectorAll('[data-message-id]') ?? [])];
    if (old.some((el) => contentOf(el).includes(wanted))) {
      await report('SKIPPED', 'Hội thoại đã có tin này', true);
      return;
    }
  }

  const clean = async () => {
    if (!(await composer.clean())) throw new Halt('Không dọn được ô soạn: xoá tay rồi Tiếp tục');
  };
  // Ảnh trước chữ sau: trang dựng lại ô soạn khi nhận ảnh.
  if (images.length) {
    if (!composer.area) throw new Halt('Không thấy nút đính kèm file: chọn lại phần tử');
    const data = await stored;
    if (images.some((id) => !data[id])) throw new Halt('Ảnh của chiến dịch không còn trong máy');
    const files = images.map(
      (id, i) => new File([dataUrlToBlob(data[id]!)], `anh-${i + 1}.jpg`, { type: 'image/jpeg' }),
    );
    if (!(await composer.attach(files))) {
      await clean();
      assertOnline();
      if (await reportWarning(run, request)) return;
      await report('FAILED', 'Không đính đủ ảnh', true);
      return;
    }
  }
  const full = () =>
    composerText(input) === wanted && (!images.length || composer.attached() === images.length);
  if (text && !(await fill(input, text))) {
    await clean();
    await report('FAILED', 'Không điền được nội dung vào ô soạn', true);
    return;
  }

  // Kiểm tra lần cuối ngay trước khi ghi sổ và bấm gửi.
  if (autoSubmit && !(await waitFor(() => composer.sendButton() !== null, SEND_TIMEOUT))) {
    await clean();
    throw new Halt('Không thấy nút gửi: chọn lại phần tử');
  }
  const ready = () => isOpen(target, selectors.header) && full();
  const moved = 'Hội thoại hoặc ô soạn đã đổi trước khi gửi, đã dừng';
  if (!ready()) {
    if (full()) await composer.clean();
    throw new Halt(moved);
  }
  if (!navigator.onLine || !(await current(run))) {
    await clean();
    assertOnline();
    return;
  }
  if (await reportWarning(run, request)) return;
  const arrived = watchMessages(selectors, text, images.length);
  const commit = await request('inbox.commit', run);
  if (commit.action !== 'send') {
    await clean();
    if (commit.action === 'drop') await report('SKIPPED', commit.reason, true);
    return;
  }

  // Từ đây khách đã vào sổ: chỉ gỡ ra khi chắc chắn chưa bấm gửi.
  if (autoSubmit) {
    const button = composer.sendButton();
    if (!ready() || !button) {
      await report('FAILED', moved, true);
      throw new Halt(moved);
    }
    button.click();
  }

  const confirmed = () => arrived() && composerText(input) === '' && composer.attached() <= 0;
  let sent = await waitFor(confirmed, autoSubmit ? CONFIRM_TIMEOUT : 0);
  // Tự bấm tay: chờ người dùng, nhưng Dừng hoặc Kết thúc phải có tác dụng ngay.
  const deadline = Date.now() + MANUAL_TIMEOUT;
  for (let waited = 0; !autoSubmit && !sent && waited < MANUAL_TIMEOUT; waited += 1000) {
    sent = await waitFor(confirmed, 1000);
    if (Date.now() >= deadline || !(await current(run))) break;
  }
  // Mọi thứ còn nguyên trong ô soạn khi extension không bấm gửi: chắc chắn chưa gửi.
  if (!autoSubmit && !sent && full()) {
    await clean();
    if (!arrived()) {
      await report('SKIPPED', 'Người dùng chưa bấm gửi', true);
      return;
    }
    sent = true;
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
