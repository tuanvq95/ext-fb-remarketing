import { checkSelectors } from './check';
import { query } from './dom';
import { withDefaults, type Selectors } from './selectors';

const MAX_LINES = 1500;
/** Trong các dòng giống nhau liền kề chỉ ghi lại chừng này. */
const SAME_LINES = 2;

const SKIP = 'script, style, link, noscript, svg, #fanpage-remarketing-root';
const ATTRIBUTES = [
  'role',
  'type',
  'contenteditable',
  'data-lexical-editor',
  'data-pagelet',
  'data-surface',
  'data-testid',
  'data-maiba-contact-type',
  'aria-disabled',
];
/** Giá trị là ID hoặc có thể chứa dữ liệu khách: chỉ ghi là có. */
const PRESENCE = ['data-maiba-contact-id', 'data-message-id'];
/** Phần đầu của các nhãn giao diện. Nhãn khác có thể là tên khách nên bị ẩn. */
const LABELS =
  /^(Gửi|Đính kèm|Vùng chứa danh sách tin nhắn|Hình ảnh đính kèm|Tin nhắn|Nhập tin|Trả lời|Gỡ|Xóa|Xoá|Send|Attach|Message|Reply|Remove)(?!\p{L})/u;

export const maskLabel = (label: string) => {
  const known = LABELS.exec(label)?.[0] ?? '';
  return known === label ? label : `${known}…`;
};

const maskValue = (value: string) =>
  /^[\w./:-]{1,120}$/.test(value) ? value.replace(/\d{4,}/g, '#') : '…';

/** Mẫu tự chọn có thể chứa nhãn hoặc ID lấy từ trang. */
const maskSelector = (selector: string) =>
  selector
    .replace(/(\[aria-label[~|^$*]?=)"((?:[^"\\]|\\.)*)"/g, (_, start: string, label: string) => {
      return `${start}"${maskLabel(label)}"`;
    })
    .replace(/\d{4,}/g, '#');

interface Block {
  line: string;
  inner: Block[];
}

function describe(el: Element, hideLabel: boolean): string {
  const parts = ATTRIBUTES.filter((a) => el.hasAttribute(a)).map(
    (a) => `[${a}="${maskValue(el.getAttribute(a)!)}"]`,
  );
  for (const name of PRESENCE) if (el.hasAttribute(name)) parts.push(`[${name}]`);
  const label = el.getAttribute('aria-label');
  if (label) parts.push(`[aria-label="${hideLabel ? '…' : maskLabel(label)}"]`);
  const media = el.matches('img, input, textarea');
  return parts.length || media ? el.tagName.toLowerCase() + parts.join('') : '';
}

/** Phần tử không có thuộc tính đáng chú ý thì bỏ qua, con của nó được đưa lên. */
function outline(el: Element, secret: Set<Element>, hideLabel: boolean): Block[] {
  if (el.matches(SKIP)) return [];
  const line = describe(el, hideLabel);
  const hideInside = hideLabel || secret.has(el);
  const inner = [...el.children].flatMap((child) => outline(child, secret, hideInside));
  return line ? [{ line, inner }] : inner;
}

function print(blocks: Block[], depth: number, out: string[]): void {
  let same = 0;
  blocks.forEach((block, index) => {
    same = blocks[index - 1]?.line === block.line ? same + 1 : 1;
    const indent = '  '.repeat(depth);
    if (same <= SAME_LINES) {
      out.push(indent + block.line);
      print(block.inner, depth + 1, out);
    } else if (blocks[index + 1]?.line !== block.line) {
      out.push(`${indent}(thêm ${same - SAME_LINES} phần tử giống dòng trên)`);
    }
  });
}

/**
 * Cấu trúc trang để tìm lỗi nhận diện. Không có chữ nào trên trang: không nội dung tin nhắn,
 * không tên khách, không ID.
 */
export function diagnose(own: Selectors) {
  const s = withDefaults(own);
  const secret = new Set<Element>(
    [s.item, s.header, s.messages].flatMap((selector) => {
      try {
        return [...document.querySelectorAll(selector)];
      } catch {
        return [];
      }
    }),
  );
  const lines: string[] = [];
  print(outline(document.body, secret, false), 0, lines);
  const url = new URL(location.href);
  return {
    extension: chrome.runtime.getManifest().version,
    at: new Date().toISOString(),
    page: url.hostname + url.pathname.replace(/\d{4,}/g, '#'),
    params: [...url.searchParams.keys()],
    language: document.documentElement.lang,
    window: `${innerWidth}x${innerHeight}`,
    hasMain: query(document, '[role="main"]') !== null,
    checks: checkSelectors(own).map(({ key, state }) => ({
      key,
      state,
      own: own[key] ? maskSelector(own[key]) : null,
    })),
    cut: lines.length > MAX_LINES,
    structure: lines.slice(0, MAX_LINES),
  };
}
