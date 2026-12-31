import type { Status } from '../App';
import { LIMITS } from '../storage/settings';
import type { Settings as SettingsData, SettingsPatch } from '../types';
import { Backup } from './Backup';
import { Connection } from './Connection';
import { request } from './request';
import { SelectorPicker } from './Selectors';
import { Templates } from './Templates';

interface Props {
  settings: SettingsData;
  notify: (status: Status) => void;
}

interface NumberProps {
  label: string;
  value: number;
  range: readonly [number, number];
  onCommit: (value: number) => void;
}

// Chỉ lưu khi rời ô hoặc nhấn Enter, để gõ dở không bị ép về giới hạn.
function NumberField({ label, value, range: [min, max], onCommit }: NumberProps) {
  return (
    <label className="field">
      <span>
        {label} ({min}–{max})
      </span>
      <input
        key={value}
        type="number"
        min={min}
        max={max}
        defaultValue={value}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={(e) => {
          const input = e.currentTarget;
          if (input.value === '') input.value = String(value);
          else if (Number(input.value) !== value) onCommit(Number(input.value));
        }}
      />
    </label>
  );
}

export function Settings({ settings, notify }: Props) {
  const { mode, send, inbox } = settings;

  const run = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      notify({ text: done, error: false });
    } catch (error) {
      notify({ text: error instanceof Error ? error.message : String(error), error: true });
    }
  };
  const save = (patch: SettingsPatch) =>
    run(() => request('settings.save', patch), 'Đã lưu cấu hình');

  const sendField = (label: string, key: keyof typeof LIMITS.send) => (
    <NumberField
      label={label}
      value={send[key]}
      range={LIMITS.send[key]}
      onCommit={(value) => save({ send: { [key]: value } })}
    />
  );
  const inboxField = (label: string, key: keyof typeof LIMITS.inbox) => (
    <NumberField
      label={label}
      value={inbox[key]}
      range={LIMITS.inbox[key]}
      onCommit={(value) => save({ inbox: { [key]: value } })}
    />
  );

  return (
    <>
      <section className="card">
        <h2>Chế độ</h2>
        {(['API', 'INBOX'] as const).map((value) => (
          <label key={value} className="choice">
            <input
              type="radio"
              name="mode"
              checked={mode === value}
              onChange={() => save({ mode: value })}
            />
            {value === 'API' ? 'API chính thức của Meta' : 'Inbox (thao tác trên trang)'}
          </label>
        ))}
        {mode === 'INBOX' && (
          <p className="warning">
            Tự động hoá Inbox vi phạm điều khoản Meta: Page và tài khoản quản trị có thể bị khoá
            vĩnh viễn.
          </p>
        )}
      </section>

      {mode === 'API' && <Connection settings={settings} notify={notify} />}

      <Templates templates={settings.templates} notify={notify} />

      <section className="card">
        <h2>Cấu hình gửi</h2>
        {sendField('Nghỉ giữa hai khách, giây', 'delaySec')}
        {sendField('Số khách mỗi phiên', 'batchLimit')}
        {sendField('Nghỉ giữa phiên, phút', 'sessionBreakMin')}
        {sendField('Số khách tối đa mỗi ngày', 'dailyLimit')}
        {sendField('Chờ khi có cảnh báo, phút', 'cooldownMin')}
        {mode === 'INBOX' && (
          <label className="choice">
            <input
              type="checkbox"
              checked={send.autoSubmit}
              onChange={(e) => save({ send: { autoSubmit: e.target.checked } })}
            />
            Tự động bấm gửi
          </label>
        )}
      </section>

      {mode === 'INBOX' && <SelectorPicker settings={settings} notify={notify} />}

      {mode === 'INBOX' && (
        <section className="card">
          <h2>Cuộn danh sách</h2>
          {inboxField('Cuộn không có khách mới thì dừng, lần', 'maxEmptyScrolls')}
          {inboxField('Chờ tải sau khi cuộn, giây', 'scrollWaitSec')}
        </section>
      )}

      <section className="card">
        <h2>Dữ liệu</h2>
        <Backup notify={notify} />
        <button
          className="btn"
          onClick={() => {
            if (!confirm('Đưa cấu hình về mặc định? Template và kết nối được giữ lại.')) return;
            void run(() => request('settings.reset'), 'Đã reset cấu hình');
          }}
        >
          Reset cấu hình về mặc định
        </button>
      </section>
    </>
  );
}
