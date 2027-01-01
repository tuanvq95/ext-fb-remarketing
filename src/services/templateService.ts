import type { Customer, Template, TemplateImage } from '../types';

export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_LINKS = 10;
export const MAX_IMAGES = 10;

const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g;
const LINK_VARIABLE = /^link(s|[1-9]|10)$/;
/** Biến có giá trị riêng cho từng khách hoặc tại lúc gửi. */
const SEND_VARIABLES = ['customerName', 'phone', 'address', 'date', 'datetime'];

/** Các biến có nút chèn trong màn hình soạn. */
export const VARIABLES = [
  { key: 'customerName', hint: 'Tên khách' },
  { key: 'phone', hint: 'Số điện thoại' },
  { key: 'address', hint: 'Địa chỉ' },
  { key: 'date', hint: 'Ngày gửi, dạng 31/12/2027' },
  { key: 'datetime', hint: 'Ngày giờ gửi' },
  { key: 'custom_text', hint: 'Nội dung nhập thêm trong tab Gửi' },
  { key: 'links', hint: 'Tất cả link, mỗi dòng một link' },
  { key: 'link1', hint: 'Link thứ 1, dùng được tới {{link10}}' },
  { key: 'link2', hint: 'Link thứ 2' },
] as const;

type Body = Pick<Template, 'content' | 'links' | 'linkPosition'>;
type Person = Pick<Customer, 'name' | 'phone' | 'address'>;

const variablesIn = (text: string) => [...text.matchAll(PLACEHOLDER)].map((m) => m[1]!);

/** Thay các biến có giá trị; biến còn lại giữ nguyên. */
const fillIn = (text: string, values: Record<string, string>) =>
  text.replace(PLACEHOLDER, (whole, name: string) =>
    Object.hasOwn(values, name) && values[name] ? values[name] : whole,
  );

/** Link http/https hợp lệ, hoặc chuỗi rỗng. Thiếu https:// thì tự thêm. */
export function normalizeUrl(raw: string): string {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return '';
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) return '';
    // Ngoặc nhọn trong link không được hiểu thành biến.
    return url.href.replace(/[{}]/g, encodeURIComponent);
  } catch {
    return '';
  }
}

export function parseLinks(text: string): { links: string[]; invalid: string[] } {
  const lines = text.split('\n').filter((line) => line.trim());
  return {
    links: [...new Set(lines.map(normalizeUrl).filter(Boolean))],
    invalid: lines.filter((line) => !normalizeUrl(line)).map((line) => line.trim()),
  };
}

/** Ghép link và nội dung nhập thêm. Biến của khách và ngày giờ giữ lại để điền lúc gửi. */
export function compose({ content, links, linkPosition }: Body, customText = ''): string {
  const joined = links.join('\n');
  const text = fillIn(content, {
    ...Object.fromEntries(links.map((link, i) => [`link${i + 1}`, link])),
    links: joined,
    custom_text: customText.trim(),
  });
  // Nội dung đã tự đặt link thì không thêm ở đầu hay cuối nữa.
  if (!links.length || variablesIn(content).some((v) => LINK_VARIABLE.test(v))) return text;
  const parts = linkPosition === 'START' ? [joined, text] : [text, joined];
  return parts.filter((part) => part.trim()).join('\n\n');
}

/** Biến chưa có giá trị sau khi ghép: gửi đi sẽ thiếu với mọi khách. */
export const unresolved = (composed: string) => [
  ...new Set(variablesIn(composed).filter((v) => !SEND_VARIABLES.includes(v))),
];

/** Link đã khai báo nhưng nội dung tự đặt link mà không dùng tới. */
export function unusedLinks({ content, links }: Body): string[] {
  const used = variablesIn(content).filter((v) => LINK_VARIABLE.test(v));
  if (!used.length || used.includes('links')) return [];
  return links.filter((_, i) => !used.includes(`link${i + 1}`));
}

