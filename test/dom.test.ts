// @vitest-environment jsdom
import { beforeEach, expect, test } from 'vitest';
import { composerText, contentOf, squash } from '../src/content/inbox/dom';
import { buildSelector } from '../src/content/inbox/picker';

// Theo cấu trúc trang Inbox thật: emoji là thẻ img, mỗi tin có data-message-id.
beforeEach(() => {
  document.body.innerHTML = `
    <div role="region" aria-label="Vùng chứa danh sách tin nhắn">
      <img alt="Khách A">
      <div data-message-id="m1"><div dir="auto"><span>Chào bạn<img alt="🥰">. Trà</span><br><span><img alt="☕️"> mới</span></div></div>
      <img alt="Khách A đã xem lúc 09:15">
    </div>
    <div role="textbox" contenteditable="true"><p>Chào <img alt="☕️"></p></div>`;
});

test('đọc được emoji mà Facebook hiển thị bằng ảnh, bỏ qua ảnh khác', () => {
  const content = contentOf(document.querySelector('[role="region"]')!);
  expect(content).toContain(squash('Chào bạn🥰. Trà\n☕ mới'));
  expect(content).not.toContain('KháchA');
  expect(composerText(document.querySelector('[role="textbox"]')!)).toBe(squash('Chào ☕'));
});

test('bấm vào một tin vẫn chọn cả vùng tin nhắn', () => {
  const bubble = document.querySelector('[data-message-id] span')!;
  const selector = buildSelector('messages', bubble);
  expect(document.querySelector(selector)).toBe(document.querySelector('[role="region"]'));
});
