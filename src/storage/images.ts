import { getCampaigns } from './campaigns';
import { getSettings } from './settings';
import { createLock, writeStorage } from './write';

const PREFIX = 'image:';
/** Độ dài tối đa của một ảnh đã nén, tính theo ký tự data URL. */
export const MAX_IMAGE_CHARS = 1_500_000;

const DATA_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
export const isImageData = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_IMAGE_CHARS && DATA_URL.test(value);

/** Dữ liệu các ảnh đang lưu, theo id; ảnh không có thì vắng mặt. */
export async function getImages(ids: string[]): Promise<Record<string, string>> {
  const stored = await chrome.storage.local.get(ids.map((id) => PREFIX + id));
  return Object.fromEntries(
    Object.entries(stored).map(([key, data]) => [key.slice(PREFIX.length), data as string]),
  );
}

const lock = createLock();

/** Xoá ảnh không còn template hay chiến dịch đang chạy nào dùng. */
async function sweep() {
  const templates = (await getSettings()).templates.flatMap((t) => t.images.map((i) => i.id));
  const running = (await getCampaigns()).filter((c) => c.status === 'RUNNING');
  const inUse = running.flatMap((c) => c.template?.images ?? []);
  const used = new Set([...templates, ...inUse].map((id) => PREFIX + id));
  const keys = await chrome.storage.local.getKeys();
  const orphans = keys.filter((key) => key.startsWith(PREFIX) && !used.has(key));
  if (orphans.length) await chrome.storage.local.remove(orphans);
}

/**
 * Lưu ảnh rồi mới sửa template, xong thì dọn ảnh thừa, kể cả khi sửa lỗi giữa chừng.
 * needed: id các ảnh phải có; added: dữ liệu ảnh mới. Ảnh đã lưu thì không ghi đè.
 */
export const withImages = <T>(
  needed: string[],
  added: Record<string, unknown>,
  work: () => Promise<T>,
): Promise<T> =>
  lock(async () => {
    try {
      const stored = await getImages(needed);
      const items: Record<string, string> = {};
      for (const id of needed) {
        if (Object.hasOwn(stored, id)) continue;
        const data = Object.hasOwn(added, id) ? added[id] : undefined;
        if (!isImageData(data)) throw new Error('Có ảnh bị thiếu hoặc hỏng, hãy thêm lại ảnh');
        items[PREFIX + id] = data;
      }
      if (Object.keys(items).length) await writeStorage(items);
      return await work();
    } finally {
      await sweep();
    }
  });
