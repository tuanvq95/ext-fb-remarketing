export const SELECTOR_KEYS = [
  { key: 'item', label: 'Một dòng hội thoại trong danh sách', required: true },
  { key: 'name', label: 'Tên khách trong dòng đó', required: true },
  { key: 'header', label: 'Tên khách trên đầu hội thoại đang mở', required: true },
  { key: 'composer', label: 'Ô soạn tin', required: true },
  { key: 'send', label: 'Nút gửi (gõ sẵn vài chữ để nút hiện ra)', required: true },
  { key: 'messages', label: 'Vùng chứa các tin nhắn', required: true },
] as const;

export type SelectorKey = (typeof SELECTOR_KEYS)[number]['key'];
export type Selectors = Partial<Record<SelectorKey, string>>;

export const missingSelectors = (selectors: Selectors) =>
  SELECTOR_KEYS.filter((s) => s.required && !selectors[s.key]).map((s) => s.label);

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
