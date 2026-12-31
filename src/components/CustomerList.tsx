import { useCallback, useState } from 'react';
import { customerKey } from '../services/customerService';
import { getHistory, historyKey } from '../storage/customers';
import { getLedger, LEDGER_KEY } from '../storage/sendState';
import type { Customer, Ledger } from '../types';
import { request } from './request';
import { useStored } from './useStored';

const PAGE = 50;
// "Đã liên hệ" lấy theo sổ đã gửi, khỏi phải đọc lịch sử của từng khách.
const contacted = (c: Customer, ledger: Ledger) => Boolean(ledger[customerKey(c)]?.length);

const FILTERS = {
  all: ['Tất cả', () => true],
  phone: ['Có số điện thoại', (c: Customer) => Boolean(c.phone)],
  noPhone: ['Chưa có số điện thoại', (c: Customer) => !c.phone],
  address: ['Có địa chỉ', (c: Customer) => Boolean(c.address)],
  noAddress: ['Chưa có địa chỉ', (c: Customer) => !c.address],
  contacted: ['Đã liên hệ', contacted],
  notContacted: ['Chưa liên hệ', (c: Customer, ledger: Ledger) => !contacted(c, ledger)],
  blocked: ['Không liên hệ', (c: Customer) => c.doNotContact],
} as const;

interface Props {
  customers: Customer[];
  selected: ReadonlySet<string>;
  onSelect: (next: Set<string>) => void;
  onError: (error: Error) => void;
}

function Detail({ customer, onError }: { customer: Customer; onError: Props['onError'] }) {
  const [draft, setDraft] = useState(customer);
  const key = customerKey(customer);
  const read = useCallback(() => getHistory(key), [key]);
  const history = useStored(read, historyKey(key)) ?? [];
  const field = (label: string, name: 'name' | 'phone' | 'address' | 'note') => (
    <label className="field">
      <span>{label}</span>
      <input value={draft[name]} onChange={(e) => setDraft({ ...draft, [name]: e.target.value })} />
    </label>
  );
  const check = (label: string, name: 'doNotContact' | 'phoneVerified' | 'addressVerified') => (
    <label className="choice">
      <input
        type="checkbox"
        checked={Boolean(draft[name])}
        onChange={(e) => setDraft({ ...draft, [name]: e.target.checked })}
      />
      {label}
    </label>
  );
  const save = () => {
    const { name, phone, address, note, doNotContact, phoneVerified, addressVerified } = draft;
    const patch = { name, phone, address, note, doNotContact, phoneVerified, addressVerified };
    request('customer.update', { key, patch }).catch(onError);
  };

  return (
    <div className="detail">
      {field('Tên', 'name')}
      {field('Số điện thoại', 'phone')}
      {field('Địa chỉ', 'address')}
      {field('Ghi chú', 'note')}
      {check('Số điện thoại đã xác nhận', 'phoneVerified')}
      {check('Địa chỉ đã xác nhận', 'addressVerified')}
      {check('Không liên hệ', 'doNotContact')}
      {history
        .slice()
        .reverse()
        .map((h) => (
          <p key={`${h.campaignId}${h.at}`} className="hint">
            {new Date(h.at).toLocaleString('vi-VN')} · {h.status}
            {h.error && ` · ${h.error}`}
          </p>
        ))}
      <div className="row">
        <button className="btn primary" onClick={save}>
          Lưu
        </button>
        <button
          className="btn"
          onClick={() => {
            if (confirm(`Xoá khách "${customer.name}"?`)) {
              request('customer.delete', key).catch(onError);
            }
          }}
        >
          Xoá
        </button>
      </div>
    </div>
  );
}

export function CustomerList({ customers, selected, onSelect, onError }: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<keyof typeof FILTERS>('all');
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState('');

  const ledger = useStored(getLedger, LEDGER_KEY) ?? {};
  const text = query.trim().toLowerCase();
  const found = customers.filter(
    (c) =>
      FILTERS[filter][1](c, ledger) &&
      (!text || [c.name, c.psid, c.phone].some((v) => v.toLowerCase().includes(text))),
  );

  const toggle = (key: string) => {
    const next = new Set(selected);
    if (!next.delete(key)) next.add(key);
    onSelect(next);
  };

  return (
    <section className="card">
      <input
        type="search"
        placeholder="Tìm tên, PSID, số điện thoại"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <select value={filter} onChange={(e) => setFilter(e.target.value as keyof typeof FILTERS)}>
        {Object.entries(FILTERS).map(([id, [label]]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      <div className="row">
        <button className="btn" onClick={() => onSelect(new Set(found.map(customerKey)))}>
          Chọn {found.length} khách
        </button>
        <button className="btn" disabled={!selected.size} onClick={() => onSelect(new Set())}>
          Bỏ chọn ({selected.size})
        </button>
      </div>
      {found.slice(0, limit).map((c) => {
        const key = customerKey(c);
        return (
          <div key={key} className="item">
            <div className="choice">
              <input
                type="checkbox"
                aria-label={`Chọn ${c.name}`}
                checked={selected.has(key)}
                onChange={() => toggle(key)}
              />
              <button className="link grow" onClick={() => setOpen(open === key ? '' : key)}>
                {c.name || c.psid}
              </button>
              <span className="hint">{c.doNotContact ? 'Không liên hệ' : c.phone}</span>
            </div>
            {open === key && <Detail customer={c} onError={onError} />}
          </div>
        );
      })}
      {found.length > limit && (
        <button className="btn" onClick={() => setLimit(limit + PAGE)}>
          Xem thêm ({found.length - limit})
        </button>
      )}
    </section>
  );
}
