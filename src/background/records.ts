import { customerKey } from '../services/customerService';
import { validateTemplate } from '../services/templateService';
import {
  CUSTOMERS_KEY,
  customersLock,
  getCustomers,
  removeHistory,
  toStored,
} from '../storage/customers';
import { SESSIONS_KEY } from '../storage/sendState';
import { updateTemplates } from '../storage/settings';
import { writeStorage } from '../storage/write';
import type { Customer, Template } from '../types';

export type CustomerPatch = Partial<
  Pick<
    Customer,
    'name' | 'phone' | 'address' | 'note' | 'doNotContact' | 'phoneVerified' | 'addressVerified'
  >
>;

const changeCustomers = (change: (all: Customer[]) => Customer[]) =>
  customersLock(async () => {
    await writeStorage({ [CUSTOMERS_KEY]: toStored(change(await getCustomers())) });
    return null;
  });

export const updateCustomer = ({ key, patch }: { key: string; patch: CustomerPatch }) =>
  changeCustomers((all) =>
    all.map((c) => (customerKey(c) === key ? { ...c, ...patch, updatedAt: Date.now() } : c)),
  );

/** Xoá khách không xoá sổ đã gửi. */
export async function deleteCustomer(key: string): Promise<null> {
  await changeCustomers((all) => all.filter((c) => customerKey(c) !== key));
  await removeHistory([key]);
  return null;
}

export async function clearHistory(): Promise<null> {
  await customersLock(() => removeHistory());
  await writeStorage({ [SESSIONS_KEY]: [] });
  return null;
}

export function saveTemplate(template: Omit<Template, 'id'> & { id?: string }) {
  const invalid = validateTemplate(template.name, template.content);
  if (invalid) throw new Error(invalid);
  const saved = { ...template, id: template.id ?? crypto.randomUUID(), name: template.name.trim() };
  return updateTemplates((all) =>
    all.some((t) => t.id === saved.id)
      ? all.map((t) => (t.id === saved.id ? saved : t))
      : [...all, saved],
  );
}

export const deleteTemplate = (id: string) =>
  updateTemplates((all) => all.filter((t) => t.id !== id));
