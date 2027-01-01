import { useEffect, useState } from 'react';
import type { Status } from '../App';
import { customerKey } from '../services/customerService';
import {
  filterHistory,
  historyRows,
  listRuns,
  NO_HISTORY_FILTER,
  RESULT_LABELS,
  type HistoryFilter,
  type HistoryRow,
  type HistoryRun,
} from '../services/history';
import { CAMPAIGNS_KEY, getCampaigns } from '../storage/campaigns';
import { CUSTOMERS_KEY, getCustomersWithHistory, HISTORY_PREFIX } from '../storage/customers';
import { getSendState, getSessions, SEND_KEY, SESSIONS_KEY } from '../storage/sendState';
import { downloadJson } from './download';
import { Icon } from './Icon';
import { request } from './request';
import { LABELS } from './SessionCard';

export const CLEAR_HISTORY =
  'Xoá toàn bộ lịch sử và các chiến dịch đã chạy? Bản nháp được giữ lại, khách đã nhận vẫn không bị gửi lại.';
const PAGE = 50;
/** Lịch sử nằm ở nhiều key: gộp các thay đổi liền nhau thành một lần đọc. */
const RELOAD_MS = 500;
const KEYS = [CUSTOMERS_KEY, CAMPAIGNS_KEY, SESSIONS_KEY, SEND_KEY];

async function readHistory() {
  const [campaigns, sessions, state, customers] = await Promise.all([
    getCampaigns(),
    getSessions(),
    getSendState(),
    getCustomersWithHistory(customerKey),
  ]);
  const runs = listRuns(campaigns, sessions, state);
  return { runs, rows: historyRows(customers, runs) };
}

function useHistory() {
  const [data, setData] = useState<{ runs: HistoryRun[]; rows: HistoryRow[] } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      timer = undefined;
      void readHistory().then(setData);
    };
    load();
    const onChanged = (changes: object, area: string) => {
      const ours = Object.keys(changes).some(
        (key) => KEYS.includes(key) || key.startsWith(HISTORY_PREFIX),
      );
      if (area === 'local' && ours) timer ??= setTimeout(load, RELOAD_MS);
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => {
      clearTimeout(timer);
      chrome.storage.onChanged.removeListener(onChanged);
    };
  }, []);
  return data;
}

const time = (at: number) => new Date(at).toLocaleString('vi-VN');

function Counts({ run: { scan, counts, left } }: { run: HistoryRun }) {
  if (scan) return <div className="hist-sum">Đã quét {counts.skipped} hội thoại</div>;
  return (
    <div className="hist-sum">
      Đã gửi {counts.sent} · Lỗi {counts.failed} · Bỏ qua {counts.skipped} · Bị chặn{' '}
      {counts.restricted} · Không rõ {counts.unknown} · Còn lại {left}
    </div>
  );
}

