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
    getBytesInUse: async (keys: string | string[] | null) =>
      (keys === null ? [...data.keys()] : [keys].flat()).reduce(
        (n, k) => n + k.length + (JSON.stringify(data.get(k)) ?? '').length,
        0,
      ),
    getKeys: async () => [...data.keys()],
    remove: async (keys: string | string[]) => [keys].flat().forEach((k) => data.delete(k)),
  };
}

export function fakeChrome() {
  const local = area();
  const session = area();
  const launchWebAuthFlow = vi.fn<(details: { url: string }) => Promise<string | undefined>>();
  const tabs = {
    create: vi.fn(async (options: { url: string }) => ({ ...options, id: 7 })),
    update: vi.fn(async (id: number, { url }: { url: string }) => ({ id, url })),
  };
  vi.stubGlobal('chrome', {
    tabs,
    storage: {
      local,
      session,
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    runtime: {
      onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      getManifest: () => ({ version: '0.1.0' }),
      sendMessage: vi.fn(async (): Promise<unknown> => ({ ok: true, data: null })),
      openOptionsPage: vi.fn(async () => undefined),
    },
    permissions: { contains: vi.fn(async () => true) },
    alarms: { create: vi.fn(), clear: vi.fn(async () => true) },
    identity: { launchWebAuthFlow, getRedirectURL: () => 'https://ext.chromiumapp.org/' },
  });
  return { local, session, launchWebAuthFlow, tabs };
}
