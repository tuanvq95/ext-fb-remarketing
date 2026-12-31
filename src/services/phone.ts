// Số di động Việt Nam: 0xxxxxxxxx hoặc +84xxxxxxxxx, cho phép cách, chấm, gạch.
const PHONE = /(?<![\d+])(?:\+?84|0)(?:[ .-]?[35789])(?:[ .-]?\d){8}(?!\d)/;

export function extractPhone(text: string | undefined): string {
  const match = PHONE.exec(text ?? '');
  return match ? match[0].replace(/\D/g, '').replace(/^84/, '0') : '';
}
