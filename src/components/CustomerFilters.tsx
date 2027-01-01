import { useState } from 'react';
import {
  NO_FILTER,
  type CustomerFilter,
  type TimeFilter,
  type YesNo,
} from '../services/customerFilter';

interface Props {
  filter: CustomerFilter;
  tags: string[];
  pageIds: string[];
  inactiveDays: number;
  onChange: (filter: CustomerFilter) => void;
}

const YES_NO = [
  ['phone', 'Số điện thoại', 'Có', 'Chưa có'],
  ['address', 'Địa chỉ', 'Có', 'Chưa có'],
  ['sent', 'Đã gửi tin', 'Đã gửi', 'Chưa gửi'],
  ['thread', 'ID Inbox', 'Có', 'Chưa có'],
  ['blocked', 'Không liên hệ', 'Chỉ khách này', 'Bỏ khách này'],
] as const;

export function CustomerFilters({ filter, tags, pageIds, inactiveDays, onChange }: Props) {
  const [more, setMore] = useState(false);
  const set = (patch: Partial<CustomerFilter>) => onChange({ ...filter, ...patch });
  const extra = YES_NO.filter(([name]) => filter[name] !== 'all').length + (filter.pageId ? 1 : 0);
  const isClear = Object.entries(NO_FILTER).every(
    ([name, value]) => filter[name as keyof CustomerFilter] === value,
  );
  const date = (label: string, name: 'from' | 'to') => (
    <label className="field">
      <span>{label}</span>
      <input type="date" value={filter[name]} onChange={(e) => set({ [name]: e.target.value })} />
    </label>
  );

  return (
    <>
      <input
        type="search"
        placeholder="Tìm tên, số điện thoại, ID"
        value={filter.text}
        onChange={(e) => set({ text: e.target.value })}
      />
      <div className="filters">
        <label className="field">
          <span>Nhắn lần cuối</span>
          <select value={filter.time} onChange={(e) => set({ time: e.target.value as TimeFilter })}>
            <option value="all">Tất cả</option>
            <option value="1">Trong 24 giờ</option>
            <option value="7">Trong 7 ngày</option>
            <option value="30">Trong 30 ngày</option>
            <option value="90">Trong 90 ngày</option>
            <option value="inactive">Quá {inactiveDays} ngày</option>
            <option value="range">Khoảng ngày</option>
          </select>
        </label>
        <label className="field">
          <span>Tag</span>
          <select value={filter.tag} onChange={(e) => set({ tag: e.target.value })}>
            <option value="">Tất cả</option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        </label>
      </div>
      {filter.time === 'range' && (
        <div className="filters">
          {date('Từ ngày', 'from')}
          {date('Đến hết ngày', 'to')}
        </div>
      )}
      <div className="between" style={{ marginTop: 8 }}>
        <button className="link" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? 'Ẩn bớt bộ lọc' : 'Thêm bộ lọc'}
          {extra > 0 && ` (${extra})`}
        </button>
        {!isClear && (
          <button className="link" onClick={() => onChange(NO_FILTER)}>
            Xoá bộ lọc
          </button>
        )}
      </div>
      {more && (
        <div className="filters">
          {YES_NO.map(([name, label, yes, no]) => (
            <label key={name} className="field">
              <span>{label}</span>
              <select
                value={filter[name]}
                onChange={(e) => set({ [name]: e.target.value as YesNo })}
              >
                <option value="all">Tất cả</option>
                <option value="yes">{yes}</option>
                <option value="no">{no}</option>
              </select>
            </label>
          ))}
          {pageIds.length > 1 && (
            <label className="field">
              <span>Page</span>
              <select value={filter.pageId} onChange={(e) => set({ pageId: e.target.value })}>
                <option value="">Tất cả</option>
                {pageIds.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
    </>
  );
}
