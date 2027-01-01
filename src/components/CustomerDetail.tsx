import { useCallback, useState } from 'react';
import { customerKey } from '../services/customerService';
import { RESULT_LABELS } from '../services/history';
import { inboxUrl } from '../services/inboxUrl';
import { getHistory, historyKey } from '../storage/customers';
import type { Customer } from '../types';
import { Icon } from './Icon';
import { request } from './request';
import { useStored } from './useStored';

interface Props {
  customer: Customer;
  onError: (error: Error) => void;
}

const URL_LABELS = {
  pending: 'Chưa mở thử',
  valid: 'Mở đúng khách',
  invalid: 'Không mở được hội thoại',
  mismatch: 'Mở ra khách có tên khác',
};

export function CustomerDetail({ customer, onError }: Props) {
  const [draft, setDraft] = useState(customer);
  const key = customerKey(customer);
  const read = useCallback(() => getHistory(key), [key]);
  const history = useStored(read, historyKey(key)) ?? [];
  const canOpen = inboxUrl(customer.pageId, customer.threadId) !== '';

  const field = (label: string, name: 'name' | 'phone' | 'address' | 'note') => (
    <label className="field">
      <span>{label}</span>
      <input value={draft[name]} onChange={(e) => setDraft({ ...draft, [name]: e.target.value })} />
    </label>
  );
  const check = (label: string, name: 'doNotContact' | 'phoneVerified' | 'addressVerified') => (
    <label className="switch">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={Boolean(draft[name])}
        onChange={(e) => setDraft({ ...draft, [name]: e.target.checked })}
      />
    </label>
  );
  const save = () => {
    const { name, phone, address, note, doNotContact, phoneVerified, addressVerified } = draft;
    const patch = { name, phone, address, note, doNotContact, phoneVerified, addressVerified };
    request('customer.update', { key, patch }).catch(onError);
  };

  return (
    <div className="detail">
      <dl className="ids">
        <dt>PSID</dt>
        <dd>{customer.psid || 'Chưa có (khách quét từ Inbox)'}</dd>
        <dt>Conversation ID</dt>
        <dd>{customer.conversationId || 'Chưa có'}</dd>
        <dt>ID Inbox</dt>
        <dd>{customer.threadId || 'Chưa có, quét từ Inbox để lấy'}</dd>
        {customer.threadId && (
          <>
            <dt>Mở bằng URL</dt>
            <dd>{URL_LABELS[customer.urlStatus]}</dd>
          </>
        )}
      </dl>
      <button
        className="btn small block"
        disabled={!canOpen}
        onClick={() => void request('inbox.open', key).catch(onError)}
      >
        <Icon name="eye" /> Mở Inbox
      </button>
      {customer.tags.length > 0 && (
        <div className="chips">
          {customer.tags.map((tag) => (
            <button
              key={tag}
              className="chip"
              title={`Gỡ tag ${tag}`}
              onClick={() =>
                void request('customer.tag', { keys: [key], tag, remove: true }).catch(onError)
              }
            >
              {tag} ×
            </button>
          ))}
        </div>
      )}
      <div style={{ height: 10 }} />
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
            {new Date(h.at).toLocaleString('vi-VN')} · {RESULT_LABELS[h.status] ?? h.status}
            {h.error && ` · ${h.error}`}
          </p>
        ))}
      <div className="actions">
        <button
          className="btn danger"
          onClick={() => {
            if (confirm(`Xoá khách "${customer.name}"?`)) {
              request('customer.delete', key).catch(onError);
            }
          }}
        >
          <Icon name="trash" /> Xoá
        </button>
        <button className="btn primary" onClick={save}>
          Lưu
        </button>
      </div>
    </div>
  );
}
