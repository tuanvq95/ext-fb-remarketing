import { beforeEach, expect, test } from 'vitest';
import { handle } from '../src/background/messages';
import { upsertCustomers } from '../src/services/customerService';
import { extractPhone } from '../src/services/phone';
import { getCustomers, getHistory, toStored } from '../src/storage/customers';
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

test('lịch sử lưu riêng: xoá khách thì xoá theo', async () => {
  const contact = { campaignId: 'r', channel: 'API' as const, status: 'SENT', at: 1 };
  await writeStorage({ customers: toStored([customer('1')]), 'history:10:1': [contact] });
  expect((await getCustomers())[0]?.contactHistory).toEqual([]);
  expect(await getHistory('10:1')).toEqual([contact]);
  await handle('customer.delete', '10:1');
  expect(await getHistory('10:1')).toEqual([]);
});
