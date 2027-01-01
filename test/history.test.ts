import { expect, test } from 'vitest';
import { filterHistory, historyRows, listRuns, NO_HISTORY_FILTER } from '../src/services/history';
import { emptyCounts, idleSend } from '../src/storage/sendState';
import type { Campaign, Contact } from '../src/types';
import { customer } from './fixtures';

const campaign = (id: string, patch: Partial<Campaign> = {}): Campaign => ({
  id,
  name: `Đợt ${id}`,
  pageId: '10',
  templateId: 't',
  customText: '',
  recipientKeys: null,
  status: 'DONE',
  template: { name: 'Tết', content: '', hash: id, images: [] },
  total: 3,
  counts: { ...emptyCounts(), sent: 2, failed: 1 },
  failedKeys: [],
  createdAt: 1,
  startedAt: 1,
  endedAt: 2,
  ...patch,
});
const contact = (campaignId: string, at: number, status = 'SENT', error?: string): Contact => ({
  campaignId,
  channel: 'INBOX',
  status,
  at,
  ...(error ? { error } : {}),
});

test('danh sách lần chạy: số còn lại, chiến dịch đang chạy và phiên của bản cũ', () => {
  const counts = { ...emptyCounts(), sent: 1 };
  const state = { ...idleSend(), status: 'PAUSED' as const, runId: 'b', counts };
  const session = { runId: 's', templateName: 'Chỉ quét', status: 'DONE' as const, counts };
  const runs = listRuns(
    [
      campaign('a', { startedAt: 1 }),
      campaign('b', { startedAt: 5, status: 'RUNNING', counts: emptyCounts() }),
      campaign('c', { startedAt: 3, status: 'RUNNING' }),
      campaign('d', { status: 'DRAFT' }),
    ],
    [
      { ...session, startedAt: 4, endedAt: 4 },
      { ...session, runId: 'a', startedAt: 1, endedAt: 1 },
    ],
    state,
  );
  expect(runs.map((r) => [r.id, r.status, r.left, r.scan])).toEqual([
    ['b', 'PAUSED', 2, false],
    ['s', 'DONE', 0, true],
    ['c', 'ENDED', 0, false],
    ['a', 'DONE', 0, false],
  ]);
});

test('lọc theo trạng thái, chiến dịch; tìm theo tên, template, lỗi', () => {
  const people = [
    customer('1', {
      name: 'An',
      contactHistory: [contact('a', 1), contact('b', 9, 'FAILED', 'Lỗi mạng')],
    }),
    customer('2', { name: 'Bình', threadId: '102', contactHistory: [contact('x', 5, 'SKIPPED')] }),
  ];
  const template = { name: 'Hè', content: '', hash: '', images: [] };
  const runs = listRuns([campaign('a'), campaign('b', { template })], [], null);
  const rows = historyRows(people, runs);
  expect(rows.map((r) => [r.name, r.campaign, r.at, r.canOpen])).toEqual([
    ['An', 'Đợt b', 9, false],
    ['Bình', 'Chiến dịch đã xoá', 5, true],
    ['An', 'Đợt a', 1, false],
  ]);
  const at = (patch: object) =>
    filterHistory(rows, { ...NO_HISTORY_FILTER, ...patch }).map((r) => r.at);
  expect(at({})).toEqual([9, 5, 1]);
  expect(at({ status: 'SENT' })).toEqual([1]);
  expect(at({ runId: 'b' })).toEqual([9]);
  expect(at({ text: ' bình' })).toEqual([5]);
  expect(at({ text: 'TẾT' })).toEqual([1]);
  expect(at({ text: 'lỗi mạng' })).toEqual([9]);
  expect(at({ text: 'an', status: 'SKIPPED' })).toEqual([]);
});
