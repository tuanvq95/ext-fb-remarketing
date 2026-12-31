import type { Status } from '../App';
import { getSessions, SESSIONS_KEY } from '../storage/sendState';
import { request } from './request';
import { useStored } from './useStored';

export function History({ notify }: { notify: (status: Status) => void }) {
  const sessions = useStored(getSessions, SESSIONS_KEY) ?? [];

  return (
    <>
      {!sessions.length && <p className="empty">Chưa có phiên gửi nào.</p>}
      {sessions.map((s) => (
        <section key={s.runId} className="card">
          <h2>{s.templateName}</h2>
          <p className="hint">
            {new Date(s.startedAt).toLocaleString('vi-VN')} ·{' '}
            {s.status === 'DONE' ? 'Xong' : 'Kết thúc sớm'}
          </p>
          <p>
            {s.templateName === 'Chỉ quét'
              ? `Đã quét ${s.counts.skipped} hội thoại`
              : `Đã gửi ${s.counts.sent} | Bỏ qua ${s.counts.skipped} | Quá hạn ${s.counts.restricted} | Lỗi ${s.counts.failed} | Không rõ ${s.counts.unknown}`}
          </p>
        </section>
      ))}
      <button
        className="btn"
        disabled={!sessions.length}
        onClick={() => {
          if (!confirm('Xoá lịch sử? Khách đã nhận vẫn không bị gửi lại.')) return;
          request('history.clear').catch((error: Error) =>
            notify({ text: error.message, error: true }),
          );
        }}
      >
        Xoá lịch sử
      </button>
    </>
  );
}
