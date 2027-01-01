import { useRef, useState } from 'react';
import type { Status } from '../App';
import {
  checkSelectors,
  parseSelectors,
  pickProblem,
  type CheckResult,
} from '../content/inbox/check';
import { diagnose } from '../content/inbox/diagnose';
import { sleep } from '../content/inbox/dom';
import { buildSelector, pickElement } from '../content/inbox/picker';
import {
  SELECTOR_KEYS,
  withDefaults,
  type SelectorKey,
  type Selectors,
} from '../content/inbox/selectors';
import type { Settings } from '../types';
import { downloadJson, readFile } from './download';
import { Icon } from './Icon';
import { request } from './request';

const STATES = { found: 'Tìm thấy', missing: 'Không thấy', later: 'Chưa kiểm tra được' };
const MARKS = { found: '✓', missing: '✗', later: '–' };

interface Props {
  settings: Settings;
  notify: (status: Status) => void;
  /** Panel thu gọn trong lúc chọn để không che trang. */
  onPicking: (picking: boolean) => void;
}

export function SelectorPicker({ settings, notify, onPicking }: Props) {
  const own: Selectors = settings.inbox.selectors;
  const selectors = withDefaults(own);
  const [results, setResults] = useState<CheckResult[] | null>(null);
  const file = useRef<HTMLInputElement>(null);
  /** null là chưa sửa. */
  const [json, setJson] = useState<string | null>(null);
  const fail = (error: unknown) =>
    notify({ text: error instanceof Error ? error.message : String(error), error: true });
  const save = (patch: Parameters<typeof request<'settings.save'>>[1], done: string) =>
    request('settings.save', patch)
      .then(() => {
        setResults(null);
        setJson(null);
        notify({ text: done, error: false });
      })
      .catch(fail);

  const pick = async (key: SelectorKey) => {
    notify({ text: 'Bấm vào phần tử trên trang (Esc để huỷ)', error: false });
    onPicking(true);
    const element = await pickElement(document.getElementById('fanpage-remarketing-root'));
    // Chờ trang bỏ hiệu ứng khi rê chuột rồi mới tạo và thử lại mẫu.
    if (element) await sleep(300);
    onPicking(false);
    if (!element) return notify({ text: 'Đã huỷ chọn', error: false });
    const selector = buildSelector(key, element, selectors.item);
    const problem = pickProblem(key, element, selector, selectors.item);
    if (problem) return notify({ text: `Chưa lưu. ${problem}`, error: true });
    await save({ inbox: { selectors: { ...own, [key]: selector } } }, 'Đã lưu phần tử');
  };

  const check = () => {
    const all = checkSelectors(own);
    setResults(all);
    const missing = all.filter((r) => r.state === 'missing').length;
    const later = all.filter((r) => r.state === 'later').length;
    const rest = later ? `, ${later} mục chưa kiểm tra được` : '';
    notify({
      text: missing ? `Không thấy ${missing} mục${rest}` : `Không có mục nào sai${rest}`,
      error: missing > 0,
    });
  };

  const saveJson = () => {
    try {
      void save({ inbox: { selectors: parseSelectors(json ?? '') } }, 'Đã lưu nhận diện');
    } catch (error) {
      fail(error);
    }
  };

  return (
    <section className="card">
      <h2>Nhận diện giao diện Inbox</h2>
      <p className="hint">
        Mở một hội thoại trong Inbox rồi bấm &quot;Kiểm tra&quot;. Mục ✗ thì bấm &quot;Chọn
        lại&quot; rồi bấm vào phần tử đó trên trang; Esc để huỷ.
      </p>
      <div className="btn-row">
        <button className="btn small primary" onClick={check}>
          <Icon name="eye" /> Kiểm tra
        </button>
        <button
          className="btn small"
          disabled={!Object.keys(own).length}
          onClick={() => {
            if (!confirm('Bỏ các phần tử đã chọn và dùng lại mẫu mặc định?')) return;
            void save({ inbox: { selectors: {} } }, 'Đã dùng lại mẫu mặc định');
          }}
        >
          <Icon name="reset" /> Reset
        </button>
        <button
          className="btn small"
          onClick={() => {
            try {
              downloadJson('chan-doan', diagnose(own));
              notify({ text: 'Đã tải báo cáo chẩn đoán', error: false });
            } catch (error) {
              fail(error);
            }
          }}
        >
          <Icon name="file" /> Chẩn đoán
        </button>
      </div>
      <p className="hint" style={{ marginBottom: 8 }}>
        Chẩn đoán tải về một file chỉ ghi cấu trúc trang, không có tin nhắn, tên khách hay ID.
      </p>
      {!results && (
        <div className="empty">Chưa kiểm tra. Bấm &quot;Kiểm tra&quot; để hiển thị.</div>
      )}
      {results &&
        SELECTOR_KEYS.map(({ key, label }) => {
          const result = results.find((r) => r.key === key);
          const state = result?.state ?? 'later';
          return (
            <div key={key} className={`hrow ${state}`}>
              <span className="hmark" aria-hidden="true">
                {MARKS[state]}
              </span>
              <div className="hmain">
                <div className="hname">{label}</div>
                <div className="hmeta">
                  {STATES[state]}
                  {own[key] && ' (phần tử tự chọn)'}
                  {result?.hint && `. ${result.hint}`}
                </div>
              </div>
              <button className="btn small" onClick={() => void pick(key)}>
                Chọn lại
              </button>
            </div>
          );
        })}
      <details>
        <summary>Nâng cao: Page ID và JSON</summary>
        <label className="field">
          <span>Page ID (dùng khi URL Inbox không có asset_id)</span>
          <input
            key={settings.facebook.pageId}
            inputMode="numeric"
            defaultValue={settings.facebook.pageId}
            onBlur={(e) => {
              const pageId = e.currentTarget.value.trim();
              if (pageId !== settings.facebook.pageId) {
                void save({ facebook: { pageId } }, 'Đã lưu Page ID');
              }
            }}
          />
        </label>
        <label className="field">
          <span>Phần tử tự chọn, dạng JSON</span>
          <textarea
            className="mono"
            rows={8}
            spellCheck={false}
            placeholder='{ "send": "[role=\"button\"][aria-label=\"Gửi\"]" }'
            value={json ?? JSON.stringify(own, null, 2)}
            onChange={(e) => setJson(e.target.value)}
          />
        </label>
        <p className="hint">
          Các mục: {SELECTOR_KEYS.map((s) => s.key).join(', ')}. Mục không ghi thì dùng mẫu mặc
          định.
        </p>
        <div className="btn-row">
          <button className="btn small primary" disabled={json === null} onClick={saveJson}>
            Lưu JSON
          </button>
          <button className="btn small" disabled={json === null} onClick={() => setJson(null)}>
            Bỏ sửa
          </button>
          <button className="btn small" onClick={() => downloadJson('nhan-dien', own)}>
            <Icon name="file" /> Tải xuống
          </button>
          <button className="btn small" onClick={() => file.current!.click()}>
            <Icon name="upload" /> Nhập từ file
          </button>
          <input
            ref={file}
            type="file"
            hidden
            accept=".json"
            onChange={(e) =>
              void readFile(e.target)
                .then((text) => text !== null && setJson(text))
                .catch(fail)
            }
          />
        </div>
      </details>
    </section>
  );
}
