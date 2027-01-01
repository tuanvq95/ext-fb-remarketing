import { imageIds, toFile } from '../services/backup';
import { customerKey } from '../services/customerService';
import { liveCampaigns } from '../services/history';
import type { Campaign } from '../types';
import { getCampaigns } from './campaigns';
import { getCustomers, getCustomersWithHistory, toStored } from './customers';
import { getImages } from './images';
import { getLedger, getSendState, getSessions } from './sendState';
import { getSettings } from './settings';

/** Toàn bộ dữ liệu để xuất ra một file. Token nằm ở storage.session nên không có trong đây. */
export async function collectBackup(withHistory: boolean, now = Date.now()) {
  const settings = await getSettings();
  const images: Record<string, string> = {};
  // Đọc từng ảnh để không vượt giới hạn một lần đọc khi có nhiều ảnh.
  for (const id of imageIds(settings)) Object.assign(images, await getImages([id]));
  const customers = withHistory ? await getCustomersWithHistory(customerKey) : await getCustomers();
  const contacts = customers.filter((c) => c.contactHistory.length);
  const history = withHistory
    ? {
        contacts: Object.fromEntries(contacts.map((c) => [customerKey(c), c.contactHistory])),
        sessions: await getSessions(),
      }
    : null;
  const campaigns = liveCampaigns(await getCampaigns(), await getSendState()).map(
    (c): Campaign => ({
      ...c,
      status: c.status === 'DRAFT' || c.status === 'DONE' ? c.status : 'ENDED',
    }),
  );
  // Đọc sổ sau cùng: khách vừa gửi trong lúc xuất vẫn có trong sổ.
  const sentLedger = await getLedger();
  const data = toStored(customers).data;
  return toFile({ settings, images, customers: data, campaigns, history, sentLedger }, now);
}

/** Số byte đang dùng. */
export async function getUsage(): Promise<{ total: number; images: number }> {
  const { local } = chrome.storage;
  const images = (await local.getKeys()).filter((key) => key.startsWith('image:'));
  return {
    total: await local.getBytesInUse(null),
    images: images.length ? await local.getBytesInUse(images) : 0,
  };
}
