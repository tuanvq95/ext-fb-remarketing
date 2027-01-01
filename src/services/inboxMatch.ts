import type { Customer } from '../types';
import { customerKey, mergeCustomer, newCustomer } from './customerService';
import { linkHasThread } from './duplicates';

/** Hai nguồn ghi giờ tin cuối có thể lệch nhau chút ít. */
const TIME_TOLERANCE_MS = 60_000;

/** Một dòng trong danh sách Inbox. */
export interface InboxRow {
  pageId: string;
  threadId: string;
  name: string;
  /** Giờ tin cuối, của khách hoặc của Page (ms). */
  lastAt: number | null;
  avatarUrl: string;
}

export interface Linked {
  customers: Customer[];
  customer: Customer;
  /** Đã có ID này từ trước. */
  known: boolean;
  changed: boolean;
  /** Khoá của bản ghi Inbox vừa được gộp vào khách API. */
  mergedKey: string;
}

const plain = (name: string) => name.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
const sameName = (a: string, b: string) => plain(a) !== '' && plain(a) === plain(b);

/**
 * Tìm hoặc tạo khách cho một dòng Inbox. Khách API chưa có ID Inbox chỉ được ghép khi liên kết
 * của API chứa ID đó, hoặc khi đúng một khách trùng cả tên lẫn giờ tin cuối.
 */
export function linkInbox(customers: Customer[], row: InboxRow, now: number): Linked {
  const { pageId, threadId, name, lastAt, avatarUrl } = row;
  const inPage = customers.filter((c) => c.pageId === pageId);
  const own = inPage.filter((c) => c.threadId === threadId);
  const alone = own.find((c) => !c.psid);
  let owner = own.find((c) => c.psid);
  if (!owner) {
    const free = inPage.filter((c) => c.psid && !c.threadId);
    owner = free.find((c) => linkHasThread(c.conversationLink, threadId));
    if (!owner && lastAt !== null) {
      const matches = free.filter(
        (c) =>
          sameName(c.name, name) &&
          Math.abs(Date.parse(c.conversationUpdatedAt) - lastAt) <= TIME_TOLERANCE_MS,
      );
      if (matches.length === 1) owner = matches[0];
    }
  }

  const before = owner ?? alone;
  const updatedAt = lastAt === null ? '' : new Date(lastAt).toISOString();
  if (!before) {
    const customer: Customer = {
      ...newCustomer(pageId, now),
      threadId,
      name,
      avatarUrl,
      conversationUpdatedAt: updatedAt,
    };
    return {
      customers: [...customers, customer],
      customer,
      known: false,
      changed: true,
      mergedKey: '',
    };
  }

  const absorbed = owner && alone;
  const customer: Customer = {
    ...(absorbed ? mergeCustomer(before, alone) : before),
    threadId,
    name: before.name || name,
    avatarUrl: avatarUrl || before.avatarUrl,
    // Mốc của khách API dùng để quét bổ sung: không ghi đè bằng giờ đọc từ Inbox.
    conversationUpdatedAt: before.psid
      ? before.conversationUpdatedAt
      : updatedAt || before.conversationUpdatedAt,
  };
  const changed =
    Boolean(absorbed) ||
    (['threadId', 'name', 'avatarUrl', 'conversationUpdatedAt'] as const).some(
      (field) => customer[field] !== before[field],
    );
  return {
    customers: changed
      ? customers.filter((c) => !absorbed || c !== alone).map((c) => (c === before ? customer : c))
      : customers,
    customer,
    known: own.length > 0 && !absorbed,
    changed,
    mergedKey: absorbed ? customerKey(alone) : '',
  };
}
