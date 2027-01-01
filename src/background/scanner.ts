import { createGraphClient, GraphError, INVALID_TOKEN_CODE, isTransient } from '../api/metaApi';
import { customerKey, newCustomer, upsertCustomers } from '../services/customerService';
import { extractAddress } from '../services/address';
import { isOptOut } from '../services/optOut';
import { extractPhone } from '../services/phone';
import { CUSTOMERS_KEY, customersLock, getCustomers, toStored } from '../storage/customers';
import { getSettings } from '../storage/settings';
import { getScanState, getSynced, idleScan, SCAN_KEY, SYNCED_KEY } from '../storage/scanState';
import { createLock, writeStorage } from '../storage/write';
import type { Customer, ScanState, ScanStats } from '../types';
import { getPageToken, login, logout, selectPage } from './connection';

export const ALARM = 'scan';
const DELAY_MS = 600;
const PAGE_SIZE = '25';
const FLUSH_EVERY = 10;
/** Trừ hao giờ máy lệch với giờ Facebook. */
const CLOCK_MARGIN_MS = 10 * 60_000;

interface Conversation {
  id: string;
  link?: string;
  updated_time: string;
  participants?: { data?: { id: string; name?: string }[] };
}
interface Message {
  from?: { id: string };
  message?: string;
  created_time: string;
}
type Graph = ReturnType<typeof createGraphClient>;

const stateLock = createLock();

const emptyStats = (): ScanStats => ({ total: 0, added: 0, updated: 0, unchanged: 0, failed: 0 });
const addStats = (a: ScanStats, b: ScanStats): ScanStats => ({
  total: a.total + b.total,
  added: a.added + b.added,
  updated: a.updated + b.updated,
  unchanged: a.unchanged + b.unchanged,
  failed: a.failed + b.failed,
});

/** Đổi trạng thái; change trả về null nghĩa là giữ nguyên. */
const setState = (change: (state: ScanState) => Partial<ScanState> | null) =>
  stateLock(async () => {
    const state = await getScanState();
    const patch = change(state);
    if (patch) await writeStorage({ [SCAN_KEY]: { ...state, ...patch } });
  });

/** full = false: dừng khi gặp phần đã xử lý ở lần quét trọn vẹn gần nhất. */
export async function start(full = false): Promise<null> {
  const { facebook } = await getSettings();
  if (!(await getPageToken())) throw new Error('Hãy đăng nhập và chọn Fanpage trong tab Cài đặt');
  const until = full ? 0 : ((await getSynced())[facebook.pageId] ?? 0);
  await setState((state) => {
    if (state.status === 'RUNNING') throw new Error('Đang quét rồi');
    return {
      ...idleScan(),
      status: 'RUNNING',
      runId: crypto.randomUUID(),
      pageId: facebook.pageId,
      startedAt: Date.now(),
      until,
    };
  });
  return run();
}

export async function pause(): Promise<null> {
  await setState((s) => (s.status === 'RUNNING' ? { status: 'PAUSED' } : null));
  return null;
}

export async function resume(): Promise<null> {
  if (!(await getPageToken())) throw new Error('Hãy đăng nhập và chọn Fanpage trong tab Cài đặt');
  await setState((s) => (s.status === 'PAUSED' ? { status: 'RUNNING', message: '' } : null));
  return run();
}

export async function cancel(): Promise<null> {
  await setState((s) =>
    s.status === 'RUNNING' || s.status === 'PAUSED' ? { status: 'CANCELLED' } : null,
  );
  return null;
}

/** Gọi một lần khi mở trình duyệt. Không đăng nhập ngầm được thì báo, không thử lại. */
export async function autoSync(): Promise<void> {
  const { customers, facebook } = await getSettings();
  if (!customers.autoSync || !facebook.pageId) return;
  const { status } = await getScanState();
  if (status === 'RUNNING' || status === 'PAUSED') return;
  try {
    // Token mất khi đóng Chrome nên phải lấy lại.
    if (!(await getPageToken())) {
      await login(false);
      await selectPage(facebook.pageId);
    }
    await start();
  } catch {
    await setState(() => ({
      message: 'Chưa tự đồng bộ được: hãy đăng nhập trong tab Cài đặt rồi bấm Quét',
    }));
  }
}

async function run(): Promise<null> {
  await chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
  void kick();
  return null;
}

let active: Promise<void> | null = null;

/** Chạy vòng quét nếu trạng thái là RUNNING và chưa có vòng nào đang chạy. */
export function kick(): Promise<void> {
  active ??= loop().then(async () => {
    active = null;
    // Người dùng có thể bấm Tiếp tục đúng lúc vòng cũ đang thoát.
    if ((await getScanState()).status === 'RUNNING') return kick();
    await chrome.alarms.clear(ALARM);
  });
  return active;
}

const pauseWith = (runId: string, message: string) =>
  setState((s) =>
    s.runId === runId && s.status === 'RUNNING' ? { status: 'PAUSED', message } : null,
  );

async function loop(): Promise<void> {
  for (;;) {
    const state = await getScanState();
    if (state.status !== 'RUNNING') return;
    try {
      await scanPage(state);
    } catch (error) {
      let message = error instanceof Error ? error.message : String(error);
      if (error instanceof GraphError && error.code === INVALID_TOKEN_CODE) {
        await logout();
        message = 'Phiên đăng nhập hết hạn, hãy đăng nhập lại rồi bấm Tiếp tục';
      }
      await pauseWith(state.runId, message);
    }
  }
}

