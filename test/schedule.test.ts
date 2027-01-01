import { expect, test } from 'vitest';
import { nextAllowed, nextSendAt } from '../src/services/schedule';
import { defaultSettings } from '../src/storage/settings';

const at = (day: number, hour: number, minute = 0) =>
  new Date(2027, 0, day, hour, minute).getTime();
const send = (sendFrom: string, sendTo: string) => ({
  ...defaultSettings().send,
  sendFrom,
  sendTo,
});

test('khung giờ trong ngày, hai biên', () => {
  const day = send('08:00', '21:00');
  expect(nextAllowed(at(5, 7, 59), day)).toBe(at(5, 8));
  expect(nextAllowed(at(5, 8), day)).toBe(at(5, 8));
  expect(nextAllowed(at(5, 20, 59), day)).toBe(at(5, 20, 59));
  expect(nextAllowed(at(5, 21), day)).toBe(at(6, 8));
});

test('khung qua nửa đêm; hai giờ bằng nhau là cả ngày', () => {
  const night = send('20:00', '02:00');
  expect(nextAllowed(at(5, 1, 59), night)).toBe(at(5, 1, 59));
  expect(nextAllowed(at(5, 2), night)).toBe(at(5, 20));
  expect(nextAllowed(at(5, 23), night)).toBe(at(5, 23));
  expect(nextAllowed(at(5, 3), send('08:00', '08:00'))).toBe(at(5, 3));
});

test('khách kế: lấy điều kiện chậm nhất', () => {
  const config = { ...send('08:00', '21:00'), maxPerHour: 500, delaySec: 2, sessionBreakMin: 5 };
  const start = at(5, 10);
  // 500 khách/giờ = 7,2 giây tính từ lúc bắt đầu khách trước.
  expect(nextSendAt(start, start + 1000, false, config)).toBe(start + 7200);
  expect(nextSendAt(start, start + 9000, false, config)).toBe(start + 11_000);
  expect(nextSendAt(start, start + 1000, true, config)).toBe(start + 301_000);
  expect(nextSendAt(at(5, 20, 59), at(5, 20, 59) + 59_000, false, config)).toBe(at(6, 8));
});
