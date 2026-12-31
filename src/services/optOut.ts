// Khách yêu cầu ngừng nhận tin. Chỉ bắt cụm rõ ràng để tránh nhận nhầm.
const PHRASE =
  /(đừng|ngừng|dừng|thôi)\s+(gửi|nhắn)\s*(tin|nữa|cho)|không\s+(muốn\s+)?nhận\s+(tin|quảng cáo)|(hủy|huỷ)\s+(đăng ký|nhận tin)|unsubscribe/i;
const WHOLE = /^\s*(stop|dừng|hủy|huỷ)[\s.!]*$/i;

export function isOptOut(text: string | undefined): boolean {
  const value = (text ?? '').normalize('NFC');
  return PHRASE.test(value) || WHOLE.test(value);
}
