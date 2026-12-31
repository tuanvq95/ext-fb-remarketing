export const GRAPH_VERSION = 'v24.0';
const GRAPH_ORIGIN = 'https://graph.facebook.com';

// Mã lỗi rate limit của Graph API: chờ rồi thử lại.
export const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80006]);
export const INVALID_TOKEN_CODE = 190;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Lỗi tạm thời (mạng, máy chủ, rate limit): thử lại sau được. */
export const isTransient = (error: GraphError) =>
  error.status === undefined ||
  error.status >= 500 ||
  (error.code !== undefined && RATE_LIMIT_CODES.has(error.code));

// URL phân trang được lưu xuống đĩa nên không được mang theo token.
function withoutToken(next: string | undefined): string | null {
  if (!next) return null;
  const url = new URL(next);
  url.searchParams.delete('access_token');
  return url.toString();
}

export class GraphError extends Error {
  readonly code?: number;
  readonly status?: number;
  readonly subcode?: number;

  constructor(message: string, code?: number, status?: number, subcode?: number) {
    super(message);
    this.name = 'GraphError';
    this.code = code;
    this.status = status;
    this.subcode = subcode;
  }
}

interface GraphBody {
  error?: { message?: string; code?: number; error_subcode?: number };
  data?: unknown[];
  paging?: { next?: string };
}

export interface GraphOptions {
  token: string;
  fetchFn?: typeof fetch;
  delayMs?: number;
  maxRetries?: number;
  wait?: (ms: number) => Promise<void>;
}

/** Token nằm trong header, không ghi ra log. */
export function createGraphClient({
  token,
  fetchFn = fetch,
  delayMs = 0,
  maxRetries = 2,
  wait = sleep,
}: GraphOptions) {
  async function request<T>(url: string): Promise<T> {
    // Không gửi token sang domain khác, kể cả khi paging.next trỏ đi nơi lạ.
    if (new URL(url).origin !== GRAPH_ORIGIN) throw new GraphError('URL không thuộc Graph API');
    for (let attempt = 0; ; attempt++) {
      if (delayMs) await wait(delayMs);
      let error: GraphError;
      try {
        const res = await fetchFn(url, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(30_000),
        });
        const body = (await res.json()) as GraphBody;
        if (res.ok && !body.error) return body as T;
        error = new GraphError(
          body.error?.message ?? `HTTP ${res.status}`,
          body.error?.code,
          res.status,
        );
      } catch (cause) {
        error = new GraphError(`Lỗi mạng: ${cause instanceof Error ? cause.message : cause}`);
      }
      if (!isTransient(error) || attempt >= maxRetries) throw error;
      await wait(2 ** attempt * 2000);
    }
  }

  function buildUrl(path: string, params: Record<string, string> = {}): string {
    const url = new URL(`${GRAPH_ORIGIN}/${GRAPH_VERSION}/${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return url.toString();
  }

  return {
    /** Gửi một tin trong cửa sổ 24 giờ. KHÔNG tự thử lại: có thể gửi trùng. */
    async sendText(pageId: string, psid: string, text: string): Promise<void> {
      let res: Response;
      let body: GraphBody;
      try {
        res = await fetchFn(buildUrl(`${pageId}/messages`), {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipient: { id: psid },
            messaging_type: 'RESPONSE',
            message: { text },
          }),
          signal: AbortSignal.timeout(30_000),
        });
        body = (await res.json()) as GraphBody;
      } catch (cause) {
        throw new GraphError(`Lỗi mạng: ${cause instanceof Error ? cause.message : cause}`);
      }
      if (res.ok && !body.error) return;
      const { message, code, error_subcode } = body.error ?? {};
      throw new GraphError(message ?? `HTTP ${res.status}`, code, res.status, error_subcode);
    },
    get: <T>(path: string, params?: Record<string, string>) => request<T>(buildUrl(path, params)),
    /** Một trang kết quả; truyền next để lấy đúng trang đã lưu. */
    async page<T>(path: string, params: Record<string, string>, next: string | null) {
      const body = await request<GraphBody>(next ?? buildUrl(path, params));
      return { data: (body.data ?? []) as T[], next: withoutToken(body.paging?.next) };
    },
    /** Duyệt hết các trang theo paging.next. */
    async *paginate<T>(path: string, params?: Record<string, string>): AsyncGenerator<T> {
      let next: string | undefined = buildUrl(path, params);
      while (next) {
        const body: GraphBody = await request<GraphBody>(next);
        yield* (body.data ?? []) as T[];
        next = body.paging?.next;
      }
    },
  };
}
