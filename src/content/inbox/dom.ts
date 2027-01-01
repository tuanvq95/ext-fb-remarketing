export const textOf = (el: Element): string =>
  ((el as HTMLElement).innerText ?? el.textContent ?? '').trim();

/** Bỏ khoảng trắng và ký tự chọn kiểu emoji (U+FE0F) để so nội dung. */
export const squash = (text: string) => text.normalize('NFC').replace(/\s|\u200B|\uFE0F/g, '');

/** Facebook hiển thị emoji bằng <img alt="☕️"> nên innerText bỏ sót. */
function withEmoji(el: Element): Element {
  const copy = el.cloneNode(true) as Element;
  for (const img of copy.querySelectorAll('img[alt]')) {
    const alt = img.getAttribute('alt')!;
    // Ảnh đại diện và dấu "đã xem" có alt là chữ: không tính.
    if (alt && !/\p{L}/u.test(alt)) img.replaceWith(alt);
  }
  return copy;
}

/** Nội dung tin để so khớp. */
export const contentOf = (el: Element) => squash(withEmoji(el).textContent ?? '');

export const nameOf = (el: Element | null) =>
  el ? (withEmoji(el).textContent ?? '').replace(/\s+/g, ' ').trim() : '';

/** Các chữ trên đầu hội thoại, không tính nút và liên kết (ví dụ tên nhân viên được giao). */
export function headerTexts(header: Element): string[] {
  const copy = withEmoji(header);
  const whole = copy.textContent ?? '';
  copy.querySelectorAll('button, a, [role="button"], [role="menu"]').forEach((el) => el.remove());
  return [whole, copy.textContent ?? '', ...[...copy.querySelectorAll('*')].map(nameOf)]
    .map(squash)
    .filter(Boolean);
}

export const headerShows = (header: Element | null, name: string) =>
  header !== null && squash(name) !== '' && headerTexts(header).includes(squash(name));

export function query(root: ParentNode, selector: string): HTMLElement | null {
  try {
    return root.querySelector<HTMLElement>(selector);
  } catch {
    return null;
  }
}

export function queryAll(selector: string): HTMLElement[] {
  try {
    return [...document.querySelectorAll<HTMLElement>(selector)];
  } catch {
    return [];
  }
}

/**
 * Mở hội thoại của một dòng. Bấm vào tên để sự kiện nổi lên dòng; không bấm liên kết đầu tiên
 * vì trên Business Inbox đó là nút "Chuyển đến thư mục Xong".
 */
export const openRow = (row: HTMLElement, nameSelector: string) =>
  (query(row, nameSelector) ?? row).click();

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Tab chạy nền bị Chrome kéo dài từng nhịp nên phải xét cả giờ thật. */
export async function waitFor(check: () => boolean, timeoutMs: number, stepMs = 200) {
  const deadline = Date.now() + timeoutMs;
  for (let waited = 0; ; waited += stepMs) {
    if (check()) return true;
    if (waited >= timeoutMs || Date.now() >= deadline) return false;
    await sleep(stepMs);
  }
}

const isField = (el: Element): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;

export const composerText = (el: Element) => (isField(el) ? squash(el.value) : contentOf(el));

function placeCaretAtEnd(el: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Dán vào ô soạn đang trống. Chỉ trả về true khi nội dung trong ô đúng y nguyên. */
export async function fill(composer: HTMLElement, text: string): Promise<boolean> {
  const done = () => composerText(composer) === squash(text);
  composer.focus();

  if (isField(composer)) {
    const proto = Object.getPrototypeOf(composer) as object;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(composer, text);
    composer.dispatchEvent(new Event('input', { bubbles: true }));
    return done();
  }

  // Trình soạn của Facebook xử lý paste tốt nhất; không được thì dùng insertText.
  placeCaretAtEnd(composer);
  const data = new DataTransfer();
  data.setData('text/plain', text);
  composer.dispatchEvent(
    new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
  );
  if (await waitFor(done, 1000, 100)) return true;
  if (composerText(composer)) return false; // đã chèn một phần: không chèn thêm
  placeCaretAtEnd(composer);
  text.split('\n').forEach((line, index) => {
    if (index) document.execCommand('insertLineBreak');
    if (line) document.execCommand('insertText', false, line);
  });
  return waitFor(done, 1000, 100);
}

/** Xoá chữ do extension điền. */
export function clear(composer: HTMLElement): void {
  if (isField(composer)) {
    const proto = Object.getPrototypeOf(composer) as object;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(composer, '');
    composer.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  composer.focus();
  window.getSelection()?.selectAllChildren(composer);
  document.execCommand('delete');
}

export function scrollContainer(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (/(auto|scroll)/.test(overflowY) && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}

const WARNING =
  /captcha|checkpoint|tạm thời bị (chặn|hạn chế)|bị hạn chế|temporarily (blocked|restricted)|you're restricted|unusual activity|hoạt động bất thường|couldn't send|không gửi được/i;

/** Cảnh báo của Facebook đang hiện trên trang. */
export function findWarning(): string {
  for (const el of queryAll('[role="alert"], [role="dialog"], [role="alertdialog"]')) {
    const text = textOf(el);
    if (WARNING.test(text)) return text.slice(0, 200);
  }
  return '';
}
