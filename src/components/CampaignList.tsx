import type { Status } from '../App';
import { liveCampaigns } from '../services/history';
import type { Campaign, SendState } from '../types';
import { Icon } from './Icon';
import { request } from './request';
import { LABELS } from './SessionCard';

interface Props {
  campaigns: Campaign[];
  state: SendState | null;
  /** Mở bản nháp vừa tạo. */
  onPick: (id: string) => void;
  notify: (status: Status) => void;
}

/** Các chiến dịch đã chạy. */
export function CampaignList({ campaigns, state, onPick, notify }: Props) {
  const fail = (error: Error) => notify({ text: error.message, error: true });

  const copy = (from: Omit<Campaign, 'status'>, name: string, recipientKeys: string[] | null) => {
    const { pageId, templateId, customText, content } = from;
    request('campaign.save', { name, pageId, templateId, customText, content, recipientKeys })
      .then((id) => {
        onPick(id);
        notify({ text: 'Đã tạo bản nháp, kiểm tra rồi bấm Bắt đầu', error: false });
      })
      .catch(fail);
  };

  if (!campaigns.length) return null;
  return (
    <section className="card">
      <h2>Đã chạy</h2>
      {liveCampaigns(campaigns, state).map((c) => {
        const { status, counts } = c;
        const active = status === 'RUNNING' || status === 'PAUSED';
        return (
          <div key={c.id} className="hist">
            <div className="hist-top">
              <span>{new Date(c.startedAt).toLocaleString('vi-VN')}</span>
              <span className={`badge ${status}`}>{status === 'DRAFT' ? '' : LABELS[status]}</span>
            </div>
            <div className="hist-main">{c.name}</div>
            <div className="hist-sum">
              Đã gửi {counts.sent} · Bỏ qua {counts.skipped} · Bị chặn {counts.restricted} · Lỗi{' '}
              {counts.failed} · Không rõ {counts.unknown}
            </div>
            {!active && (
              <div className="btn-row">
                {c.failedKeys.length > 0 && (
                  <button
                    className="btn small"
                    onClick={() => copy(c, `${c.name} (gửi lại)`, c.failedKeys)}
                  >
                    <Icon name="reset" /> Gửi lại {c.failedKeys.length} khách lỗi
                  </button>
                )}
                <button
                  className="btn small"
                  onClick={() => copy(c, `${c.name} (bản sao)`, c.recipientKeys)}
                >
                  <Icon name="copy" /> Sao chép
                </button>
                <button
                  className="btn small danger"
                  onClick={() => {
                    if (!confirm(`Xoá "${c.name}"? Khách đã nhận vẫn không bị gửi lại.`)) return;
                    request('campaign.delete', c.id).catch(fail);
                  }}
                >
                  <Icon name="trash" /> Xoá
                </button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
