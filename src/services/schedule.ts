import type { SendConfig } from '../types';

const HOUR_MS = 3_600_000;

const minutesOf = (time: string) => {
  const [hour, minute] = time.split(':').map(Number);
  return hour! * 60 + minute!;
};

/** Mốc sớm nhất từ `at` nằm trong khung giờ gửi. Hai đầu bằng nhau nghĩa là cả ngày. */
export function nextAllowed(at: number, { sendFrom, sendTo }: SendConfig): number {
  const from = minutesOf(sendFrom);
  const to = minutesOf(sendTo);
  if (from === to) return at;
  const date = new Date(at);
  const minute = date.getHours() * 60 + date.getMinutes();
  // from > to là khung qua nửa đêm, ví dụ 20:00–02:00.
  const inside = from < to ? minute >= from && minute < to : minute >= from || minute < to;
  if (inside) return at;
  const open = new Date(at);
  open.setHours(Math.floor(from / 60), from % 60, 0, 0);
  if (open.getTime() <= at) open.setDate(open.getDate() + 1);
  return open.getTime();
}

/** Mốc được gửi khách kế: theo điều kiện chậm nhất trong nghỉ, tốc độ tối đa và khung giờ. */
export function nextSendAt(
  startedAt: number,
  finishedAt: number,
  batchDone: boolean,
  send: SendConfig,
): number {
  const rest = batchDone ? send.sessionBreakMin * 60_000 : send.delaySec * 1000;
  const paced = startedAt + Math.ceil(HOUR_MS / send.maxPerHour);
  return nextAllowed(Math.max(finishedAt + rest, paced), send);
}
