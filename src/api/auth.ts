import { GRAPH_VERSION } from './metaApi';

// Đủ để đọc hội thoại qua Conversations API; không dùng để gửi tin.
export const SCOPES = [
  'pages_show_list',
  'pages_messaging',
  'pages_read_engagement',
  'pages_manage_metadata',
];

export function buildAuthUrl(appId: string, redirectUri: string, state: string): string {
  const url = new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);
  url.search = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    state,
    response_type: 'token',
    scope: SCOPES.join(','),
  }).toString();
  return url.toString();
}

export function parseRedirect(redirectUrl: string, expectedState: string) {
  const url = new URL(redirectUrl);
  // Thành công trả về ở fragment, lỗi trả về ở query.
  const params = new URLSearchParams(url.hash.slice(1) || url.search);
  if (params.get('state') !== expectedState)
    throw new Error('Phản hồi đăng nhập không hợp lệ (state)');
  const token = params.get('access_token');
  if (!token) throw new Error(params.get('error_description') ?? 'Đăng nhập không thành công');
  const expiresIn = Number(params.get('expires_in'));
  return { token, expiresAt: expiresIn > 0 ? Date.now() + expiresIn * 1000 : null };
}
