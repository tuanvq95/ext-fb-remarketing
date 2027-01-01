/** Còn lại dạng m:ss hoặc h:mm:ss. */
export function formatLeft(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${hours ? `${hours}:${pad(minutes)}` : minutes}:${pad(total % 60)}`;
}

/** Thời gian ước tính, làm tròn tới phút. */
export function formatDuration(seconds: number): string {
  const total = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return [hours && `${hours} giờ`, (minutes || !hours) && `${minutes} phút`]
    .filter(Boolean)
    .join(' ');
}
