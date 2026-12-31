import { beforeEach, expect, test, vi } from 'vitest';
import { parseRedirect } from '../src/api/auth';
import { handle } from '../src/background/messages';
import { fakeChrome } from './fakeChrome';

let chromeStub: ReturnType<typeof fakeChrome>;
let tokenExpired = false;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  chromeStub = fakeChrome();
  tokenExpired = false;
  vi.stubGlobal('fetch', async (input: string) => {
    if (tokenExpired) return json({ error: { code: 190, message: 'expired' } }, 400);
    if (input.includes('me/permissions')) {
      return json({ data: [{ permission: 'pages_show_list', status: 'granted' }] });
    }
    return json({ data: [{ id: '10', name: 'Shop', access_token: 'PAGE', tasks: ['MESSAGING'] }] });
  });
  chromeStub.launchWebAuthFlow.mockImplementation(async ({ url }) => {
    const state = new URL(url).searchParams.get('state');
    return `https://ext.chromiumapp.org/#access_token=USER&expires_in=3600&state=${state}`;
  });
});

async function connect() {
  await handle('settings.save', { facebook: { appId: '123' } });
  await handle('auth.login', undefined);
  return handle('pages.select', '10');
}

test('từ chối state sai và báo lỗi từ Facebook', () => {
  const base = 'https://ext.chromiumapp.org/';
  expect(() => parseRedirect(`${base}#access_token=a&state=x`, 'y')).toThrow('state');
  expect(() => parseRedirect(`${base}?error_description=Denied&state=y`, 'y')).toThrow('Denied');
});

test('chọn Page: token chỉ ở storage.session, không trả về giao diện', async () => {
  const selected = await connect();
  const pages = await handle('pages.list', undefined);

  expect(selected).toMatchObject({ ok: true, data: { state: 'CONNECTED', pageName: 'Shop' } });
  expect(JSON.stringify([selected, pages])).not.toMatch(/PAGE|USER/);
  expect(JSON.stringify([...chromeStub.local.data])).not.toMatch(/PAGE|USER/);
  expect(chromeStub.session.data.get('auth')).toMatchObject({ pageToken: 'PAGE' });
});

test('lỗi 190 xoá phiên và yêu cầu đăng nhập lại', async () => {
  await connect();
  tokenExpired = true;
  const result = await handle('auth.check', undefined);

  expect(result).toMatchObject({ ok: false, error: expect.stringContaining('đăng nhập lại') });
  expect(chromeStub.session.data.size).toBe(0);
});

test('App ID không hợp lệ và yêu cầu lạ bị từ chối', async () => {
  expect(await handle('auth.login', undefined)).toMatchObject({ ok: false });
  expect(chromeStub.launchWebAuthFlow).not.toHaveBeenCalled();
  expect(await handle('toString', undefined)).toMatchObject({ ok: false });
});
