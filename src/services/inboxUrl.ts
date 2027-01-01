const ID = /^\d{1,30}$/;

const BASE = 'https://business.facebook.com/latest/inbox/all/';

/** Địa chỉ mở thẳng một hội thoại; rỗng nếu Page ID hoặc ID hội thoại sai dạng. */
export function inboxUrl(pageId: string, threadId: string): string {
  if (!ID.test(pageId) || !ID.test(threadId)) return '';
  const params = { asset_id: pageId, mailbox_id: pageId, selected_item_id: threadId };
  return `${BASE}?${new URLSearchParams({ ...params, thread_type: 'FB_MESSAGE' })}`;
}

/** Địa chỉ danh sách hội thoại của Page. */
export const inboxListUrl = (pageId: string) =>
  `${BASE}?${new URLSearchParams({ asset_id: pageId, mailbox_id: pageId })}`;
