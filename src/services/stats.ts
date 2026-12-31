import type { Customer, Ledger } from '../types';
import { customerKey } from './customerService';

export function customerStats(customers: Customer[], ledger: Ledger) {
  const contacted = customers.filter((c) => ledger[customerKey(c)]?.length).length;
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
