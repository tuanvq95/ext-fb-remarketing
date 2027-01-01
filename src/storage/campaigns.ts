import type { Campaign } from '../types';
import { createLock, writeStorage } from './write';

export const CAMPAIGNS_KEY = 'campaigns';

export const campaignsLock = createLock();

export async function getCampaigns(): Promise<Campaign[]> {
  const stored = (await chrome.storage.local.get(CAMPAIGNS_KEY))[CAMPAIGNS_KEY];
  return Array.isArray(stored) ? (stored as Campaign[]) : [];
}

/** Chỉ gọi trong Service Worker. */
export const changeCampaigns = (change: (all: Campaign[]) => Campaign[]) =>
  campaignsLock(async () => {
    const before = await getCampaigns();
    const after = change(before);
    if (after.length || before.length) await writeStorage({ [CAMPAIGNS_KEY]: after });
  });
