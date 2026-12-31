export const textOf = (el: Element): string =>
  ((el as HTMLElement).innerText ?? el.textContent ?? '').trim();

export const squash = (text: string) => text.replace(/[\s\u200B]+/g, '');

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

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function waitFor(check: () => boolean, timeoutMs: number, stepMs = 200) {
  for (let waited = 0; ; waited += stepMs) {
    if (check()) return true;
    if (waited >= timeoutMs) return false;
    await sleep(stepMs);
  }
}

const isField = (el: Element): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;

export const composerText = (el: Element) => squash(isField(el) ? el.value : textOf(el));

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
