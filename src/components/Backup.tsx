import { useEffect, useRef, useState } from 'react';
import type { Status } from '../App';
import {
  imageIds,
  parseBackup,
  PARTS,
  type Backup as BackupFile,
  type Choices,
  type Mode,
  type Part,
} from '../services/backup';
import { customerKey } from '../services/customerService';
import { collectBackup, getUsage } from '../storage/backup';
import { downloadJson, readFile } from './download';
import { Icon } from './Icon';
import { request } from './request';

const LABELS: Record<Part, string> = {
  settings: 'Cấu hình',
  templates: 'Template',
  customers: 'Khách và tag',
  campaigns: 'Chiến dịch',
  history: 'Lịch sử gửi',
};
const PART_CHARS = 8_000_000;

/** Nội dung từng phần trong file; rỗng là file không có phần đó. */
function describe(file: BackupFile): Record<Part, string> {
  const { settings, customers, campaigns, history } = file;
  const ids = imageIds(settings);
  const missing = ids.filter((id) => !Object.hasOwn(file.images, id)).length;
  const contacts = Object.values(history?.contacts ?? {}).reduce((n, list) => n + list.length, 0);
  const page = settings?.facebook.pageName || settings?.facebook.pageId;
  return {
    settings: settings ? (page ? `Page: ${page}` : 'Chưa có Page') : '',
    templates: settings
      ? `${settings.templates.length} template, ${ids.length} ảnh${missing ? ` (thiếu ${missing} ảnh)` : ''}`
      : '',
    customers: customers ? `${customers.length} khách` : '',
    campaigns: campaigns ? `${campaigns.length} chiến dịch` : '',
    history: history ? `${contacts} lượt gửi` : '',
  };
}

const formatBytes = (bytes: number) =>
  bytes < 1_048_576 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1_048_576).toFixed(1)} MB`;

function Usage() {
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof getUsage>> | null>(null);
  useEffect(() => void getUsage().then(setUsage), []);
  if (!usage) return null;
  return (
    <p className="hint">
      Đang dùng {formatBytes(usage.total)}, trong đó ảnh {formatBytes(usage.images)}.
    </p>
  );
}

export function Backup({ notify }: { notify: (status: Status) => void }) {
  const [withHistory, setWithHistory] = useState(true);
  const [pending, setPending] = useState<{ text: string; file: BackupFile } | null>(null);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [busy, setBusy] = useState(false);
  const [imports, setImports] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      notify({ text: error instanceof Error ? error.message : String(error), error: true });
    }
    setBusy(false);
  };

  const save = () =>
    run(async () => {
      downloadJson('fanpage-remarketing', await collectBackup(withHistory));
      notify({ text: 'Đã xuất file sao lưu', error: false });
    });

  const open = (input: HTMLInputElement) =>
    run(async () => {
      setPending(null);
      const text = await readFile(input);
      if (text === null) return;
      const file = parseBackup(text, customerKey);
      const has = describe(file);
      const mode = (part: Part): [Part, Mode] => [part, has[part] ? 'merge' : 'skip'];
      setChoices(Object.fromEntries(PARTS.map(mode)) as Choices);
      setPending({ text, file });
      notify({ text: 'Đã đọc file, chưa nhập gì', error: false });
    });

  const restore = () =>
    run(async () => {
      if (!pending || !choices) return;
      const replaced = PARTS.filter((part) => choices[part] === 'replace').map((p) => LABELS[p]);
      const warning = `THAY THẾ toàn bộ dữ liệu hiện có của: ${replaced.join(', ')}? Dữ liệu cũ của các phần này sẽ mất.`;
      if (replaced.length && !confirm(warning)) return;
      const id = crypto.randomUUID();
      let parts = 0;
      for (let at = 0; at < pending.text.length; at += PART_CHARS) {
        const text = pending.text.slice(at, at + PART_CHARS);
        await request('backup.part', { id, index: parts, text });
        parts += 1;
      }
      await request('backup.import', { id, parts, choices });
      setPending(null);
      setImports((n) => n + 1);
      notify({ text: 'Đã nhập xong', error: false });
    });

  const has = pending && describe(pending.file);
  const ledger = Object.keys(pending?.file.sentLedger ?? {}).length;
  return (
    <section className="card">
      <h2>Sao lưu &amp; khôi phục</h2>
      <p className="hint">
        Gồm cấu hình, template kèm ảnh, khách, tag, sổ đã gửi và chiến dịch; không có token. File có
        thông tin cá nhân của khách: không gửi cho người ngoài.
      </p>
      <label className="switch">
        <span>Kèm lịch sử gửi từng khách</span>
        <input
          type="checkbox"
          checked={withHistory}
          onChange={(e) => setWithHistory(e.target.checked)}
        />
      </label>
      <div className="btn-row">
        <button className="btn small primary" disabled={busy} onClick={() => void save()}>
          <Icon name="file" /> Xuất file
        </button>
        <button className="btn small" disabled={busy} onClick={() => input.current!.click()}>
          <Icon name="upload" /> Nhập từ file
        </button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".json"
          onChange={(e) => void open(e.target)}
        />
      </div>
      {pending && has && choices && (
        <div className="summary">
          <p>
            {pending.file.exportedAt
              ? `File xuất lúc ${new Date(pending.file.exportedAt).toLocaleString('vi-VN')}`
              : 'File của bản cũ'}
          </p>
          {PARTS.map((part) => (
            <div key={part} className="choice">
              <span className="grow">
                {LABELS[part]}
                <span className="hint block">{has[part] || 'Không có trong file'}</span>
              </span>
              <select
                className="mode"
                aria-label={LABELS[part]}
                disabled={!has[part]}
                value={choices[part]}
                onChange={(e) => setChoices({ ...choices, [part]: e.target.value as Mode })}
              >
                <option value="merge">Gộp</option>
                <option value="replace">Thay thế</option>
                <option value="skip">Không nhập</option>
              </select>
            </div>
          ))}
          <p className="hint">
            Gộp: giữ dữ liệu đang có, chỉ thêm phần còn thiếu. Sổ đã gửi ({ledger} khách) luôn được
            gộp để không gửi trùng.
          </p>
          <div className="actions">
            <button className="btn" disabled={busy} onClick={() => setPending(null)}>
              Huỷ
            </button>
            <button
              className="btn primary"
              disabled={busy || PARTS.every((part) => choices[part] === 'skip')}
              onClick={() => void restore()}
            >
              Nhập
            </button>
          </div>
        </div>
      )}
      <Usage key={imports} />
    </section>
  );
}
