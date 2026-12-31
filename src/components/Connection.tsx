import { useCallback, useEffect, useState } from 'react';
import type { Status } from '../App';
import type { ConnectionStatus, Page, Settings } from '../types';
import { request } from './request';

interface Props {
  settings: Settings;
  notify: (status: Status) => void;
}

const LABELS = {
  DISCONNECTED: 'Chưa đăng nhập',
  NEEDS_PAGE: 'Đã đăng nhập, chưa chọn Page',
  CONNECTED: 'Đã kết nối',
};

export function Connection({ settings, notify }: Props) {
  const { appId, pageId } = settings.facebook;
  const [connection, setConnection] = useState<ConnectionStatus | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (work: () => Promise<void>) => {
      setBusy(true);
      try {
        await work();
      } catch (error) {
        notify({ text: error instanceof Error ? error.message : String(error), error: true });
        // Token có thể đã bị xoá do hết hạn.
        setConnection(await request('auth.status').catch(() => null));
      } finally {
        setBusy(false);
      }
    },
    [notify],
  );

  const apply = useCallback(async (next: ConnectionStatus) => {
    setConnection(next);
    setPages(next.state === 'DISCONNECTED' ? [] : await request('pages.list'));
  }, []);

  useEffect(() => {
    void run(async () => apply(await request('auth.status')));
  }, [run, apply, appId]);

  const connected = connection !== null && connection.state !== 'DISCONNECTED';

  return (
    <section className="card">
      <h2>Kết nối API</h2>
      <label className="field">
        <span>Meta App ID</span>
        <input
          key={appId}
          inputMode="numeric"
          defaultValue={appId}
          onBlur={(e) => {
            const value = e.currentTarget.value.trim();
            if (value !== appId) {
              void run(async () => {
                await request('settings.save', { facebook: { appId: value } });
              });
            }
          }}
        />
      </label>
      <p className="hint">
        Redirect URI cần khai báo trong Meta App:{' '}
        <code>{`https://${chrome.runtime.id}.chromiumapp.org/`}</code>
      </p>
      {connection && (
        <p>
          {LABELS[connection.state]}
          {connection.pageName && `: ${connection.pageName}`}
          {connected && connection.expiresAt && (
            <span className="hint">
              {' '}
              (hết hạn {new Date(connection.expiresAt).toLocaleString('vi-VN')})
            </span>
          )}
        </p>
      )}
      {connected && connection.missing.length > 0 && (
        <p className="warning">Thiếu quyền: {connection.missing.join(', ')}</p>
      )}
      {connected && (
        <label className="field">
          <span>Fanpage</span>
          <select
            disabled={busy}
            value={connection.state === 'CONNECTED' ? pageId : ''}
            onChange={(e) => {
              const id = e.target.value;
              void run(async () => apply(await request('pages.select', id)));
            }}
          >
            <option value="" disabled>
              Chọn Page
            </option>
            {pages.map((page) => (
              <option key={page.id} value={page.id}>
                {page.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="row">
        <button
          className="btn primary"
          disabled={busy || !appId}
          onClick={() => void run(async () => apply(await request('auth.login')))}
        >
          {connected ? 'Đăng nhập lại' : 'Đăng nhập Facebook'}
        </button>
        {connected && (
          <>
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setConnection(await request('auth.check'));
                  notify({ text: 'Đã kiểm tra kết nối', error: false });
                })
              }
            >
              Kiểm tra
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => void run(async () => apply(await request('auth.logout')))}
            >
              Đăng xuất
            </button>
          </>
        )}
      </div>
    </section>
  );
}
