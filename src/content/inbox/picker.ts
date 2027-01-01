import type { SelectorKey } from './selectors';

const ATTRIBUTES = ['data-testid', 'data-pagelet', 'role', 'aria-label', 'contenteditable'];

const quote = (value: string) => value.replace(/["\\]/g, '\\$&');

function describe(el: Element, skip: string[] = []): string {
  const tag = el.tagName.toLowerCase();
  const attributes = ATTRIBUTES.filter((a) => !skip.includes(a) && el.getAttribute(a))
    .map((a) => `[${a}="${quote(el.getAttribute(a)!)}"]`)
    .join('');
  if (attributes) return tag + attributes;
  const classes = [...el.classList].slice(0, 4).map((c) => `.${CSS.escape(c)}`);
  return tag + classes.join('');
}

/** Đường dẫn ngắn nhất từ root chỉ khớp đúng phần tử này. */
function uniquePath(el: Element, root: ParentNode): string {
  const parts: string[] = [];
  for (let node: Element | null = el; node && node !== root; node = node.parentElement) {
    let part = describe(node);
    const siblings = [...(node.parentElement?.children ?? [])].filter((s) => s.matches(part));
    if (siblings.length > 1) {
      const index = [...node.parentElement!.children].indexOf(node) + 1;
      part += `:nth-child(${index})`;
    }
    parts.unshift(part);
    const selector = parts.join(' > ');
    if (root.querySelectorAll(selector).length === 1) return selector;
  }
  return parts.join(' > ');
}

/** Dòng hội thoại: selector phải khớp nhiều dòng giống nhau. */
function listPath(el: Element): { selector: string; element: Element } | null {
  for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
    // Nhãn của từng dòng khác nhau nên không dùng aria-label.
    const selector = describe(node, ['aria-label']);
    const similar: Element[] = [...(node.parentElement?.children ?? [])].filter((s) =>
      s.matches(selector),
    );
    if (similar.length >= 2 || node.matches('[role="row"], [role="listitem"]')) {
      if (document.querySelectorAll(selector).length >= 2) return { selector, element: node };
    }
  }
  return null;
}

export function buildSelector(key: SelectorKey, el: Element, itemSelector = ''): string {
  if (key === 'item') return listPath(el)?.selector ?? '';
  if (key === 'name') {
    const item = itemSelector ? el.closest(itemSelector) : null;
    return item && item !== el ? uniquePath(el, item) : '';
  }
  if (key === 'composer') {
    return uniquePath(el.closest('[contenteditable="true"], textarea') ?? el, document);
  }
  if (key === 'send') return uniquePath(el.closest('[role="button"], button') ?? el, document);
  // Bấm trúng một tin thì lấy cả vùng chứa, vì selector của riêng tin đó sai với khách khác.
  if (key === 'messages') return uniquePath(el.closest('[role="region"]') ?? el, document);
  return uniquePath(el, document);
}

/** Chờ người dùng bấm vào một phần tử trên trang; Esc để huỷ. Cú bấm không tới trang. */
export function pickElement(ignore: Element | null): Promise<Element | null> {
  return new Promise((resolve) => {
    let hovered: HTMLElement | null = null;
    let outline = '';
    const unmark = () => {
      if (hovered) hovered.style.outline = outline;
    };
    const finish = (el: Element | null) => {
      unmark();
      window.removeEventListener('mouseover', over, true);
      window.removeEventListener('click', click, true);
      window.removeEventListener('keydown', key, true);
      resolve(el);
    };
    const over = (event: Event) => {
      unmark();
      hovered = event.target as HTMLElement;
      outline = hovered.style.outline;
      hovered.style.outline = '2px solid #1877f2';
    };
    const click = (event: Event) => {
      const target = event.target as Element;
      if (target === ignore) return; // bấm trong sidebar
      event.preventDefault();
      event.stopImmediatePropagation();
      finish(target);
    };
    const key = (event: KeyboardEvent) => event.key === 'Escape' && finish(null);
    window.addEventListener('mouseover', over, true);
    window.addEventListener('click', click, true);
    window.addEventListener('keydown', key, true);
  });
}
