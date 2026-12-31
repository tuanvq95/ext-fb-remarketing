import type { Customer } from '../src/types';

export const customer = (psid: string, patch: Partial<Customer> = {}): Customer => ({
  pageId: '10',
  psid,
  threadId: '',
  conversationId: `c${psid}`,
  conversationLink: '',
  name: `KH ${psid}`,
  phone: '',
  address: '',
  note: '',
  lastInboundAt: null,
  conversationUpdatedAt: '',
  doNotContact: false,
  contactHistory: [],
  scannedAt: 1,
  updatedAt: 1,
  ...patch,
});
