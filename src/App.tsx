import { useEffect, useState } from 'react';
import { Customers } from './components/Customers';
import { History } from './components/History';
import { Send } from './components/Send';
import { Settings } from './components/Settings';
import { getSettings, SETTINGS_KEY } from './storage/settings';
import type { Settings as SettingsData } from './types';

const TABS = [
  { id: 'send', label: 'Gửi' },
  { id: 'customers', label: 'Khách hàng' },
  { id: 'settings', label: 'Cài đặt' },
  { id: 'history', label: 'Lịch sử' },
] as const;

type TabId = (typeof TABS)[number]['id'];
interface Ui {
  collapsed: boolean;
  tab: TabId;
}
export interface Status {
  text: string;
  error: boolean;
}

const UI_KEY = 'ui';
const READY: Status = { text: 'Sẵn sàng', error: false };

export function App() {
  const [ui, setUi] = useState<Ui>({ collapsed: true, tab: 'settings' });
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [status, setStatus] = useState<Status>(READY);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const updateUi = (patch: Partial<Ui>) =>
    setUi((current) => {
      const next = { ...current, ...patch };
      void chrome.storage.local.set({ [UI_KEY]: next });
      return next;
    });

  useEffect(() => {
    const load = async () => setSettings(await getSettings());
    void load();
    void chrome.storage.local.get(UI_KEY).then((stored) => {
      if (stored[UI_KEY]) setUi(stored[UI_KEY] as Ui);
    });

    // Đồng bộ khi cấu hình đổi ở tab khác.
    const onChanged = (changes: object, area: string) => {
      if (area === 'local' && SETTINGS_KEY in changes) void load();
    };
    const onMessage = (message: { type?: string }) => {
      if (message?.type !== 'sidebar.toggle') return;
      setUi((current) => {
        const next = { ...current, collapsed: !current.collapsed };
        void chrome.storage.local.set({ [UI_KEY]: next });
        return next;
      });
    };
    chrome.storage.onChanged.addListener(onChanged);
    chrome.runtime.onMessage.addListener(onMessage);
    return () => {
      chrome.storage.onChanged.removeListener(onChanged);
      chrome.runtime.onMessage.removeListener(onMessage);
    };
  }, []);

  const tab = TABS.find((t) => t.id === ui.tab) ?? TABS[2];

  return (
    <div className={ui.collapsed ? 'app collapsed' : 'app'}>
      <button
        className="edge-toggle"
        title={ui.collapsed ? 'Mở sidebar' : 'Thu gọn sidebar'}
        onClick={() => updateUi({ collapsed: !ui.collapsed })}
      >
        {ui.collapsed ? '‹' : '›'}
      </button>
      {!ui.collapsed && (
        <aside className="panel" aria-label="Fanpage Remarketing">
          <header className="header">
            <h1>Fanpage Remarketing</h1>
          </header>
          <nav className="tabs">
            {TABS.map((t) => (
              <button
                key={t.id}
                className={t.id === tab.id ? 'tab active' : 'tab'}
                onClick={() => updateUi({ tab: t.id })}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <main className="body">
            {tab.id === 'history' && <History notify={setStatus} />}
            {settings && tab.id === 'send' && (
              <Send settings={settings} selected={selected} notify={setStatus} />
            )}
            {settings && tab.id === 'customers' && (
              <Customers
                mode={settings.mode}
                selected={selected}
                onSelect={setSelected}
                notify={setStatus}
              />
            )}
            {settings && tab.id === 'settings' && (
              <Settings settings={settings} notify={setStatus} />
            )}
          </main>
          <footer className="footer">
            <span className={status.error ? 'dot error' : 'dot'} />
            <span className="grow" role="status">
              {status.text}
            </span>
            <span>
              {settings?.mode === 'INBOX' ? 'Inbox' : 'API'} · v
              {chrome.runtime.getManifest().version}
            </span>
          </footer>
        </aside>
      )}
    </div>
  );
}
