export const MAX_DOWNLOAD = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

export type FetchedImage = { dataUrl: string } | { needPermission: true };

/** Địa chỉ trong máy hoặc mạng nội bộ. URL đã đưa mọi kiểu viết IPv4 về dạng a.b.c.d. */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (host.startsWith('[') || !host.includes('.')) return true;
  if (/\.(local|localhost|internal|lan|home\.arpa)$/.test(host)) return true;
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (!ip) return false;
  const [a, b] = [Number(ip[1]), Number(ip[2])];
  return (
    [0, 10, 127].includes(a) ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

async function readLimited(response: Response): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body!.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_DOWNLOAD) {
      await reader.cancel();
      throw new Error('Ảnh quá lớn (trên 8MB)');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

/** Tải ảnh từ URL; cần quyền do người dùng cấp ở trang tuỳ chọn. */
export async function fetchImage(address: string): Promise<FetchedImage> {
  const url = URL.parse(address);
  if (!url || !/^https?:$/.test(url.protocol)) throw new Error('URL ảnh phải là http hoặc https');
  if (isPrivateHost(url.hostname)) throw new Error('Không tải ảnh từ địa chỉ nội bộ');
  if (!(await chrome.permissions.contains({ origins: [`${url.protocol}//${url.hostname}/*`] }))) {
    return { needPermission: true };
  }
  let response: Response;
  let bytes: Uint8Array;
  try {
    response = await fetch(url.href, {
      credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Không tải được ảnh (HTTP ${response.status})`);
    if (isPrivateHost(new URL(response.url).hostname)) {
      throw new Error('Không tải ảnh từ địa chỉ nội bộ');
    }
    bytes = await readLimited(response);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new Error('Tải ảnh quá 15 giây', { cause: error });
    }
    if (error instanceof TypeError) throw new Error('Không tải được ảnh', { cause: error });
    throw error;
  }
  const type = (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (!/^image\/(png|jpeg|webp|gif)$/.test(type)) {
    throw new Error('Link này không phải ảnh JPG, PNG, WEBP hoặc GIF');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { dataUrl: `data:${type};base64,${btoa(binary)}` };
}
