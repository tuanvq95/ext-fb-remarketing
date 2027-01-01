import { changeCampaigns } from '../storage/campaigns';
import * as store from '../storage/sendState';
import { createLock, writeStorage } from '../storage/write';
import type { Contact, SendResult, SendState } from '../types';

export const MAX_SESSIONS = 200;
export const ACTIVE = ['RUNNING', 'PAUSED'];

const stateLock = createLock();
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

export const contact = (
  runId: string,
  status: SendResult,
  at: number,
  error?: string,
): Contact => ({
  campaignId: runId,
  channel: 'INBOX',
  status,
  at,
  ...(error ? { error } : {}),
});

export async function assertNoCooldown(): Promise<void> {
  const { cooldownUntil } = await store.getGuard();
  if (cooldownUntil > Date.now()) {
    const until = new Date(cooldownUntil).toLocaleTimeString('vi-VN');
    throw new Error(`Đang chờ sau cảnh báo của Meta, thử lại sau ${until}`);
  }
}

export async function archive(state: SendState): Promise<void> {
  const { runId, template, status, counts, startedAt } = state;
  const session = { runId, templateName: template.name, status, counts, startedAt };
  const sessions = (await store.getSessions()).filter((s) => s.runId !== runId);
  await writeStorage({
    [store.SESSIONS_KEY]: [{ ...session, endedAt: Date.now() }, ...sessions].slice(0, MAX_SESSIONS),
  });
  const ended = {
    status: status === 'DONE' ? ('DONE' as const) : ('ENDED' as const),
    counts,
    failedKeys: state.failed,
    endedAt: Date.now(),
  };
  await changeCampaigns((all) => all.map((c) => (c.id === runId ? { ...c, ...ended } : c)));
}

export async function pause(): Promise<null> {
  await setState(null, (s) => (s.status === 'RUNNING' ? { status: 'PAUSED' } : null));
  return null;
}

/** Bỏ khách kế tiếp (khách đang gửi thì không chặn được). */
export async function skip(): Promise<null> {
  await setState(null, (s) => (ACTIVE.includes(s.status) ? { skipNext: true } : null));
  return null;
}

export async function end(): Promise<null> {
  await stateLock(async () => {
    const state = await store.getSendState();
    if (!ACTIVE.includes(state.status)) return;
    const ended: SendState = { ...state, status: 'ENDED', message: '' };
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
