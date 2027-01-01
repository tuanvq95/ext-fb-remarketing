import type { InboxCheck } from '../../background/inboxLink';
import type { request as send } from '../../components/request';
import { getSettings } from '../../storage/settings';
import type { UrlStatus } from '../../types';
import { headerShows, headerTexts, query, waitFor } from './dom';
import { threadIdFrom, withDefaults } from './selectors';

const LOAD_TIMEOUT = 20_000;

/** Đang mở đúng Page, đúng hội thoại và đúng tên khách. */
export const isOpen = ({ pageId, threadId, name }: InboxCheck, header: string) =>
  new URL(location.href).searchParams.get('asset_id') === pageId &&
  threadIdFrom(location.href) === threadId &&
  headerShows(query(document, header), name);

/** Chờ trang vừa mở bằng URL hiện đúng khách; null là trang không còn ở Inbox (mất đăng nhập). */
export async function waitOpen(check: InboxCheck, header: string): Promise<UrlStatus | null> {
  if (await waitFor(() => isOpen(check, header), LOAD_TIMEOUT)) return 'valid';
  if (!location.pathname.includes('/inbox')) return null;
  const el = query(document, header);
  const onThread = threadIdFrom(location.href) === check.threadId;
  return onThread && el !== null && headerTexts(el).length > 0 ? 'mismatch' : 'invalid';
}

/** Trang mở bằng nút Mở Inbox có đúng hội thoại của khách không. */
export async function verifyInbox(check: InboxCheck, request: typeof send) {
  const { header } = withDefaults((await getSettings()).inbox.selectors);
  const status = await waitOpen(check, header);
  // Trang đăng nhập: chưa kết luận, lần tải sau sẽ kiểm tra lại.
  if (status) await request('inbox.checked', status);
}
