import { vi } from 'vitest';

function area() {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (keys: string | string[] | null) => {
      const wanted = keys === null ? [...data.keys()] : [keys].flat();
      return Object.fromEntries(
        wanted.filter((k) => data.has(k)).map((k) => [k, structuredClone(data.get(k))]),
      );
    },
    set: async (items: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(items)) data.set(key, structuredClone(value));
    },
    remove: async (keys: string | string[]) => [keys].flat().forEach((k) => data.delete(k)),
  };
}

export function fakeChrome() {
  const local = area();
  const session = area();
  const launchWebAuthFlow = vi.fn<(details: { url: string }) => Promise<string | undefined>>();
  vi.stubGlobal('chrome', {
    storage: { local, session },
    alarms: { create: vi.fn(), clear: vi.fn(async () => true) },
    identity: { launchWebAuthFlow, getRedirectURL: () => 'https://ext.chromiumapp.org/' },
  });
  return { local, session, launchWebAuthFlow };
}
