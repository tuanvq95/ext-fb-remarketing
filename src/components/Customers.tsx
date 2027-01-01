import { useState } from 'react';
import type { Status } from '../App';
import { pageIdFrom } from '../content/inbox/selectors';
import { CUSTOMERS_KEY, getCustomers } from '../storage/customers';
import { getScanState, SCAN_KEY } from '../storage/scanState';
import { getLedger, LEDGER_KEY } from '../storage/sendState';
import type { Settings } from '../types';
import { CustomerList } from './CustomerList';
import { Dashboard } from './Dashboard';
import { Icon } from './Icon';
import { request } from './request';
import { Segmented } from './Segmented';
import { SessionCard } from './SessionCard';
import { useSession } from './useSession';
import { useStored } from './useStored';

interface Props {
  settings: Settings;
  selected: ReadonlySet<string>;
  onSelect: (next: Set<string>) => void;
  notify: (status: Status) => void;
}

const LABELS = {
  IDLE: 'Chưa quét',
  RUNNING: 'Đang quét…',
  PAUSED: 'Tạm dừng',
  DONE: 'Đã quét xong',
  CANCELLED: 'Đã huỷ',
};

export function Customers({ settings, selected, onSelect, notify }: Props) {
  const customers = useStored(getCustomers, CUSTOMERS_KEY) ?? [];
  const scan = useStored(getScanState, SCAN_KEY);
  const ledger = useStored(getLedger, LEDGER_KEY) ?? {};
  const session = useSession(true, notify);
  const [picked, setPicked] = useState<'api' | 'inbox' | null>(null);
  const mode = picked ?? (session.mine ? 'inbox' : 'api');
  const onError = (error: Error) => notify({ text: error.message, error: true });
  const call = (work: Promise<unknown>) => void work.catch(onError);

  const startInbox = (fullScan: boolean) =>
    session.launch(
      request('inbox.scan', {
        pageId: pageIdFrom(location.href, settings.facebook.pageId),
        fullScan,
      }),
    );

  const api = scan?.status ?? 'IDLE';
  const byApi = {
    status: api,
    busy: api === 'RUNNING' || api === 'PAUSED',
    stoppable: api === 'RUNNING' || api === 'PAUSED',
    start: (full: boolean) => call(request('scan.start', { full })),
    pause: () => call(request('scan.pause')),
    resume: () => call(request('scan.resume')),
    stop: () => call(request('scan.cancel')),
  };
  const byInbox = {
    status: session.status,
    busy: session.active,
    stoppable: session.mine,
    start: startInbox,
    pause: session.pause,
    resume: session.resume,
    stop: session.end,
  };
  const control = mode === 'api' ? byApi : byInbox;
  const inboxState = session.state?.scanOnly ? session.state : null;

  return (
    <>
      <section className="card">
        <h2>Cách quét</h2>
        <Segmented
          label="Cách quét"
          value={mode}
          options={[
            { value: 'api', text: 'Bằng API', icon: 'search' },
            { value: 'inbox', text: 'Từ Inbox', icon: 'users' },
          ]}
          onChange={setPicked}
        />
        <p className="hint">
          {mode === 'api'
            ? 'Lấy tên, số điện thoại và địa chỉ từ hội thoại. Cần đăng nhập Meta trong tab Cài đặt.'
            : 'Lấy ID Inbox, ảnh đại diện và khách API không trả về. Mở Inbox của Page và cuộn danh sách lên đầu trước khi quét.'}
        </p>
      </section>

      <section className="card">
        <h2>Điều khiển quét</h2>
        <div className="controls">
          <button
            className="btn primary"
            disabled={control.busy}
            onClick={() => control.start(false)}
          >
            <Icon name="search" /> Quét
          </button>
          <button
            className="btn"
            disabled={control.status !== 'RUNNING'}
            onClick={() => control.pause()}
          >
            <Icon name="pause" /> Tạm dừng
          </button>
          <button
            className="btn"
            disabled={control.status !== 'PAUSED'}
            onClick={() => control.resume()}
          >
            <Icon name="play" /> Tiếp tục
          </button>
          <button
            className="btn danger"
            disabled={!control.stoppable}
            onClick={() => control.stop()}
          >
            <Icon name="stop" /> Dừng
          </button>
          <button className="btn wide" disabled={control.busy} onClick={() => control.start(true)}>
            <Icon name="reset" /> Quét lại toàn bộ
          </button>
        </div>
        <p className="hint">
          {mode === 'inbox' && session.active && !session.mine
            ? 'Đang có phiên gửi trong tab Gửi.'
            : 'Từ lần thứ hai, nút Quét dừng khi gặp các hội thoại không đổi. Có lỗi hoặc thấy thiếu khách thì dùng Quét lại toàn bộ.'}
        </p>
      </section>

      {mode === 'api' && scan && api !== 'IDLE' && (
        <section className="card">
          <h2>Trạng thái quét API</h2>
          <span className={`badge ${api}`}>{LABELS[api]}</span>
          <p className="hint">
            Đã xử lý {scan.stats.total} · Mới {scan.stats.added} · Cập nhật {scan.stats.updated} ·
            Không đổi {scan.stats.unchanged} · Lỗi {scan.stats.failed}
          </p>
          {scan.message && <p className="warning">{scan.message}</p>}
        </section>
      )}
      {mode === 'inbox' && inboxState && session.status !== 'IDLE' && (
        <SessionCard state={inboxState} settings={settings} />
      )}

      <Dashboard customers={customers} ledger={ledger} />
      <CustomerList
        customers={customers}
        ledger={ledger}
        inactiveDays={settings.customers.inactiveDays}
        newSince={Math.max(scan?.startedAt ?? 0, inboxState?.startedAt ?? 0)}
        selected={selected}
        onSelect={onSelect}
        onError={onError}
      />
    </>
  );
}
