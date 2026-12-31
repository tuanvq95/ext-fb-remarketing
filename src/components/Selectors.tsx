import type { Status } from '../App';
import { query } from '../content/inbox/dom';
import { buildSelector, pickElement } from '../content/inbox/picker';
import { SELECTOR_KEYS, type SelectorKey, type Selectors } from '../content/inbox/selectors';
import type { Settings } from '../types';
import { request } from './request';

interface Props {
  settings: Settings;
  notify: (status: Status) => void;
}

export function SelectorPicker({ settings, notify }: Props) {
  const selectors = settings.inbox.selectors as Selectors;
  const save = (patch: Parameters<typeof request<'settings.save'>>[1], done: string) =>
    request('settings.save', patch)
      .then(() => notify({ text: done, error: false }))
      .catch((error: Error) => notify({ text: error.message, error: true }));

  const pick = async (key: SelectorKey) => {
    notify({ text: 'Bấm vào phần tử trên trang (Esc để huỷ)', error: false });
    const element = await pickElement(document.getElementById('fanpage-remarketing-root'));
    if (!element) return notify({ text: 'Đã huỷ chọn', error: false });
    const selector = buildSelector(key, element, selectors.item);
    if (!selector) {
      const hint =
        key === 'name' ? 'hãy chọn dòng hội thoại trước, rồi bấm vào tên trong dòng' : '';
      return notify({ text: `Không nhận diện được phần tử này ${hint}`, error: true });
    }
    await save({ inbox: { selectors: { ...selectors, [key]: selector } } }, 'Đã lưu phần tử');
  };

  const found = (key: SelectorKey) => {
    const selector = selectors[key];
    if (!selector) return false;
    if (key !== 'name') return query(document, selector) !== null;
    const item = selectors.item ? query(document, selectors.item) : null;
    return item !== null && query(item, selector) !== null;
  };

  return (
    <section className="card">
      <h2>Nhận diện giao diện</h2>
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
      {SELECTOR_KEYS.map(({ key, label }) => (
        <div key={key} className="choice">
          <span className="grow">{label}</span>
          <span className="hint">{selectors[key] ? 'Đã chọn' : 'Chưa chọn'}</span>
          <button className="btn" onClick={() => void pick(key)}>
            Chọn
          </button>
        </div>
      ))}
      <button
        className="btn"
        onClick={() => {
          const bad = SELECTOR_KEYS.filter((s) => !found(s.key)).map((s) => s.label);
          notify({
            text: bad.length ? `Không thấy: ${bad.join('; ')}` : 'Nhận diện ổn',
            error: bad.length > 0,
          });
        }}
      >
        Kiểm tra trên trang này
      </button>
    </section>
  );
}
