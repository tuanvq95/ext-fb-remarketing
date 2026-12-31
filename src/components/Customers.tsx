import type { Status } from '../App';
import { CUSTOMERS_KEY, getCustomers } from '../storage/customers';
import { getScanState, SCAN_KEY } from '../storage/scanState';
import { getLedger, LEDGER_KEY } from '../storage/sendState';
import type { Mode } from '../types';
import { CustomerList } from './CustomerList';
import { Dashboard } from './Dashboard';
import { request } from './request';
import { useStored } from './useStored';

interface Props {
  mode: Mode;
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

export function Customers({ mode, selected, onSelect, notify }: Props) {
  const customers = useStored(getCustomers, CUSTOMERS_KEY) ?? [];
  const scan = useStored(getScanState, SCAN_KEY);
  const ledger = useStored(getLedger, LEDGER_KEY) ?? {};
  const onError = (error: Error) => notify({ text: error.message, error: true });

  const control = (type: 'scan.start' | 'scan.pause' | 'scan.resume' | 'scan.cancel') => () => {
    request(type).catch((error: Error) => notify({ text: error.message, error: true }));
  };

  const status = scan?.status ?? 'IDLE';
  const busy = status === 'RUNNING' || status === 'PAUSED';

  return (
    <>
      <section className="card">
        <h2>Quét bằng API</h2>
        {mode !== 'API' ? (
          <p className="hint">Ở chế độ Inbox, quét bằng nút "Chỉ quét" trong tab Gửi.</p>
        ) : (
          <>
            <p role="status">{LABELS[status]}</p>
            {scan && status !== 'IDLE' && (
              <p>
                Đã xử lý {scan.stats.total} | Mới {scan.stats.added} | Cập nhật {scan.stats.updated}{' '}
                | Không đổi {scan.stats.unchanged} | Lỗi {scan.stats.failed}
              </p>
            )}
            {scan?.message && <p className="warning">{scan.message}</p>}
            <div className="row">
              <button className="btn primary" disabled={busy} onClick={control('scan.start')}>
                Bắt đầu quét
              </button>
              <button
                className="btn"
                disabled={!busy}
                onClick={control(status === 'PAUSED' ? 'scan.resume' : 'scan.pause')}
              >
                {status === 'PAUSED' ? 'Tiếp tục' : 'Tạm dừng'}
              </button>
              <button className="btn" disabled={!busy} onClick={control('scan.cancel')}>
                Huỷ
              </button>
            </div>
          </>
        )}
      </section>
      <Dashboard customers={customers} ledger={ledger} />
      <CustomerList
        customers={customers}
        selected={selected}
        onSelect={onSelect}
        onError={onError}
      />
    </>
  );
}
