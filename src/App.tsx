import { useCallback, useEffect, useRef, useState } from 'react';
import { Customers } from './components/Customers';
import { History } from './components/History';
import { Icon } from './components/Icon';
import { Send } from './components/Send';
import { Settings } from './components/Settings';
import { TemplateEditor } from './components/TemplateEditor';
import { BLANK_TEMPLATE } from './components/Templates';
import { useStored } from './components/useStored';
import { getScanState, SCAN_KEY } from './storage/scanState';
import { getSendState, SEND_KEY } from './storage/sendState';
import { getSettings, SETTINGS_KEY } from './storage/settings';
import type { Settings as SettingsData, TemplateInput } from './types';

const TABS = [
  { id: 'send', label: 'Gửi', icon: 'send' },
  { id: 'customers', label: 'Khách', icon: 'users' },
  { id: 'settings', label: 'Cài đặt', icon: 'sliders' },
  { id: 'history', label: 'Lịch sử', icon: 'file' },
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
/** Thông báo thường tự mất; báo lỗi thì giữ tới thông báo sau. */
const STATUS_MS = 2000;

export function App() {
  const [ui, setUi] = useState<Ui>({ collapsed: true, tab: 'settings' });
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [status, setStatus] = useState<Status>(READY);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<TemplateInput | null>(null);
  const send = useStored(getSendState, SEND_KEY);
  const scan = useStored(getScanState, SCAN_KEY);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const updateUi = (patch: Partial<Ui>) =>
    setUi((current) => {
      const next = { ...current, ...patch };
      void chrome.storage.local.set({ [UI_KEY]: next });
      return next;
    });
  const openTab = (tab: TabId) => updateUi({ tab });
  const openEditor = (template: TemplateInput) => {
    setEditing((current) => current ?? template);
    openTab('settings');
  };
  const notify = useCallback((next: Status) => setStatus(next), []);

  useEffect(() => {
    if (status === READY || status.error) return;
    const timer = setTimeout(() => setStatus(READY), STATUS_MS);
    return () => clearTimeout(timer);
  }, [status]);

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
  const hidden = ui.collapsed || picking;
  // Chỉ dựng nội dung khi panel được mở lần đầu; sau đó giữ lại để không mất nội dung đang gõ.
  const [opened, setOpened] = useState(false);
  if (!hidden && !opened) setOpened(true);
  // Tab Gửi và màn hình soạn template được giữ lại khi sang tab khác, để không mất phần đang nhập.
  const [sendOpened, setSendOpened] = useState(false);
  if (tab.id === 'send' && !sendOpened) setSendOpened(true);

  const body = useRef<HTMLElement>(null);
  const isEditing = editing !== null;
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [tab.id, isEditing]);

  const sending = send?.status === 'RUNNING' && !send.scanOnly;
  const scanning = scan?.status === 'RUNNING' || (send?.status === 'RUNNING' && send.scanOnly);
  const busy = sending ? 'Đang gửi tin' : scanning ? 'Đang quét khách' : '';
  const dot = status.error ? 'dot err' : busy ? 'dot warn' : 'dot';
  const toggle = () => updateUi({ collapsed: !ui.collapsed });

  return (
    <div className={hidden ? 'app collapsed' : 'app'}>
      <aside className="panel" aria-label="Fanpage Remarketing" inert={hidden}>
        {opened && (
          <>
            <header className="header">
              <h1>Fanpage Remarketing</h1>
              <button className="icon-btn" title="Thu gọn" onClick={toggle}>
                <Icon name="chevronLeft" size={18} />
              </button>
            </header>
            <nav className="tabs">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  className={t.id === tab.id ? 'tab active' : 'tab'}
                  onClick={() => openTab(t.id)}
                >
                  <Icon name={t.icon} /> {t.label}
                </button>
              ))}
            </nav>
            <main className="body" ref={body}>
              {settings && sendOpened && (
                <div className="pane" hidden={tab.id !== 'send'}>
                  <Send
                    settings={settings}
                    selected={selected}
                    onOpenCustomers={() => openTab('customers')}
                    onAddTemplate={() => openEditor(BLANK_TEMPLATE)}
                    notify={notify}
                  />
                </div>
              )}
              {settings && tab.id === 'customers' && (
                <Customers
                  settings={settings}
                  selected={selected}
                  onSelect={setSelected}
                  notify={notify}
                />
              )}
              {editing && (
                <div className="pane" hidden={tab.id !== 'settings'}>
                  <TemplateEditor
                    initial={editing}
                    onClose={() => setEditing(null)}
                    notify={notify}
                  />
                </div>
              )}
              {!editing && settings && tab.id === 'settings' && (
                <Settings
                  settings={settings}
                  notify={notify}
                  onPicking={setPicking}
                  onEditTemplate={openEditor}
                />
              )}
              {tab.id === 'history' && <History notify={notify} />}
            </main>
            <footer className="footer">
              <span className={dot} />
              <span className="grow" role="status">
                {status.error ? status.text : busy || status.text}
              </span>
              <span>v{chrome.runtime.getManifest().version}</span>
            </footer>
          </>
        )}
      </aside>
      {!picking && (
        <button
          className="edge-toggle"
          title={ui.collapsed ? 'Mở sidebar' : 'Thu gọn sidebar'}
          onClick={toggle}
        >
          <Icon name={ui.collapsed ? 'chevronRight' : 'chevronLeft'} size={16} />
        </button>
      )}
    </div>
  );
}
