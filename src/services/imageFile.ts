import { MAX_IMAGE_CHARS } from '../storage/images';

const MAX_FILE = 8 * 1024 * 1024;
const MAX_SIDE = 1280;

/** Nén về JPEG, cạnh dài tối đa 1280px. GIF động chỉ còn hình đầu tiên. */
export async function compressImage(file: Blob, name: string): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
    throw new Error(`${name}: chỉ nhận JPG, PNG, WEBP, GIF`);
  }
  if (file.size > MAX_FILE) throw new Error(`${name}: ảnh quá lớn (trên 8MB)`);
  const bitmap = await createImageBitmap(file).catch((cause: unknown) => {
    throw new Error(`${name}: ảnh hỏng, không đọc được`, { cause });
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d')!;
  // JPEG không có nền trong suốt.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.55]) {
    const data = canvas.toDataURL('image/jpeg', quality);
    if (data.length <= MAX_IMAGE_CHARS) return data;
  }
  throw new Error(`${name}: ảnh vẫn quá nặng sau khi nén`);
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(',') as [string, string];
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: /^data:([^;]+)/.exec(head)?.[1] ?? '' });
}
