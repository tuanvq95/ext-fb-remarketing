// Gợi ý địa chỉ từ tin nhắn của khách. Chỉ lấy nguyên văn, người dùng xác nhận sau.
const LABEL = /(?:^|\n)\s*(?:địa chỉ|đ\/c|đc|dia chi)\s*(?:là|:|-)?\s*(.{8,})/i;
const PARTS =
  /(?<![\p{L}])(số nhà|ngõ|ngách|hẻm|đường|phố|phường|xã|thôn|ấp|quận|huyện|thị trấn|thị xã|tỉnh|thành phố|tp\.?|q\.?\s?\d+|p\.?\s?\d+)(?![\p{L}])/giu;
const MAX_LENGTH = 200;

export function extractAddress(text: string | undefined): string {
  const value = (text ?? '').normalize('NFC').trim();
  const labelled = LABEL.exec(value)?.[1];
  if (labelled && /\d|đường|phường|xã|quận|huyện|tỉnh/i.test(labelled)) {
    return labelled.split('\n')[0]!.trim().slice(0, MAX_LENGTH);
  }
  // Không có nhãn thì cần số và ít nhất hai thành phần địa chỉ.
  const parts = value.match(PARTS) ?? [];
  if (parts.length < 2 || !/\d/.test(value)) return '';
  return value.replace(/\s+/g, ' ').slice(0, MAX_LENGTH);
}
