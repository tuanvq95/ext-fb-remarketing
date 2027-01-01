import { cleanTags, customerKey } from '../services/customerService';
import { normalizeTemplate, validateTemplate } from '../services/templateService';
import { changeCampaigns } from '../storage/campaigns';
import {
  CUSTOMERS_KEY,
  customersLock,
  getCustomers,
  removeHistory,
  toStored,
} from '../storage/customers';
import { withImages } from '../storage/images';
import { getSendState, SESSIONS_KEY } from '../storage/sendState';
import { updateTemplates } from '../storage/settings';
import { writeStorage } from '../storage/write';
import type { Customer, TemplateInput } from '../types';
import { ACTIVE } from './session';

export type CustomerPatch = Partial<
  Pick<
    Customer,
    'name' | 'phone' | 'address' | 'note' | 'doNotContact' | 'phoneVerified' | 'addressVerified'
  >
>;

export const changeCustomers = (change: (all: Customer[]) => Customer[]) =>
  customersLock(async () => {
    await writeStorage({ [CUSTOMERS_KEY]: toStored(change(await getCustomers())) });
    return null;
  });

export const updateCustomer = ({ key, patch }: { key: string; patch: CustomerPatch }) =>
  changeCustomers((all) =>
    all.map((c) => (customerKey(c) === key ? { ...c, ...patch, updatedAt: Date.now() } : c)),
  );

export interface TagChange {
  keys: string[];
  tag: string;
  remove?: boolean;
}

/** Gắn hoặc gỡ một tag cho nhiều khách. */
export function tagCustomers({ keys, tag, remove = false }: TagChange): Promise<null> {
  const [name] = cleanTags([tag]);
  if (!name) throw new Error('Nhập tên tag');
  const chosen = new Set(keys);
  const without = (tags: string[]) => tags.filter((t) => t.toLowerCase() !== name.toLowerCase());
  return changeCustomers((all) =>
    all.map((c) =>
      chosen.has(customerKey(c))
        ? { ...c, tags: remove ? without(c.tags) : cleanTags([...c.tags, name]) }
        : c,
    ),
  );
}

/** Xoá khách không xoá sổ đã gửi. */
export async function deleteCustomer(key: string): Promise<null> {
  await changeCustomers((all) => all.filter((c) => customerKey(c) !== key));
  await removeHistory([key]);
  return null;
}

/** Xoá chi tiết gửi và các chiến dịch đã xong; giữ bản nháp và sổ đã gửi. */
export async function clearHistory(): Promise<null> {
  if (ACTIVE.includes((await getSendState()).status)) {
    throw new Error('Đang có phiên chạy, hãy Kết thúc trước khi xoá lịch sử');
  }
  await customersLock(() => removeHistory());
  await writeStorage({ [SESSIONS_KEY]: [] });
  await changeCampaigns((all) => all.filter((c) => c.status === 'DRAFT'));
  return null;
}

/** images: dữ liệu các ảnh mới thêm, theo id. */
export function saveTemplate(input: { template: TemplateInput; images?: Record<string, string> }) {
  const invalid = validateTemplate(input.template);
  if (invalid) throw new Error(invalid);
  const now = Date.now();
  const saved = normalizeTemplate({
    ...input.template,
    id: input.template.id ?? crypto.randomUUID(),
    name: input.template.name.trim(),
    createdAt: now,
    updatedAt: now,
  });
  const ids = saved.images.map((image) => image.id);
  return withImages(ids, input.images ?? {}, () =>
    updateTemplates((all) =>
      all.some((t) => t.id === saved.id)
        ? all.map((t) => (t.id === saved.id ? { ...saved, createdAt: t.createdAt } : t))
        : [...all, saved],
    ),
  );
}

export const deleteTemplate = (id: string) =>
  withImages([], {}, () => updateTemplates((all) => all.filter((t) => t.id !== id)));
