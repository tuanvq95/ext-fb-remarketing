import type { Requests, RequestType, Response } from '../background/messages';

/** Gửi yêu cầu từ sidebar tới Service Worker. */
export async function request<K extends RequestType>(
  type: K,
  ...[payload]: Requests[K]['payload'] extends undefined ? [] : [Requests[K]['payload']]
): Promise<Requests[K]['result']> {
  const response: Response<Requests[K]['result']> = await chrome.runtime.sendMessage({
    type,
    payload,
  });
  if (!response?.ok)
    throw new Error(response?.error ?? 'Extension không phản hồi, hãy tải lại trang');
  return response.data;
}