export function History({ notify }: { notify: (status: Status) => void }) {
  const data = useHistory();
  const [filter, setFilter] = useState(NO_HISTORY_FILTER);
  const [limit, setLimit] = useState(PAGE);
  const [runLimit, setRunLimit] = useState(PAGE);
  if (!data) return null;

  const { runs, rows } = data;
  const fail = (error: Error) => notify({ text: error.message, error: true });
  const change = (patch: Partial<HistoryFilter>) => {
    setFilter({ ...filter, ...patch });
    setLimit(PAGE);
  };
  const found = filterHistory(rows, filter);
  const chosen = runs.find((run) => run.id === filter.runId);
  const filtering = Boolean(filter.text.trim() || filter.status || filter.runId);

  const exportRows = () =>
    downloadJson('lich-su', {
      exportedAt: Date.now(),
      filter: { ...filter, campaign: chosen?.name ?? '' },
      rows: found.map(({ key, name, campaign, templateName, status, at, error }) => ({
        time: new Date(at).toISOString(),
        customer: name,
        customerKey: key,
        campaign,
        template: templateName,
        status,
        error,
      })),
    });

  return (
    <>
      <section className="card">
        <h2>Lịch sử gửi</h2>
        <div className="row" style={{ marginBottom: 8 }}>
          <select
            aria-label="Trạng thái"
            value={filter.status}
            onChange={(e) => change({ status: e.target.value })}
          >
            <option value="">Mọi trạng thái</option>
            {Object.entries(RESULT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Chiến dịch"
            value={filter.runId}
            onChange={(e) => change({ runId: e.target.value })}
          >
            <option value="">Mọi chiến dịch</option>
            {runs
              .filter((run) => !run.scan)
              .map((run) => (
                <option key={run.id} value={run.id}>
                  {run.name}
                </option>
              ))}
          </select>
        </div>
        <input
          type="search"
          aria-label="Tìm trong lịch sử"
          placeholder="Tìm theo khách, template, lỗi…"
          value={filter.text}
          onChange={(e) => change({ text: e.target.value })}
        />
        <div className="btn-row">
          <button className="btn small" disabled={!found.length} onClick={exportRows}>
            <Icon name="file" /> Xuất JSON
          </button>
          <button
            className="btn small danger"
            disabled={!runs.length && !rows.length}
            onClick={() => {
              if (!confirm(CLEAR_HISTORY)) return;
              request('history.clear')
                .then(() => notify({ text: 'Đã xoá lịch sử', error: false }))
                .catch(fail);
            }}
          >
            <Icon name="trash" /> Xoá lịch sử
          </button>
          {filtering && (
            <button className="btn small" onClick={() => change(NO_HISTORY_FILTER)}>
              <Icon name="x" /> Bỏ lọc
            </button>
          )}
        </div>
        <p className="hint">
          {found.length}/{rows.length} lượt gửi
        </p>
      </section>

      {chosen && (
        <section className="card">
          <h2>Chiến dịch đang xem</h2>
          <Run run={chosen} />
        </section>
      )}

      {!filtering && (
        <section className="card">
          <h2>Chiến dịch</h2>
          {!runs.length && <div className="empty">Chưa có phiên gửi nào.</div>}
          {runs.slice(0, runLimit).map((run) => (
            <Run
              key={run.id}
              run={run}
              onOpen={run.scan ? undefined : () => change({ runId: run.id })}
            />
          ))}
          {runs.length > runLimit && (
            <button className="btn small block" onClick={() => setRunLimit(runLimit + PAGE)}>
              Xem thêm ({runs.length - runLimit})
            </button>
          )}
        </section>
      )}

      <section className="card">
        <h2>Từng khách</h2>
        {!found.length && (
          <div className="empty">
            {rows.length ? 'Không có dòng nào khớp bộ lọc.' : 'Chưa có chi tiết gửi.'}
          </div>
        )}
        {found.slice(0, limit).map((r) => (
          <div key={`${r.key} ${r.runId} ${r.at}`} className="hist">
            <div className="hist-top">
              <span>{time(r.at)}</span>
              <span className={`badge ${r.status}`}>{RESULT_LABELS[r.status] ?? r.status}</span>
              <button
                className="icon-btn"
                aria-label="Mở Inbox"
                disabled={!r.canOpen}
                title={r.canOpen ? 'Mở Inbox' : 'Chưa có ID Inbox hoặc địa chỉ mở ra khách khác'}
                onClick={() => void request('inbox.open', r.key).catch(fail)}
              >
                <Icon name="eye" />
              </button>
            </div>
            <div className="hist-main">{r.name}</div>
            {!filter.runId && <div className="hist-sum">Chiến dịch: {r.campaign}</div>}
            {r.templateName && <div className="hist-sum">Template: {r.templateName}</div>}
            {r.error && <div className="hist-err">{r.error}</div>}
          </div>
        ))}
        {found.length > limit && (
          <button className="btn small block" onClick={() => setLimit(limit + PAGE)}>
            Xem thêm ({found.length - limit})
          </button>
        )}
      </section>
    </>
  );
}

/** Một phiên trong danh sách; onOpen: xem riêng phiên đó. */
function Run({ run, onOpen }: { run: HistoryRun; onOpen?: () => void }) {
  return (
    <div className="hist">
      <div className="hist-top">
        <span>{time(run.startedAt)}</span>
        {run.scan && <span className="tag">Quét</span>}
        <span className={`badge ${run.status}`}>{LABELS[run.status]}</span>
      </div>
      {onOpen ? (
        <button className="link hist-main" onClick={onOpen}>
          {run.name}
        </button>
      ) : (
        <div className="hist-main">{run.name}</div>
      )}
      {run.templateName && <div className="hist-sum">Template: {run.templateName}</div>}
      <Counts run={run} />
    </div>
  );
}