export function validateTemplate(template: Body & Pick<Template, 'name' | 'images'>): string {
  const { name, content, links, images } = template;
  if (!name.trim()) return 'Nhập tên template';
  if (!content.trim() && !links.length && !images.length) return 'Nhập nội dung, link hoặc ảnh';
  if (links.length > MAX_LINKS) return `Tối đa ${MAX_LINKS} link`;
  if (images.length > MAX_IMAGES) return `Tối đa ${MAX_IMAGES} ảnh`;
  const badLink = links.find((link) => !normalizeUrl(link));
  if (badLink !== undefined) return `Link không hợp lệ: ${badLink}`;
  const composed = compose(template);
  for (const variable of unresolved(composed)) {
    if (variable === 'custom_text') continue; // nhập khi gửi
    return LINK_VARIABLE.test(variable)
      ? `Chưa có link cho {{${variable}}}`
      : `Biến không hỗ trợ: {{${variable}}}`;
  }
  if (composed.length > MAX_MESSAGE_LENGTH)
    return `Nội dung và link dài quá ${MAX_MESSAGE_LENGTH} ký tự`;
  return '';
}

/** Điền thông tin khách và ngày giờ vào nội dung đã ghép. */
export function render(
  content: string,
  customer: Person,
  now = new Date(),
): { text: string; missing: string[] } {
  const two = (n: number) => String(n).padStart(2, '0');
  const date = `${two(now.getDate())}/${two(now.getMonth() + 1)}/${now.getFullYear()}`;
  const values: Record<string, string> = {
    customerName: customer.name.trim(),
    phone: customer.phone.trim(),
    address: customer.address.trim(),
    date,
    datetime: `${date} ${two(now.getHours())}:${two(now.getMinutes())}`,
  };
  const missing = variablesIn(content).filter((v) => !Object.hasOwn(values, v) || !values[v]);
  return { text: fillIn(content, values), missing: [...new Set(missing)] };
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Mã băm nội dung mẫu (bỏ khác biệt khoảng trắng), dùng để không gửi lại. */
export const contentHash = (content: string) =>
  sha256(content.normalize('NFC').replace(/\s+/g, ' ').trim());

/**
 * Mã băm gồm chữ, link và ảnh. Chỉ có chữ thì ra đúng mã của bản cũ để sổ đã gửi còn hiệu lực.
 * Đổi thứ tự ảnh vẫn là cùng nội dung.
 */
export async function templateHash(composed: string, images: string[]): Promise<string> {
  if (!images.length) return contentHash(composed);
  const hashes = await Promise.all(images.map(sha256));
  return contentHash(`${composed}\n[images] ${hashes.sort().join(' ')}`);
}

const asText = (value: unknown) => (typeof value === 'string' ? value : '');
const asTime = (value: unknown) => (Number.isFinite(value) ? (value as number) : 0);
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Template của bản cũ thiếu link, ảnh, mô tả: điền giá trị trống. */
export function normalizeTemplate(raw: Record<string, unknown>): Template {
  const list = (value: unknown) => (Array.isArray(value) ? (value as unknown[]) : []);
  return {
    id: asText(raw.id),
    name: asText(raw.name),
    description: asText(raw.description),
    content: asText(raw.content),
    links: list(raw.links).map(asText).map(normalizeUrl).filter(Boolean),
    linkPosition: raw.linkPosition === 'START' ? 'START' : 'END',
    images: list(raw.images)
      .filter(isObject)
      .filter((image) => /^[\w-]{1,64}$/.test(asText(image.id)))
      .map((image): TemplateImage => {
        const url = normalizeUrl(asText(image.url));
        return { id: asText(image.id), name: asText(image.name), ...(url ? { url } : {}) };
      }),
    enabled: raw.enabled !== false,
    createdAt: asTime(raw.createdAt),
    updatedAt: asTime(raw.updatedAt),
  };
}
