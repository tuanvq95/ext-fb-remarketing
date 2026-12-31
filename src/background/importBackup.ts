import { parseCustomers, parseSettings, type BackupKind, type Strategy } from '../services/backup';
import { customerKey, upsertCustomers } from '../services/customerService';
import {
  CUSTOMERS_KEY,
  customersLock,
  getCustomersWithHistory,
  historyKey,
  removeHistory,
  toStored,
} from '../storage/customers';
import { getLedger, getSendState, LEDGER_KEY, mergeLedger } from '../storage/sendState';
import { getScanState } from '../storage/scanState';
import { getSettings, importSettings } from '../storage/settings';
import { writeStorage } from '../storage/write';
import { logout } from './connection';

/** Kiểm tra toàn bộ file trước khi ghi. Trả về số khách hoặc template sau khi nhập. */
export async function importBackup(
  kind: BackupKind,
  text: string,
  strategy: Strategy,
): Promise<number> {
  if ((await getScanState()).status === 'RUNNING' || (await getSendState()).status === 'RUNNING') {
    throw new Error('Đang quét hoặc đang gửi, hãy tạm dừng trước khi khôi phục');
  }

  if (kind === 'settings') {
    const incoming = parseSettings(text);
    const before = (await getSettings()).facebook.appId;
    const next = await importSettings(incoming, strategy);
    if (next.facebook.appId !== before) await logout();
    return next.templates.length;
  }

  const { data: incoming, sentLedger } = parseCustomers(text);
  return customersLock(async () => {
    const current = await getCustomersWithHistory(customerKey);
    let data = upsertCustomers(current, incoming);
    if (strategy === 'replace') {
      // Thay thế vẫn giữ cờ không liên hệ đã có.
      const blocked = new Set(current.filter((c) => c.doNotContact).map(customerKey));
      data = upsertCustomers([], incoming).map((c) =>
        blocked.has(customerKey(c)) ? { ...c, doNotContact: true } : c,
      );
    }
    // Sổ đã gửi chỉ được cộng thêm, kể cả khi chọn Thay thế.
    await writeStorage({
      [CUSTOMERS_KEY]: toStored(data),
      [LEDGER_KEY]: mergeLedger(await getLedger(), sentLedger),
      ...Object.fromEntries(data.map((c) => [historyKey(customerKey(c)), c.contactHistory])),
    });
    const kept = new Set(data.map(customerKey));
    await removeHistory(current.map(customerKey).filter((key) => !kept.has(key)));
    return data.length;
  });
}
