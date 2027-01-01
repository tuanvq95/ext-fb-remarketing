import { imageIds, parseBackup, PARTS, type Choices, type Part } from '../services/backup';
import { customerKey, mergeHistory, upsertCustomers } from '../services/customerService';
import { CAMPAIGNS_KEY, campaignsLock, getCampaigns } from '../storage/campaigns';
import {
  CUSTOMERS_KEY,
  customersLock,
  getCustomersWithHistory,
  HISTORY_PER_CUSTOMER,
  HISTORY_PREFIX,
  historyKey,
  toStored,
} from '../storage/customers';
import { withImages } from '../storage/images';
import {
  getLedger,
  getSendState,
  getSessions,
  LEDGER_KEY,
  mergeLedger,
  SESSIONS_KEY,
} from '../storage/sendState';
import { getScanState, SYNCED_KEY } from '../storage/scanState';
import { fillSettings, getSettings, SETTINGS_KEY, settingsLock } from '../storage/settings';
import { writeStorage } from '../storage/write';
import { logout } from './connection';
import { ACTIVE, MAX_SESSIONS } from './session';

export interface FilePart {
  id: string;
  index: number;
  text: string;
}

// Một tin nhắn của Chrome chỉ chứa được 64 MB nên file được gửi sang từng đoạn.
let upload = { id: '', parts: [] as string[] };

export async function receive({ id, index, text }: FilePart): Promise<null> {
  if (index === 0) upload = { id, parts: [] };
  if (upload.id !== id || upload.parts.length !== index) {
    throw new Error('Nhận file bị gián đoạn, hãy nhập lại');
  }
  upload.parts.push(text);
  return null;
}

async function assertIdle(): Promise<void> {
  const active = [(await getScanState()).status, (await getSendState()).status];
  if (active.some((status) => ACTIVE.includes(status))) {
    throw new Error('Đang quét hoặc đang gửi (kể cả tạm dừng), hãy kết thúc trước khi nhập');
  }
}

/** Gộp theo id, giữ bản đang có. */
function join<T>(current: T[], incoming: T[], id: (item: T) => string): T[] {
  const have = new Set(current.map(id));
  return [...current, ...incoming.filter((item) => !have.has(id(item)))];
}

/**
 * Kiểm tra toàn bộ file rồi ghi mọi phần trong một lần, nên lỗi giữa chừng không làm mất dữ liệu.
 * Giữ đủ các khoá để không thao tác nào khác ghi xen vào.
 */
export async function importBackup(input: {
  id: string;
  parts: number;
  choices: Choices;
}): Promise<null> {
  const { id, parts } = upload;
  upload = { id: '', parts: [] };
  if (id !== input.id || parts.length !== input.parts) {
    throw new Error('Nhận file bị gián đoạn, hãy nhập lại');
  }
  const file = parseBackup(parts.join(''), customerKey);
  const mode = (part: Part) => input.choices[part];
  if (PARTS.every((part) => mode(part) === 'skip')) throw new Error('Chưa chọn phần nào để nhập');
  await assertIdle();

  const ids = mode('templates') === 'skip' ? [] : imageIds(file.settings);
  const relogin = await withImages(ids, file.images, () =>
    customersLock(() =>
      settingsLock(() =>
        campaignsLock(async () => {
          await assertIdle();
          const before = await getSettings();
          const current = await getCustomersWithHistory(customerKey);
          // Sổ đã gửi chỉ được cộng thêm, dù chọn cách nào.
          const items: Record<string, unknown> = {
            [LEDGER_KEY]: mergeLedger(await getLedger(), file.sentLedger),
          };

          const next = { ...before };
          if (file.settings) {
            const { templates, ...config } = file.settings;
            if (mode('settings') === 'replace') Object.assign(next, config);
            if (mode('settings') === 'merge') Object.assign(next, fillSettings(before, config));
            if (mode('templates') === 'replace') next.templates = templates;
            if (mode('templates') === 'merge') {
              next.templates = join(before.templates, templates, (t) => t.id);
            }
            items[SETTINGS_KEY] = next;
          }

          let customers = current;
          if (file.customers && mode('customers') !== 'skip') {
            const kept = mode('customers') === 'merge' ? current : [];
            // Thay thế vẫn giữ cờ không liên hệ đã có.
            const blocked = new Set(current.filter((c) => c.doNotContact).map(customerKey));
            customers = upsertCustomers(kept, file.customers).map((c) =>
              blocked.has(customerKey(c)) ? { ...c, doNotContact: true } : c,
            );
            items[CUSTOMERS_KEY] = toStored(customers);
            // Danh sách đã khác: lần quét sau phải quét toàn bộ.
            items[SYNCED_KEY] = {};
          }

          if (file.campaigns && mode('campaigns') !== 'skip') {
            const kept = mode('campaigns') === 'merge' ? await getCampaigns() : [];
            items[CAMPAIGNS_KEY] = join(kept, file.campaigns, (c) => c.id);
          }

          const old = new Map(current.map((c) => [customerKey(c), c.contactHistory]));
          const history = mode('history') === 'skip' ? null : file.history;
          if (history) {
            if (mode('history') === 'replace') old.clear();
            const kept = mode('history') === 'merge' ? await getSessions() : [];
            items[SESSIONS_KEY] = join(kept, history.sessions, (s) => s.runId)
              .sort((a, b) => b.startedAt - a.startedAt)
              .slice(0, MAX_SESSIONS);
          }
          const keep = new Set<string>();
          for (const key of customers.map(customerKey)) {
            const added =
              history && Object.hasOwn(history.contacts, key) ? history.contacts[key]! : [];
            const all = mergeHistory(old.get(key) ?? [], added).slice(-HISTORY_PER_CUSTOMER);
            if (!all.length) continue;
            keep.add(historyKey(key));
            if (added.length) items[historyKey(key)] = all;
          }
          await writeStorage(items);

          const dropped = (await chrome.storage.local.getKeys()).filter(
            (key) => key.startsWith(HISTORY_PREFIX) && !keep.has(key),
          );
          if (dropped.length) await chrome.storage.local.remove(dropped);
          const { appId, pageId } = before.facebook;
          return next.facebook.appId !== appId || next.facebook.pageId !== pageId;
        }),
      ),
    ),
  );
  // Token cũ không còn đúng ứng dụng hoặc đúng Page.
  if (relogin) await logout();
  return null;
}
