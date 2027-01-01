import type { Customer, Ledger } from '../types';
import { sentTo } from './duplicates';

export function customerStats(customers: Customer[], ledger: Ledger) {
  const contacted = customers.filter((c) => sentTo(c, ledger).length).length;
  return {
    total: customers.length,
    phone: customers.filter((c) => c.phone).length,
    address: customers.filter((c) => c.address).length,
    missing: customers.filter((c) => !c.name || !c.phone || !c.address).length,
    contacted,
    notContacted: customers.length - contacted,
    blocked: customers.filter((c) => c.doNotContact).length,
  };
}
