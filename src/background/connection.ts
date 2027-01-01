import { buildAuthUrl, parseRedirect, SCOPES } from '../api/auth';
import { createGraphClient, GraphError, INVALID_TOKEN_CODE } from '../api/metaApi';
import { getSettings, saveSettings } from '../storage/settings';
import type { ConnectionStatus, Page } from '../types';

// Token chỉ nằm trong storage.session: content script không đọc được, mất khi đóng Chrome.
interface Session {
  userToken?: string;
  expiresAt?: number | null;
  pageToken?: string;
  missing?: string[];
}

const SESSION_KEY = 'auth';
const MESSAGING_TASK = 'MESSAGING';

async function getSession(): Promise<Session> {
  const stored = await chrome.storage.session.get(SESSION_KEY);
  return (stored[SESSION_KEY] as Session | undefined) ?? {};
}

const setSession = (session: Session) => chrome.storage.session.set({ [SESSION_KEY]: session });

export const getPageToken = async () => (await getSession()).pageToken;

export const logout = () => chrome.storage.session.remove(SESSION_KEY);

/** Lỗi token thì xoá phiên để người dùng đăng nhập lại. */
async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof GraphError && error.code === INVALID_TOKEN_CODE) {
      await logout();
      throw new Error('Phiên đăng nhập hết hạn, hãy đăng nhập lại', { cause: error });
    }
    throw error;
  }
}

interface RawPage extends Page {
  access_token?: string;
  tasks?: string[];
}

async function fetchPages(userToken: string): Promise<RawPage[]> {
  const graph = createGraphClient({ token: userToken });
  const pages: RawPage[] = [];
  const params = { fields: 'id,name,access_token,tasks', limit: '100' };
  for await (const page of graph.paginate<RawPage>('me/accounts', params)) pages.push(page);
  return pages;
}

async function requireUserToken(): Promise<string> {
  const { userToken } = await getSession();
  if (!userToken) throw new Error('Chưa đăng nhập Facebook');
  return userToken;
}

/** interactive = false: chỉ thử đăng nhập ngầm, không mở cửa sổ. */
export async function login(interactive = true): Promise<ConnectionStatus> {
  const { facebook } = await getSettings();
  if (!/^\d+$/.test(facebook.appId)) throw new Error('Nhập App ID (dãy số) trước khi đăng nhập');
  const state = crypto.randomUUID();
  const redirect = await chrome.identity.launchWebAuthFlow({
    url: buildAuthUrl(facebook.appId, chrome.identity.getRedirectURL(), state),
    interactive,
  });
  if (!redirect) throw new Error('Đã huỷ đăng nhập');
  const { token, expiresAt } = parseRedirect(redirect, state);

  const graph = createGraphClient({ token });
  const permissions = await graph.get<{ data: { permission: string; status: string }[] }>(
    'me/permissions',
  );
  const granted = new Set(
    permissions.data.filter((p) => p.status === 'granted').map((p) => p.permission),
  );
  await setSession({ userToken: token, expiresAt, missing: SCOPES.filter((s) => !granted.has(s)) });
  return status();
}

/** Danh sách Page trả cho giao diện, không kèm token. */
export async function listPages(): Promise<Page[]> {
  return guard(async () =>
    (await fetchPages(await requireUserToken())).map(({ id, name }) => ({ id, name })),
  );
}

export async function selectPage(pageId: string): Promise<ConnectionStatus> {
  return guard(async () => {
    const page = (await fetchPages(await requireUserToken())).find((p) => p.id === pageId);
    if (!page?.access_token) throw new Error('Không lấy được token của Page này');
    const session = await getSession();
    const missing = (session.missing ?? []).filter((item) => SCOPES.includes(item));
    if (!page.tasks?.includes(MESSAGING_TASK)) missing.push(`Page task ${MESSAGING_TASK}`);
    await setSession({ ...session, pageToken: page.access_token, missing });
    await saveSettings({ facebook: { pageId: page.id, pageName: page.name } });
    return status();
  });
}

/** Trạng thái theo phiên đã lưu, không gọi mạng. */
export async function status(): Promise<ConnectionStatus> {
  const { userToken, pageToken, expiresAt = null, missing = [] } = await getSession();
  const { facebook } = await getSettings();
  const expired = expiresAt !== null && expiresAt <= Date.now();
  const state = !userToken || expired ? 'DISCONNECTED' : pageToken ? 'CONNECTED' : 'NEEDS_PAGE';
  return { state, pageName: pageToken ? facebook.pageName : '', expiresAt, missing };
}

/** Gọi thử Graph API để chắc token của Page còn dùng được. */
export async function checkConnection(): Promise<ConnectionStatus> {
  return guard(async () => {
    const { pageToken } = await getSession();
    if (pageToken) await createGraphClient({ token: pageToken }).get('me', { fields: 'id' });
    return status();
  });
}
