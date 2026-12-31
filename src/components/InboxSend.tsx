import { useEffect, useState } from 'react';
import type { Status } from '../App';
import { runInbox } from '../content/inbox/runner';
import { missingSelectors, pageIdFrom, type Selectors } from '../content/inbox/selectors';
import { getSendState, SEND_KEY } from '../storage/sendState';
import type { Settings } from '../types';
import { request } from './request';
import { useStored } from './useStored';

interface Props {
  settings: Settings;
  selected: ReadonlySet<string>;
  notify: (status: Status) => void;
}

const LABELS = {
  IDLE: 'Chưa bắt đầu',
  RUNNING: 'Đang chạy',
  PAUSED: 'Tạm dừng',
  DONE: 'Đã hết danh sách',
  ENDED: 'Đã kết thúc',
};

export function InboxSend({ settings, selected, notify }: Props) {
  const [onlySelected, setOnlySelected] = useState(false);
  const useSelection = onlySelected && selected.size > 0;
  const state = useStored(getSendState, SEND_KEY);
  const templates = settings.templates.filter((t) => t.enabled);
  const [templateId, setTemplateId] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const template = templates.find((t) => t.id === templateId) ?? templates[0];
  const missing = missingSelectors(settings.inbox.selectors as Selectors);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const fail = (error: Error) => notify({ text: error.message, error: true });
  const call = (work: Promise<unknown>) => void work.catch(fail);
  const launch = (work: Promise<{ runId: string; runner: string }>) =>
    void work.then((run) => runInbox(run, request)).catch(fail);

  const start = (scanOnly: boolean) => {
    const pageId = pageIdFrom(location.href, settings.facebook.pageId);
    if (!scanOnly) {
      if (!template) return;
      const { delaySec, batchLimit, dailyLimit, autoSubmit } = settings.send;
      const message = [
        'CẢNH BÁO: tự động gửi trên Inbox vi phạm điều khoản Meta. Page và tài khoản quản trị',
        'có thể bị KHOÁ VĨNH VIỄN.',
        '',
        `Page ID: ${pageId}`,
        useSelection
          ? `Người nhận: ${selected.size} khách đã chọn`
          : 'Người nhận: MỌI hội thoại trong danh sách',
        `Template: ${template.name}`,
        `Nghỉ ${delaySec} giây, ${batchLimit} khách/phiên, tối đa ${dailyLimit} khách/ngày.`,
        autoSubmit ? 'Extension tự bấm gửi.' : 'Bạn tự bấm gửi từng tin.',
        '',
        template.content,
      ].join('\n');
      if (!confirm(message)) return;
    }
    const keys = useSelection ? [...selected] : null;
    launch(request('inbox.start', { templateId: template?.id ?? '', pageId, scanOnly, keys }));
  };

  const status = state?.channel === 'INBOX' ? state.status : 'IDLE';
  const active = state?.status === 'RUNNING' || state?.status === 'PAUSED';
  const waiting = state && status === 'RUNNING' ? Math.ceil((state.nextAt - now) / 1000) : 0;

  return (
    <>
      {missing.length > 0 && (
        <p className="warning">
          Vào tab Cài đặt, mục "Nhận diện giao diện", chọn: {missing.join('; ')}.
        </p>
      )}
      <section className="card">
        <h2>Nội dung</h2>
        {!template && <p className="hint">Tạo template trong tab Cài đặt trước.</p>}
        {template && (
          <>
            <select value={template.id} onChange={(e) => setTemplateId(e.target.value)}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <p className="preview">{template.content}</p>
          </>
        )}
        <label className="choice">
          <input
            type="checkbox"
            checked={useSelection}
            disabled={!selected.size}
            onChange={(e) => setOnlySelected(e.target.checked)}
          />
          Chỉ gửi {selected.size} khách đã chọn
        </label>
        <p className="hint">
          Mở Inbox của Page, cuộn danh sách lên đầu rồi bắt đầu. Giữ tab này mở.
        </p>
      </section>
      {active && state?.channel === 'API' && (
        <p className="warning">
          Đang có phiên API dở. Chuyển sang chế độ API để chạy tiếp, hoặc Kết thúc.
        </p>
      )}
      <section className="card">
        <h2 role="status">{LABELS[status]}</h2>
        {state && status !== 'IDLE' && (
          <p>
            {state.scanOnly
              ? `Đã quét ${state.counts.skipped} hội thoại`
              : `Đã gửi ${state.counts.sent} | Bỏ qua ${state.counts.skipped} | Lỗi ${state.counts.failed} | Không rõ ${state.counts.unknown}`}
          </p>
        )}
        {waiting > 0 && <p className="hint">Khách tiếp theo sau {waiting} giây</p>}
        {state?.message && status !== 'IDLE' && <p className="warning">{state.message}</p>}
        <div className="row">
          <button
            className="btn primary"
            disabled={active || !template || missing.length > 0}
            onClick={() => start(false)}
          >
            Bắt đầu
          </button>
          <button
            className="btn"
            disabled={active || missing.length > 0}
            onClick={() => start(true)}
          >
            Chỉ quét
          </button>
          <button
            className="btn"
            disabled={!active || state?.channel === 'API'}
            onClick={() =>
              status === 'PAUSED' ? launch(request('inbox.resume')) : call(request('send.pause'))
            }
          >
            {status === 'PAUSED' ? 'Tiếp tục' : 'Dừng'}
          </button>
          <button
            className="btn"
            disabled={!active || state?.scanOnly}
            onClick={() => call(request('send.skip'))}
          >
            Bỏ qua
          </button>
          <button
            className="btn"
            disabled={!active}
            onClick={() => {
              if (confirm('Kết thúc phiên? Không chạy tiếp được.')) call(request('send.end'));
            }}
          >
            Kết thúc
          </button>
          <button
            className="btn"
            disabled={state?.status === 'IDLE'}
            onClick={() => {
              if (confirm('Xoá tiến độ phiên? Khách đã nhận vẫn không bị gửi lại.')) {
                call(request('send.reset'));
              }
            }}
          >
            Reset
          </button>
        </div>
      </section>
    </>
  );
}
