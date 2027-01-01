import { useState } from 'react';
import {
  filterCustomers,
  lastMessageAt,
  NO_FILTER,
  summarize,
  type CustomerFilter,
} from '../services/customerFilter';
import { cleanTags, customerKey } from '../services/customerService';
import { sentTo } from '../services/duplicates';
import type { Customer, Ledger } from '../types';
import { CustomerDetail } from './CustomerDetail';
import { CustomerFilters } from './CustomerFilters';
import { Icon } from './Icon';
import { request } from './request';

const PAGE = 50;

interface Props {
  customers: Customer[];
  ledger: Ledger;
  inactiveDays: number;
  /** Khách lưu từ lúc này trở đi là khách mới của lần quét gần nhất; 0 là chưa quét. */
  newSince: number;
  selected: ReadonlySet<string>;
  onSelect: (next: Set<string>) => void;
  onError: (error: Error) => void;
}

function Avatar({ url, name }: { url: string; name: string }) {
  // Liên kết ảnh của Facebook hết hạn sau một thời gian: thay bằng chữ cái đầu.
  const [broken, setBroken] = useState(false);
  if (url && !broken) {
    return <img className="avatar" src={url} alt="" onError={() => setBroken(true)} />;
  }
  return (
    <span className="avatar" aria-hidden="true">
      {([...name.trim()][0] ?? '?').toUpperCase()}
    </span>
  );
}

function lastMessage(c: Customer): string {
  const at = lastMessageAt(c);
  if (at === null) return 'Chưa rõ giờ nhắn';
  const time = new Date(at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
  return `${c.lastInboundAt === null ? 'Tin cuối' : 'Khách nhắn'} ${time}`;
}

export function CustomerList(props: Props) {
  const { customers, ledger, inactiveDays, newSince, selected, onSelect, onError } = props;
  const [view, setView] = useState(() => ({ filter: NO_FILTER, now: Date.now() }));
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState('');
  const [tag, setTag] = useState('');

  const found = filterCustomers(customers, view.filter, { ledger, inactiveDays, now: view.now });
  const chosen = customers.filter((c) => selected.has(customerKey(c)));
  const sum = summarize(chosen, view.now);
  const tags = cleanTags(customers.flatMap((c) => c.tags)).sort((a, b) => a.localeCompare(b, 'vi'));

  const changeFilter = (filter: CustomerFilter) => {
    setView({ filter, now: Date.now() });
    setLimit(PAGE);
  };
  const toggle = (key: string) => {
    const next = new Set(selected);
    if (!next.delete(key)) next.add(key);
    onSelect(next);
  };
  const changeTag = (remove: boolean) =>
    void request('customer.tag', { keys: chosen.map(customerKey), tag, remove })
      .then(() => setTag(''))
      .catch(onError);

  return (
    <>
      <section className="card">
        <h2>Bộ lọc</h2>
        <CustomerFilters
          filter={view.filter}
          tags={tags}
          pageIds={[...new Set(customers.map((c) => c.pageId))]}
          inactiveDays={inactiveDays}
          onChange={changeFilter}
        />
      </section>
      <section className="card">
        <h2>Danh sách khách</h2>
        <div className="btn-row">
          <button
            className="btn small primary"
            disabled={!found.length}
            onClick={() => onSelect(new Set(found.map(customerKey)))}
          >
            Chọn {found.length} khách
          </button>
          <button
            className="btn small"
            disabled={!selected.size}
            onClick={() => onSelect(new Set())}
          >
            Bỏ chọn
          </button>
        </div>
        <p className="hint">
          Đang hiện {found.length}/{customers.length} khách
        </p>
        {sum.total > 0 && (
          <div className="summary">
            <p>
              Đã chọn <strong>{sum.total}</strong> khách
            </p>
            <p className="hint">
              {sum.over24h} khách nhắn quá 24 giờ hoặc không rõ giờ · {sum.noThread} chưa có ID
              Inbox
              {sum.blocked > 0 && ` · ${sum.blocked} Không liên hệ, sẽ bị bỏ qua khi gửi`}
            </p>
            <div className="choice">
              <input
                className="grow"
                aria-label="Tag"
                placeholder="Tên tag"
                list="customer-tags"
                maxLength={30}
                value={tag}
                onChange={(e) => setTag(e.target.value)}
              />
              <datalist id="customer-tags">
                {tags.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
            <div className="btn-row">
              <button className="btn small" disabled={!tag.trim()} onClick={() => changeTag(false)}>
                <Icon name="plus" /> Gắn tag
              </button>
              <button className="btn small" disabled={!tag.trim()} onClick={() => changeTag(true)}>
                <Icon name="x" /> Gỡ tag
              </button>
            </div>
          </div>
        )}
        {!found.length && (
          <div className="empty" style={{ marginTop: 8 }}>
            {customers.length
              ? 'Không có khách nào khớp bộ lọc.'
              : 'Chưa có khách. Hãy quét trước.'}
          </div>
        )}
        {found.slice(0, limit).map((c) => {
          const key = customerKey(c);
          const name = c.name || c.psid || c.threadId;
          return (
            <div key={key} className="item">
              <div className="choice">
                <input
                  type="checkbox"
                  aria-label={`Chọn ${name}`}
                  checked={selected.has(key)}
                  onChange={() => toggle(key)}
                />
                <Avatar key={c.avatarUrl} url={c.avatarUrl} name={name} />
                <div className="grow">
                  <div className="choice">
                    <button
                      className="link tpl-name"
                      aria-expanded={open === key}
                      onClick={() => setOpen(open === key ? '' : key)}
                    >
                      {name}
                    </button>
                    {newSince > 0 && c.scannedAt >= newSince && (
                      <span className="tag new">mới</span>
                    )}
                  </div>
                  <div className="hint">{lastMessage(c)}</div>
                  <div className="chips">
                    {c.doNotContact ? (
                      <span className="tag blocked">Không liên hệ</span>
                    ) : (
                      <span className="tag">
                        {sentTo(c, ledger).length ? 'Đã gửi' : 'Chưa gửi'}
                      </span>
                    )}
                    {c.tags.map((t) => (
                      <span key={t} className="tag own">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              {open === key && <CustomerDetail customer={c} onError={onError} />}
            </div>
          );
        })}
        {found.length > limit && (
          <button className="btn small block" onClick={() => setLimit(limit + PAGE)}>
            Xem thêm ({found.length - limit})
          </button>
        )}
      </section>
    </>
  );
}
