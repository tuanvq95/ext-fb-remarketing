// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest';
import { checkSelectors, parseSelectors, pickProblem } from '../src/content/inbox/check';
import { diagnose, maskLabel } from '../src/content/inbox/diagnose';
import { buildSelector } from '../src/content/inbox/picker';
import { cleanSelectors } from '../src/content/inbox/selectors';
import { fakeChrome } from './fakeChrome';

const ROW = (id: string, name: string) => `
  <div data-maiba-contact-id="${id}" data-maiba-contact-type="fb_user" aria-label="Chat với ${name}">
    <span data-surface="/x:1234567/lib:thread_title">${name}</span><p>Xin giá ${name}</p></div>`;
const LIST = `<section>${ROW('900000001', 'Lê Bí Mật')}${ROW('900000002', 'Trần Kín')}</section>`;
const THREAD = `
  <div data-pagelet="BizInboxDetailViewHeaderSectionWrapper"><b id="title">Lê Bí Mật</b></div>
  <div role="region" aria-label="Vùng chứa danh sách tin nhắn với Lê Bí Mật">
    <div data-message-id="m.55555" aria-label="Gửi bởi Lê Bí Mật">nội dung riêng tư</div></div>
  <div id="area">
    <div contenteditable="true" role="textbox" data-lexical-editor="true"></div>
    <i role="button" aria-label="Đính kèm file"></i>
    <i role="button" aria-label="Gắn nhãn cho Lê Bí Mật"></i></div>`;
const $ = (selector: string) => document.querySelector(selector)!;
const states = (own = {}) =>
  Object.fromEntries(checkSelectors(own).map(({ key, state }) => [key, state]));

beforeEach(() => {
  fakeChrome();
  vi.stubGlobal('CSS', { escape: (value: string) => value });
  history.replaceState(null, '', '/latest/inbox/all/?asset_id=10');
  document.body.innerHTML = LIST + THREAD;
});

test('kiểm tra từng mục: thấy, không thấy, chưa kiểm tra được', () => {
  expect(states()).toEqual({
    item: 'found',
    name: 'found',
    header: 'found',
    composer: 'found',
    send: 'later',
    messages: 'found',
    attach: 'found',
    file: 'later',
    preview: 'later',
    sentImage: 'later',
  });
  // Đã gõ chữ mà không có nút gửi thì là thiếu thật.
  $('[role="textbox"]').textContent = 'a';
  expect(states()).toMatchObject({ send: 'missing' });
  expect(states({ header: '.x', file: '.x', item: '[[' })).toMatchObject({
    header: 'missing',
    file: 'missing',
    item: 'missing',
    name: 'later',
  });
  document.body.innerHTML = '';
  expect(states()).toMatchObject({ item: 'missing', header: 'later', composer: 'later' });
  history.replaceState(null, '', '/home');
  const [item] = checkSelectors({});
  expect(item).toEqual({ key: 'item', state: 'later', hint: expect.stringContaining('Inbox') });
});

test('phần tử vừa chọn: mẫu không tìm lại được hoặc sai loại thì báo', () => {
  const item = '[data-maiba-contact-id]';
  const name = $('[data-surface]');
  expect(pickProblem('name', name, '[data-surface]', item)).toBe('');
  expect(pickProblem('name', name, '', item)).toContain('chọn dòng hội thoại trước');
  const text = $('section p');
  text.className = 'chi-mot-dong';
  expect(pickProblem('name', text, 'p.chi-mot-dong', item)).toContain('một khách');
  const title = $('#title');
  expect(pickProblem('header', title, buildSelector('header', title), item)).toBe('');
  expect(pickProblem('header', title, '.khong-co', item)).toContain('Không tìm lại');
  expect(pickProblem('header', title, 'p', item)).toContain('Không tìm lại');
  expect(pickProblem('composer', title, '#title', item)).toContain('không phải ô nhập');
  expect(pickProblem('item', name, '[data-maiba-contact-id="900000001"]', item)).toContain('khác');
  expect(pickProblem('item', name, item, item)).toBe('');
});

test('JSON nhận diện: nhận mẫu đúng, báo mục sai', () => {
  expect(parseSelectors('\uFEFF{"send":" .gui ","item":""}')).toEqual({ send: '.gui' });
  expect(parseSelectors('{}')).toEqual({});
  for (const [text, message] of [
    ['', 'JSON'],
    ['[]', 'đối tượng'],
    ['null', 'đối tượng'],
    ['{"la":"a"}', 'Không có mục "la"'],
    ['{"send":1}', 'chuỗi'],
    ['{"send":"[["}', 'CSS'],
  ] as const) {
    expect(() => parseSelectors(text)).toThrow(message);
  }
  expect(cleanSelectors({ send: '.a', la: 'x', item: 3, name: ' ' })).toEqual({ send: '.a' });
});

test('chẩn đoán không có nội dung tin, tên khách hay ID', () => {
  const report = diagnose({ header: '[aria-label="Chat với Lê Bí Mật"] [data-id="900000001"]' });
  const text = JSON.stringify(report);
  for (const secret of ['Bí Mật', 'Kín', 'riêng tư', 'Xin giá', '900000001', '1234567', '55555']) {
    expect(text).not.toContain(secret);
  }
  expect(report.structure).toContain('  div[data-message-id][aria-label="…"]');
  expect(text).toContain('Vùng chứa danh sách tin nhắn…');
  expect(text).toContain('Đính kèm…');
  expect(text).toContain('[data-maiba-contact-id]');
  expect(report.params).toEqual(['asset_id']);
  expect(report.cut).toBe(false);
  expect([maskLabel('Gửi'), maskLabel('Gửian'), maskLabel('An')]).toEqual(['Gửi', '…', '…']);

  document.body.innerHTML = '<i role="button"></i>'.repeat(50);
  expect(diagnose({}).structure).toEqual([
    'i[role="button"]',
    'i[role="button"]',
    '(thêm 48 phần tử giống dòng trên)',
  ]);
});
