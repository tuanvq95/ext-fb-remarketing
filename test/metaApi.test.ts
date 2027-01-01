import { expect, test } from 'vitest';
import { createGraphClient } from '../src/api/metaApi';

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const client = (replies: Response[]) =>
  createGraphClient({ token: 't', wait: async () => {}, fetchFn: async () => replies.shift()! });

test('phân trang và thử lại khi bị rate limit', async () => {
  const graph = client([
    reply(400, { error: { code: 613, message: 'limit' } }),
    reply(200, { data: [1], paging: { next: 'https://graph.facebook.com/v24.0/next' } }),
    reply(200, { data: [2] }),
  ]);
  const items: number[] = [];
  for await (const item of graph.paginate<number>('page/conversations')) items.push(item);
  expect(items).toEqual([1, 2]);
});

test('không thử lại lỗi token', async () => {
  const graph = client([reply(400, { error: { code: 190, message: 'expired' } })]);
  await expect(graph.get('me')).rejects.toMatchObject({ code: 190 });
});

test('dừng sau số lần thử tối đa', async () => {
  let calls = 0;
  const graph = createGraphClient({
    token: 't',
    wait: async () => {},
    fetchFn: async () => (calls++, reply(500, {})),
  });
  await expect(graph.get('me')).rejects.toMatchObject({ status: 500 });
  expect(calls).toBe(3);
});

test('không gửi token sang domain khác', async () => {
  const graph = client([reply(200, { data: [1], paging: { next: 'https://evil.test/2' } })]);
  await expect(async () => {
    for await (const item of graph.paginate('x')) void item;
  }).rejects.toThrow('không thuộc Graph API');
});

test('thông báo lỗi của Meta có chứa token thì token bị che', async () => {
  const graph = createGraphClient({
    token: 'EAABsecret',
    fetchFn: async () =>
      reply(400, { error: { code: 190, message: 'Malformed access token EAABsecret' } }),
  });
  await expect(graph.get('me')).rejects.toThrow(/^Malformed access token …$/);
});