async function scanPage({ runId, pageId, next, done, until }: ScanState): Promise<void> {
  const token = await getPageToken();
  if (!token || (await getSettings()).facebook.pageId !== pageId) {
    return pauseWith(runId, 'Đăng nhập và chọn lại đúng Fanpage rồi bấm Tiếp tục');
  }
  const graph = createGraphClient({ token, delayMs: DELAY_MS });
  const page = await graph.page<Conversation>(
    `${pageId}/conversations`,
    { platform: 'messenger', fields: 'id,link,updated_time,participants', limit: PAGE_SIZE },
    next,
  );
  const known = new Map((await getCustomers()).map((c) => [customerKey(c), c]));

  const caughtUp =
    until > 0 &&
    page.data.length > 0 &&
    page.data.every(
      (c) =>
        Date.parse(c.updated_time) < until - CLOCK_MARGIN_MS &&
        known.get(keyOf(pageId, c))?.conversationUpdatedAt === c.updated_time,
    );
  const last = caughtUp || !page.next;

  let found: Customer[] = [];
  let handled: string[] = [];
  let stats = emptyStats();

  // Ghi khách và checkpoint trong cùng một lần: worker bị dừng thì cả hai cùng chưa đổi.
  const flush = (pageFinished: boolean) =>
    customersLock(() =>
      stateLock(async () => {
        const current = await getScanState();
        const items: Record<string, unknown> = {};
        if (found.length) {
          items[CUSTOMERS_KEY] = toStored(upsertCustomers(await getCustomers(), found));
        }
        if (current.runId === runId) {
          const finished = pageFinished && last;
          // Hội thoại lỗi vẫn cho lập mốc, vì có hội thoại luôn lỗi: muốn đọc lại thì quét toàn bộ.
          if (finished && current.status !== 'CANCELLED') {
            items[SYNCED_KEY] = { ...(await getSynced()), [pageId]: current.startedAt };
          }
          items[SCAN_KEY] = {
            ...current,
            stats: addStats(current.stats, stats),
            next: pageFinished ? page.next : current.next,
            done: pageFinished ? [] : [...current.done, ...handled],
            status: finished && current.status !== 'CANCELLED' ? 'DONE' : current.status,
          };
        }
        await writeStorage(items);
        found = [];
        handled = [];
        stats = emptyStats();
      }),
    );

  for (const conversation of page.data) {
    if (done.includes(conversation.id)) continue;
    const current = await getScanState();
    if (current.runId !== runId || current.status !== 'RUNNING') return flush(false);
    try {
      const result = await readConversation(graph, pageId, conversation, known);
      if (result.customer) found.push(result.customer);
      stats[result.outcome]++;
    } catch (error) {
      // Lỗi tạm thời hoặc token hỏng thì dừng để thử lại, không bỏ qua khách.
      if (
        !(error instanceof GraphError) ||
        error.code === INVALID_TOKEN_CODE ||
        isTransient(error)
      ) {
        await flush(false);
        throw error;
      }
      stats.failed++;
    }
    stats.total++;
    handled.push(conversation.id);
    if (handled.length >= FLUSH_EVERY) await flush(false);
  }
  await flush(true);
}

const personOf = (pageId: string, c: Conversation) =>
  c.participants?.data?.find((p) => p.id !== pageId);

const keyOf = (pageId: string, c: Conversation) =>
  customerKey({ pageId, psid: personOf(pageId, c)?.id ?? '', threadId: '' });

async function readConversation(
  graph: Graph,
  pageId: string,
  conversation: Conversation,
  known: Map<string, Customer>,
): Promise<{ outcome: 'added' | 'updated' | 'unchanged' | 'failed'; customer?: Customer }> {
  const person = personOf(pageId, conversation);
  if (!person) return { outcome: 'failed' };
  const existing = known.get(keyOf(pageId, conversation));
  if (existing?.conversationUpdatedAt === conversation.updated_time) {
    return { outcome: 'unchanged' };
  }

  const detail = await graph.get<{ messages?: { data?: Message[] } }>(conversation.id, {
    fields: 'messages.limit(20){from,message,created_time}',
  });
  // Chỉ xét tin của khách để không lấy nhầm hotline của shop.
  const inbound = (detail.messages?.data ?? [])
    .filter((m) => m.from?.id === person.id)
    .sort((a, b) => Date.parse(b.created_time) - Date.parse(a.created_time));
  const now = Date.now();
  // Chỉ xét tin mới hơn lần quét trước, để việc người dùng bỏ đánh dấu không bị ghi đè lại.
  const optOut = inbound.find(
    (m) => Date.parse(m.created_time) > (existing?.lastInboundAt ?? 0) && isOptOut(m.message),
  );
  return {
    outcome: existing ? 'updated' : 'added',
    customer: {
      ...newCustomer(pageId, now),
      psid: person.id,
      conversationId: conversation.id,
      conversationLink: conversation.link ?? '',
      name: person.name ?? '',
      phone: inbound.map((m) => extractPhone(m.message)).find(Boolean) ?? '',
      address: inbound.map((m) => extractAddress(m.message)).find(Boolean) ?? '',
      note: optOut ? `Tự đánh dấu Không liên hệ, khách nhắn: ${optOut.message?.slice(0, 100)}` : '',
      lastInboundAt: inbound[0] ? Date.parse(inbound[0].created_time) : null,
      conversationUpdatedAt: conversation.updated_time,
      doNotContact: Boolean(optOut),
    },
  };
}
