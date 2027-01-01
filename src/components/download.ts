import { serialize } from '../services/backup';

/** Tên file có ngày và đuôi .export.json, là loại file không được đưa vào Git. */
export function downloadJson(name: string, data: unknown): void {
  const url = URL.createObjectURL(new Blob([serialize(data)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-${new Date().toLocaleDateString('sv-SE')}.export.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Lấy nội dung file vừa chọn; null nếu không chọn. */
export async function readFile(input: HTMLInputElement): Promise<string | null> {
  const file = input.files?.[0];
  const text = file ? await file.text() : null;
  input.value = ''; // cho phép chọn lại cùng file
  return text;
}
