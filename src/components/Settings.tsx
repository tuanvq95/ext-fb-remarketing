import type { Status } from '../App';
import { LIMITS } from '../storage/settings';
import type { Settings as SettingsData, SettingsPatch, TemplateInput } from '../types';
import { Backup } from './Backup';
import { Connection } from './Connection';
import { CLEAR_HISTORY } from './History';
import { Icon } from './Icon';
import { request } from './request';
import { SelectorPicker } from './Selectors';
import { Templates } from './Templates';

interface Props {
  settings: SettingsData;
  notify: (status: Status) => void;
  onPicking: (picking: boolean) => void;
  onEditTemplate: (template: TemplateInput) => void;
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
      <span>{label}</span>
      <input
        key={value}
        type="number"
        title={`Từ ${min} đến ${max}`}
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

export function Settings({ settings, notify, onPicking, onEditTemplate }: Props) {
  const { send, inbox, customers } = settings;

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

  const timeField = (label: string, key: 'sendFrom' | 'sendTo') => (
    <label className="field">
      <span>{label}</span>
      <input
        key={send[key]}
        type="time"
        defaultValue={send[key]}
        onBlur={(e) => {
          const input = e.currentTarget;
          if (!input.value) input.value = send[key];
          else if (input.value !== send[key]) void save({ send: { [key]: input.value } });
        }}
      />
    </label>
  );

  return (
    <>
      <Connection settings={settings} notify={notify} />

      <Templates templates={settings.templates} onEdit={onEditTemplate} notify={notify} />

      <section className="card">
        <h2>Cấu hình gửi</h2>
        <div className="row">
          {sendField('Tốc độ tối đa (khách/giờ)', 'maxPerHour')}
          {sendField('Nghỉ tối thiểu (giây)', 'delaySec')}
        </div>
        <div className="row">
          {sendField('Khách tối đa/phiên', 'batchLimit')}
          {sendField('Nghỉ giữa phiên (phút)', 'sessionBreakMin')}
        </div>
        <div className="row">
          {sendField('Khách tối đa/ngày', 'dailyLimit')}
          {sendField('Chờ khi cảnh báo (phút)', 'cooldownMin')}
        </div>
        <div className="row">
          {timeField('Gửi từ', 'sendFrom')}
          {timeField('Đến', 'sendTo')}
        </div>
        <p className="hint">Ngoài khung giờ thì chờ. Hai giờ bằng nhau là gửi cả ngày.</p>
        <label className="switch">
          <span>Tự động bấm gửi</span>
          <input
            type="checkbox"
            checked={send.autoSubmit}
            onChange={(e) => save({ send: { autoSubmit: e.target.checked } })}
          />
        </label>
        <h2 className="sub">Khách và quét Inbox</h2>
        <NumberField
          label="Coi là lâu không nhắn sau (ngày)"
          value={customers.inactiveDays}
          range={LIMITS.customers.inactiveDays}
          onCommit={(inactiveDays) => save({ customers: { inactiveDays } })}
        />
        <div className="row">
          {inboxField('Cuộn trống thì dừng (lần)', 'maxEmptyScrolls')}
          {inboxField('Chờ sau khi cuộn (giây)', 'scrollWaitSec')}
        </div>
        <label className="switch">
          <span>Tự quét bổ sung khi mở trình duyệt</span>
          <input
            type="checkbox"
            checked={customers.autoSync}
            onChange={(e) => save({ customers: { autoSync: e.target.checked } })}
          />
        </label>
        <p className="hint">Phải tự đăng nhập lại được với Meta; nếu không, tab Khách sẽ báo.</p>
      </section>

      <SelectorPicker settings={settings} notify={notify} onPicking={onPicking} />

      <Backup notify={notify} />

      <section className="card">
        <h2>Quản lý dữ liệu</h2>
        <button
          className="btn block"
          onClick={() => {
            if (
              !confirm(
                'Đưa cấu hình về mặc định? Template, kết nối và phần tử đã chọn được giữ lại.',
              )
            )
              return;
            void run(() => request('settings.reset'), 'Đã reset cấu hình');
          }}
        >
          <Icon name="reset" /> Reset cấu hình về mặc định
        </button>
        <button
          className="btn danger block"
          onClick={() => {
            if (confirm(CLEAR_HISTORY)) void run(() => request('history.clear'), 'Đã xoá lịch sử');
          }}
        >
          <Icon name="trash" /> Xoá lịch sử gửi
        </button>
      </section>
    </>
  );
}
