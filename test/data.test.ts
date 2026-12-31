import { beforeEach, expect, test } from 'vitest';
import { handle } from '../src/background/messages';
import { parseCustomers, serialize } from '../src/services/backup';
import { customerKey, upsertCustomers } from '../src/services/customerService';
import { extractPhone } from '../src/services/phone';
import {
  getCustomers,
  getCustomersWithHistory,
  getHistory,
  toCustomerFile,
  toStored,
} from '../src/storage/customers';
import { writeStorage } from '../src/storage/write';
import { customer } from './fixtures';
import { fakeChrome } from './fakeChrome';

beforeEach(() => fakeChrome());

test('extractPhone: chuẩn hoá và bỏ qua chuỗi không hợp lệ', () => {
  expect(extractPhone('sđt 0901 234 567 nhé')).toBe('0901234567');
  expect(extractPhone('+84 901.234.567')).toBe('0901234567');
  expect(extractPhone('mã đơn 09012345678')).toBe('');
  expect(extractPhone('090123456')).toBe('');
  expect(extractPhone(undefined)).toBe('');
});

test('gộp không ghi đè dữ liệu đã sửa và giữ cờ không liên hệ', () => {
  const edited = customer('1', { name: 'Đã sửa', doNotContact: true, lastInboundAt: 200 });
  const [merged, ...rest] = upsertCustomers(
    [edited],
    [customer('1', { name: 'Tên FB', phone: '0901234567', lastInboundAt: 100 })],
  );
  expect(rest).toHaveLength(0);
  expect(merged).toMatchObject({
    name: 'Đã sửa',
    phone: '0901234567',
    doNotContact: true,
    lastInboundAt: 200,
  });
});

test('export rồi import ra dữ liệu giống hệt', async () => {
  const data = [customer('1'), customer('2', { doNotContact: true })];
  const text = serialize(toCustomerFile(data, {}));
  const result = await handle('backup.import', { kind: 'customers', text, strategy: 'replace' });
  expect(result).toEqual({ ok: true, data: 2 });
  expect(await getCustomers()).toEqual(data);
});

test('file hỏng bị từ chối và không ghi gì', async () => {
  await writeStorage({ customers: toStored([customer('1')]) });
  for (const text of ['{', '{"version":2,"data":[]}', '{"version":1,"data":[{"psid":"9"}]}']) {
    const result = await handle('backup.import', { kind: 'customers', text, strategy: 'replace' });
    expect(result.ok).toBe(false);
  }
  expect(await getCustomers()).toHaveLength(1);
  expect(() => parseCustomers('[]')).toThrow();
});

test('thay thế vẫn giữ cờ không liên hệ', async () => {
  await writeStorage({ customers: toStored([customer('1', { doNotContact: true })]) });
  const text = serialize(toCustomerFile([customer('1')], {}));
  await handle('backup.import', { kind: 'customers', text, strategy: 'replace' });
  expect((await getCustomers())[0]?.doNotContact).toBe(true);
});

test('lịch sử lưu riêng: export/import giữ nguyên, xoá khách thì xoá theo', async () => {
  const contact = { campaignId: 'r', channel: 'API' as const, status: 'SENT', at: 1 };
  const data = [customer('1', { contactHistory: [contact] }), customer('2')];
  const text = serialize(toCustomerFile(data, {}));
  await handle('backup.import', { kind: 'customers', text, strategy: 'replace' });
  expect((await getCustomers())[0]?.contactHistory).toEqual([]);
  expect(await getCustomersWithHistory(customerKey)).toEqual(data);

  await handle('customer.delete', '10:1');
  expect(await getHistory('10:1')).toEqual([]);
});
