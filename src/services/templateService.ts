import type { Customer } from '../types';

export const VARIABLES = ['customerName', 'phone', 'address'] as const;
export const MAX_MESSAGE_LENGTH = 2000;
const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g;

export function validateTemplate(name: string, content: string): string {
  if (!name.trim()) return 'Nhập tên template';
  if (!content.trim()) return 'Nhập nội dung';
  if (content.length > MAX_MESSAGE_LENGTH) return `Nội dung dài quá ${MAX_MESSAGE_LENGTH} ký tự`;
  for (const match of content.matchAll(PLACEHOLDER)) {
    if (!(VARIABLES as readonly string[]).includes(match[1]!))
      return `Biến không hỗ trợ: ${match[0]}`;
  }
  return '';
}

export function render(content: string, customer: Customer): { text: string; missing: string[] } {
  const values: Record<string, string> = {
    customerName: customer.name,
    phone: customer.phone,
    address: customer.address,
  };
  const missing = new Set<string>();
  const text = content.replace(PLACEHOLDER, (whole, name: string) => {
    const value = values[name]?.trim();
    if (!value) missing.add(name);
    return value || whole;
  });
  return { text, missing: [...missing] };
}

/** Mã băm nội dung mẫu (bỏ khác biệt khoảng trắng), dùng để không gửi lại. */
export async function contentHash(content: string): Promise<string> {
  const normalized = content.normalize('NFC').replace(/\s+/g, ' ').trim();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
