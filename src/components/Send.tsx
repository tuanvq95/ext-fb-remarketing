import { useEffect, useMemo, useState } from 'react';
import type { Status } from '../App';
import { customerKey } from '../services/customerService';
import { createSentIndex } from '../services/duplicates';
import { checkRecipient } from '../services/eligibility';
import { contentHash } from '../services/templateService';
import { CUSTOMERS_KEY, getCustomers } from '../storage/customers';
import { getLedger, getSendState, LEDGER_KEY, SEND_KEY } from '../storage/sendState';
import type { Settings } from '../types';
import { InboxSend } from './InboxSend';
import { request } from './request';
import { useStored } from './useStored';

interface Props {
  settings: Settings;
  selected: ReadonlySet<string>;
  notify: (status: Status) => void;
}

const LABELS = {
  IDLE: 'Chưa bắt đầu',
  RUNNING: 'Đang gửi',
  PAUSED: 'Tạm dừng',
  DONE: 'Đã gửi xong',
  ENDED: 'Đã kết thúc',
};

export function Send({ settings, selected, notify }: Props) {
  const customers = useStored(getCustomers, CUSTOMERS_KEY);
  const ledger = useStored(getLedger, LEDGER_KEY);
  const state = useStored(getSendState, SEND_KEY);
  const templates = settings.templates.filter((t) => t.enabled);
  const [templateId, setTemplateId] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const [hash, setHash] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const template = templates.find((t) => t.id === templateId) ?? templates[0];
  const content = template?.content ?? '';

  useEffect(() => {
    void contentHash(content).then(setHash);
  }, [content]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const sentTo = useMemo(() => createSentIndex(customers ?? [], ledger ?? {}), [customers, ledger]);

  const useSelection = onlySelected && selected.size > 0;
  const pool = (customers ?? []).filter(
    (c) => c.pageId === settings.facebook.pageId && (!useSelection || selected.has(customerKey(c))),
  );
  const verdicts = pool.map((c) => ({
    customer: c,
    verdict: checkRecipient(c, content, hash, sentTo(c), now),
  }));
  const eligible = verdicts.filter((v) => v.verdict.ok);
  const restricted = verdicts.filter((v) => !v.verdict.ok && v.verdict.result === 'RESTRICTED');
  const sample = eligible[0];

  const status = state?.status ?? 'IDLE';
  const active = status === 'RUNNING' || status === 'PAUSED';
  const waiting = state && status === 'RUNNING' ? Math.ceil((state.nextAt - now) / 1000) : 0;

  const call = (work: Promise<unknown>) => {
    work.catch((error: Error) => notify({ text: error.message, error: true }));
  };

  const start = () => {
    if (!template) return;
    const { delaySec, batchLimit, dailyLimit } = settings.send;
    const message = [
      `Gửi "${template.name}" cho tối đa ${eligible.length} khách.`,
      `Nghỉ ${delaySec} giây mỗi khách, ${batchLimit} khách/phiên, tối đa ${dailyLimit} khách/ngày.`,
      '',
      sample?.verdict.ok ? sample.verdict.text : template.content,
    ].join('\n');
    if (!confirm(message)) return;
    const keys = useSelection ? [...selected] : null;
    call(request('send.start', { templateId: template.id, keys }));
  };

  if (settings.mode === 'INBOX')
    return <InboxSend settings={settings} selected={selected} notify={notify} />;

  return (
    <>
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
            <p className="preview">{sample?.verdict.ok ? sample.verdict.text : template.content}</p>
            {sample && <p className="hint">Xem trước theo khách: {sample.customer.name}</p>}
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
        <p>
          Đủ điều kiện {eligible.length} | Quá 24 giờ {restricted.length} | Bỏ qua{' '}
          {pool.length - eligible.length - restricted.length}
        </p>
      </section>
      {active && state?.channel === 'INBOX' && (
        <p className="warning">
          Đang có phiên Inbox dở. Chuyển sang chế độ Inbox để chạy tiếp, hoặc Kết thúc.
        </p>
      )}
      <section className="card">
        <h2 role="status">{LABELS[status]}</h2>
        {state && status !== 'IDLE' && (
          <p>
            Đã gửi {state.counts.sent} | Bỏ qua {state.counts.skipped} | Quá hạn{' '}
            {state.counts.restricted} | Lỗi {state.counts.failed} | Không rõ {state.counts.unknown}{' '}
            | Còn {state.queue.length + (state.current ? 1 : 0)}
          </p>
        )}
        {waiting > 0 && <p className="hint">Gửi tiếp sau {waiting} giây</p>}
        {state?.message && <p className="warning">{state.message}</p>}
        <div className="row">
          <button className="btn primary" disabled={active || !eligible.length} onClick={start}>
            Bắt đầu
          </button>
          <button
            className="btn"
            disabled={!active || state?.channel === 'INBOX'}
            onClick={() => call(request(status === 'PAUSED' ? 'send.resume' : 'send.pause'))}
          >
            {status === 'PAUSED' ? 'Tiếp tục' : 'Dừng'}
          </button>
          <button
            className="btn"
            disabled={!active || !state?.queue.length}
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
            disabled={status === 'IDLE'}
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
