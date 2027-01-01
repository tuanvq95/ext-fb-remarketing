import { useEffect, useState } from 'react';
import { estimateSeconds, measuredSpeed, typicalGap } from '../services/campaignService';
import type { SendState, Settings } from '../types';
import { formatDuration, formatLeft } from './format';

export const LABELS = {
  IDLE: 'Chưa bắt đầu',
  RUNNING: 'Đang chạy',
  PAUSED: 'Tạm dừng',
  DONE: 'Đã xong',
  ENDED: 'Đã kết thúc',
};

/** Trạng thái phiên gửi tin hoặc quét Inbox. */
export function SessionCard({ state, settings }: { state: SendState; settings: Settings }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const { status, counts, scanOnly, total } = state;
  const active = status === 'RUNNING' || status === 'PAUSED';
  const done = Object.values(counts).reduce((a, b) => a + b, 0);
  const left = Math.max(0, total - done);
  const speed = measuredSpeed(state.recent);
  const waiting = status === 'RUNNING' ? state.nextAt - now : 0;
  const estimate = () =>
    formatDuration(estimateSeconds(left, settings.send, typicalGap(state.recent)));

  return (
    <section className="card">
      <h2>{scanOnly ? 'Trạng thái quét Inbox' : 'Phiên hiện tại'}</h2>
      <span className={`badge ${status}`}>{LABELS[status]}</span>
      {active && !scanOnly && (
        <>
          <p className="hint">
            <b>{state.template.name}</b>: {done}/{total} khách
            {speed !== null && ` · ${speed} khách/giờ`}
            {left > 0 && ` · còn khoảng ${estimate()}`}
          </p>
          <progress max={total || 1} value={Math.min(done, total)} aria-label="Tiến độ" />
        </>
      )}
      <p className="hint">
        {scanOnly
          ? `Đã quét ${counts.skipped} hội thoại`
          : `Đã gửi ${counts.sent} · Bỏ qua ${counts.skipped} · Bị chặn ${counts.restricted} · Lỗi ${counts.failed} · Không rõ ${counts.unknown}`}
      </p>
      {active && !scanOnly && state.phase === 'LIST' && (
        <p className="hint">Đang tìm {state.targets?.length ?? 0} khách trong danh sách Inbox</p>
      )}
      {waiting > 0 && <p className="hint">Khách tiếp theo sau {formatLeft(waiting)}</p>}
      {state.message && <p className="warning">{state.message}</p>}
    </section>
  );
}
