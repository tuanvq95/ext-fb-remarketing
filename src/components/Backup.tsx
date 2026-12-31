import { useState } from 'react';
import type { Status } from '../App';
import { serialize, type BackupKind, type Strategy } from '../services/backup';
import { customerKey } from '../services/customerService';
import { getCustomersWithHistory, toCustomerFile } from '../storage/customers';
import { getLedger } from '../storage/sendState';
import { getSettings } from '../storage/settings';
import { request } from './request';

const LABELS: Record<BackupKind, string> = { settings: 'Cấu hình', customers: 'Khách hàng' };

async function download(kind: BackupKind) {
  const data =
    kind === 'settings'
      ? await getSettings()
      : toCustomerFile(await getCustomersWithHistory(customerKey), await getLedger());
  const url = URL.createObjectURL(new Blob([serialize(data)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${kind}.export.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Backup({ notify }: { notify: (status: Status) => void }) {
  const [strategy, setStrategy] = useState<Strategy>('merge');

  const restore = async (kind: BackupKind, input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = ''; // cho phép chọn lại cùng file
    if (!file) return;
    const action = strategy === 'merge' ? 'Gộp' : 'THAY THẾ dữ liệu hiện có bằng';
    if (!confirm(`${action} file "${file.name}" (${LABELS[kind]})?`)) return;
    try {
      const count = await request('backup.import', { kind, text: await file.text(), strategy });
      const unit = kind === 'settings' ? 'template' : 'khách';
      notify({ text: `Đã khôi phục: ${count} ${unit}`, error: false });
    } catch (error) {
      notify({ text: error instanceof Error ? error.message : String(error), error: true });
    }
  };

  return (
    <>
      <p className="hint">File khách hàng chứa thông tin cá nhân: không gửi cho người ngoài.</p>
      <div className="row">
        <button className="btn" onClick={() => void download('settings')}>
          Xuất cấu hình
        </button>
        <button className="btn" onClick={() => void download('customers')}>
          Xuất khách hàng
        </button>
      </div>
      <label className="field">
        <span>Cách khôi phục</span>
        <select value={strategy} onChange={(e) => setStrategy(e.target.value as Strategy)}>
          <option value="merge">Gộp</option>
          <option value="replace">Thay thế</option>
        </select>
      </label>
      {(['settings', 'customers'] as const).map((kind) => (
        <label key={kind} className="field">
          <span>Khôi phục {LABELS[kind].toLowerCase()}</span>
          <input type="file" accept=".json" onChange={(e) => void restore(kind, e.target)} />
        </label>
      ))}
    </>
  );
}
