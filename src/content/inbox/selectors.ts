/** Theo trang Business Inbox thật (tiếng Việt), không dùng tên class vì Facebook đổi thường xuyên. */
const DEFAULT_SELECTORS = {
  item: '[data-maiba-contact-id][data-maiba-contact-type="fb_user"]',
  name: '[data-surface$="/lib:thread_title"]',
  header: '[data-pagelet="BizInboxDetailViewHeaderSectionWrapper"]',
  composer: '[contenteditable="true"][role="textbox"][data-lexical-editor="true"]',
  send: '[role="button"][aria-label="Gửi"]',
  messages: '[role="region"][aria-label^="Vùng chứa danh sách tin nhắn"]',
  attach: '[role="button"][aria-label="Đính kèm file"]',
  file: 'input[type="file"]',
  preview: 'img',
  sentImage: 'a[aria-label^="Hình ảnh đính kèm:"]',
};

export const SELECTOR_KEYS = [
  { key: 'item', label: 'Một dòng hội thoại trong danh sách' },
  { key: 'name', label: 'Tên khách trong dòng đó' },
  { key: 'header', label: 'Tên khách trên đầu hội thoại đang mở' },
  { key: 'composer', label: 'Ô soạn tin' },
  { key: 'send', label: 'Nút gửi (gõ sẵn vài chữ để nút hiện ra)' },
  { key: 'messages', label: 'Vùng chứa các tin nhắn' },
  { key: 'attach', label: 'Nút đính kèm file' },
  { key: 'file', label: 'Ô chọn ảnh (thường bị ẩn, bỏ trống nếu không có)' },
  { key: 'preview', label: 'Ảnh đã đính, đang chờ gửi (đính sẵn một ảnh để thấy)' },
  { key: 'sentImage', label: 'Ảnh đã gửi trong vùng tin nhắn' },
] as const;

export type SelectorKey = (typeof SELECTOR_KEYS)[number]['key'];
export type Selectors = Partial<Record<SelectorKey, string>>;

/** Chỉ giữ các mục đã biết và có giá trị. */
export const cleanSelectors = (raw: Record<string, unknown>): Selectors =>
  Object.fromEntries(
    SELECTOR_KEYS.map(({ key }) => [key, raw[key]] as const).filter(
      ([, value]) => typeof value === 'string' && value.trim(),
    ),
  );

/** Mẫu người dùng tự chọn được ưu tiên hơn mẫu mặc định. */
export const withDefaults = (selectors: Selectors): Required<Selectors> => ({
  ...DEFAULT_SELECTORS,
  ...Object.fromEntries(Object.entries(selectors).filter(([, value]) => value)),
});

/** ID hội thoại của một dòng; rỗng nếu dòng không ghi ID. */
export function rowId(row: Element): string {
  const marked =
    row.closest('[data-maiba-contact-id]') ?? row.querySelector('[data-maiba-contact-id]');
  const id = marked?.getAttribute('data-maiba-contact-id') ?? '';
  if (/^\d+$/.test(id)) return id;
  return threadIdFrom(row.querySelector('a[href]')?.getAttribute('href') ?? '');
}

/** ID hội thoại lấy từ URL hoặc liên kết; rỗng nếu không xác định được. */
export function threadIdFrom(href: string): string {
  try {
    const url = new URL(href, 'https://business.facebook.com');
    const param = url.searchParams.get('selected_item_id') ?? url.searchParams.get('thread_id');
    if (param && /^[\w.-]+$/.test(param)) return param;
    return /\/t\/([\w.-]+)/.exec(url.pathname)?.[1] ?? '';
  } catch {
    return '';
  }
}

export const pageIdFrom = (href: string, fallback: string) => {
  const id = new URL(href).searchParams.get('asset_id');
  return id && /^\d+$/.test(id) ? id : fallback;
};
