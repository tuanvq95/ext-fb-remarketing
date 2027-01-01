import { useEffect, useRef, useState } from 'react';
import type { Status } from '../App';
import type { PlanSummary } from '../background/campaigns';
import { pageIdFrom } from '../content/inbox/selectors';
import { createFinder } from '../services/campaignService';
import { customerKey } from '../services/customerService';
import { compose, unresolved } from '../services/templateService';
import { CUSTOMERS_KEY, getCustomers } from '../storage/customers';
import type { Campaign, CampaignInput, Customer, Settings } from '../types';
import { formatDuration } from './format';
import { Icon } from './Icon';
import { MessagePreview, SAMPLE_CUSTOMER, useImages } from './MessagePreview';
import { request } from './request';
import { Segmented } from './Segmented';
import type { useSession } from './useSession';
import { useStored } from './useStored';

interface Props {
  settings: Settings;
  drafts: Campaign[];
  selected: ReadonlySet<string>;
  session: ReturnType<typeof useSession>;
  /** Bản nháp đang sửa; rỗng là chiến dịch mới. */
  draftId: string;
  onPick: (id: string) => void;
  onOpenCustomers: () => void;
  onAddTemplate: () => void;
  notify: (status: Status) => void;
}

const FLASH_MS = 1200;

/** Soạn và điều khiển chiến dịch. Đổi bản nháp thì nơi gọi đổi key để dựng lại từ đầu. */
export function CampaignForm(props: Props) {
  const { settings, drafts, selected, session, draftId } = props;
  const { onPick, onOpenCustomers, onAddTemplate, notify } = props;
  const draft = drafts.find((c) => c.id === draftId);
  const templates = settings.templates.filter((t) => t.enabled);
  const [name, setName] = useState(draft?.name ?? '');
  const [templateId, setTemplateId] = useState(draft?.templateId ?? '');
  const [customText, setCustomText] = useState(draft?.customText ?? '');
  /** Nội dung sửa tạm của từng template. */
  const [contents, setContents] = useState<Record<string, string>>(
    draft && typeof draft.content === 'string' ? { [draft.templateId]: draft.content } : {},
  );
  const saved = draft?.recipientKeys ?? null;
  const [source, setSource] = useState<'all' | 'selected' | 'saved'>(saved ? 'saved' : 'all');
  const [index, setIndex] = useState(0);
  const [asking, setAsking] = useState<PlanSummary | null>(null);
  const [working, setWorking] = useState(false);
  const [flash, setFlash] = useState(false);
  const preview = useRef<HTMLElement>(null);

  // Đổi khách đã chọn hoặc cấu hình ở tab khác thì bảng xác nhận cũng không còn đúng.
  const [seen, setSeen] = useState({ selected, settings });
  if (seen.selected !== selected || seen.settings !== settings) {
    setSeen({ selected, settings });
    setAsking(null);
  }

  const original = templates.find((t) => t.id === templateId) ?? templates[0];
  const edited = original && contents[original.id];
  const template = original && { ...original, content: edited ?? original.content };
  const images = useImages(template?.images.map((image) => image.id) ?? []);
  const customers = useStored(getCustomers, CUSTOMERS_KEY) ?? [];
  const pageId = draft?.pageId ?? pageIdFrom(location.href, settings.facebook.pageId);
  const pageName = pageId === settings.facebook.pageId ? settings.facebook.pageName : '';
  const inPage = customers.filter((c) => c.pageId === pageId);
  const find = createFinder(inPage);
  const pick = (keys: Iterable<string>) =>
    [...new Set([...keys].map(find))].filter((c): c is Customer => c !== undefined);
  const chosen = pick(selected);
  const people = source === 'all' ? inPage : source === 'saved' && saved ? pick(saved) : chosen;
  const at = people.length ? Math.min(index, people.length - 1) : 0;
  const missing = template ? unresolved(compose(template, customText)) : [];
  const asksText = template !== undefined && unresolved(compose(template)).includes('custom_text');

  /** Sửa gì thì bảng xác nhận cũ không còn đúng. */
  const edit = (change: () => void) => {
    setAsking(null);
    change();
  };
  const setContent = (content: string | null) =>
    edit(() =>
      setContents((current) => {
        const next = { ...current };
        if (!original) return next;
        if (content === null || content === original.content) delete next[original.id];
        else next[original.id] = content;
        return next;
      }),
    );

  const run = async (work: () => Promise<void>) => {
    setWorking(true);
    try {
      await work();
    } catch (error) {
      notify({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setWorking(false);
    }
  };

  const input = (): CampaignInput => ({
    ...(draft ? { id: draft.id } : {}),
    name: name.trim() || `${template?.name} ${new Date().toLocaleDateString('vi-VN')}`,
    pageId,
    templateId: template?.id ?? '',
    customText,
    content: edited ?? null,
    recipientKeys: source === 'all' ? null : source === 'saved' ? saved : chosen.map(customerKey),
  });

  const save = () =>
    run(async () => {
      onPick(await request('campaign.save', input()));
      notify({ text: 'Đã lưu bản nháp', error: false });
    });

  const ask = () =>
    run(async () => {
      setAsking(await request('campaign.plan', input()));
      notify({ text: 'Kiểm tra rồi xác nhận để gửi', error: false });
    });

  const start = () =>
    run(async () => {
      const id = await request('campaign.save', input());
      try {
        const started = await request('campaign.start', id);
        setAsking(null);
        session.launch(Promise.resolve(started));
        onPick('');
      } catch (error) {
        onPick(id);
        throw error;
      }
    });

  // Thẻ xem trước có thể đã nằm sẵn trên màn hình: nháy viền để thấy nút có tác dụng.
  const showPreview = () => {
    void preview.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setFlash(true);
    setTimeout(() => setFlash(false), FLASH_MS);
  };

  const block = !template
    ? 'Chưa có template nào được bật.'
    : session.active
      ? session.mine
        ? 'Chiến dịch đang chạy hoặc tạm dừng. Giữ tab Inbox mở và không dùng tab đó.'
        : 'Đang quét Inbox trong tab Khách.'
      : !people.length
        ? source === 'selected'
          ? 'Hãy chọn khách trong tab Khách.'
          : 'Chưa có khách. Hãy quét trong tab Khách.'
        : missing.length
          ? `Chưa có giá trị cho: ${missing.map((v) => `{{${v}}}`).join(', ')}`
          : '';
  const disabled = working || block !== '';
  const { status } = session;

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>Chiến dịch</h2>
          {draft && (
            <button
              className="btn small danger"
              disabled={working}
              onClick={() => {
                if (!confirm(`Xoá bản nháp "${draft.name}"?`)) return;
                void run(async () => {
                  await request('campaign.delete', draft.id);
                  onPick('');
                });
              }}
            >
              Xoá nháp
            </button>
          )}
          <button className="btn small" disabled={working || !template} onClick={() => void save()}>
            Lưu nháp
          </button>
        </div>
        {drafts.length > 0 && (
          <label className="field">
            <span>Bản nháp</span>
            <select value={draft?.id ?? ''} onChange={(e) => onPick(e.target.value)}>
              <option value="">Chiến dịch mới</option>
              {drafts.map((c) => (
                <option key={c.id} value={c.id}>
                  Nháp: {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>Tên chiến dịch</span>
          <input
            value={name}
            maxLength={100}
            placeholder="Bỏ trống thì lấy tên template và ngày"
            onChange={(e) => edit(() => setName(e.target.value))}
          />
        </label>
      </section>

      <section className="card">
        <h2>Template</h2>
        {template ? (
          <>
            <select
              aria-label="Template"
              value={template.id}
              onChange={(e) => edit(() => setTemplateId(e.target.value))}
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {template.description && <p className="hint">{template.description}</p>}
          </>
        ) : (
          <div className="empty">
            Chưa có template nào được bật.
            <button className="btn small block" onClick={onAddTemplate}>
              <Icon name="plus" /> Tạo template
            </button>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Người nhận</h2>
        {pageId ? (
          <p className="hint">
            Page: <b>{pageName || pageId}</b>
          </p>
        ) : (
          <p className="warning">
            Chưa xác định được Page. Hãy mở Inbox của Page, hoặc chọn Page trong tab Cài đặt.
          </p>
        )}
        <div style={{ marginTop: 8 }}>
          <Segmented
            label="Người nhận"
            value={source}
            options={[
              { value: 'all', text: `Tất cả (${inPage.length})` },
              { value: 'selected', text: `Đã chọn (${chosen.length})` },
              ...(saved
                ? [{ value: 'saved' as const, text: `Đã lưu (${pick(saved).length})` }]
                : []),
            ]}
            onChange={(next) => edit(() => setSource(next))}
          />
        </div>
        <p className="hint">
          {source === 'all' && 'Mọi khách của Page, tính lúc bấm Bắt đầu.'}
          {source === 'selected' && 'Khách đang được tick trong tab Khách.'}
          {source === 'saved' && 'Danh sách khách đã lưu trong bản nháp.'}
        </p>
        {source === 'selected' && (
          <button className="btn small block" onClick={onOpenCustomers}>
            <Icon name="users" /> Lọc và chọn khách
          </button>
        )}
      </section>

      {template && original && (
        <section className="card">
          <h2>Nội dung</h2>
          <textarea
            aria-label="Nội dung"
            rows={6}
            value={template.content}
            onChange={(e) => setContent(e.target.value)}
          />
          <p className="hint">
            Sửa tạm cho chiến dịch này, không đổi template. Biến: {'{{customerName}} {{phone}}'}{' '}
            {'{{address}} {{date}} {{custom_text}} {{links}}'}.
          </p>
          {asksText && (
            <label className="field" style={{ marginTop: 8 }}>
              <span>Giá trị cho {'{{custom_text}}'}</span>
              <textarea
                rows={3}
                value={customText}
                onChange={(e) => edit(() => setCustomText(e.target.value))}
              />
            </label>
          )}
          <button
            className="btn small block"
            disabled={edited === undefined}
            onClick={() => setContent(null)}
          >
            <Icon name="reset" /> Khôi phục nội dung gốc
          </button>
        </section>
      )}

      <section className={flash ? 'card flash' : 'card'} ref={preview}>
        <h2>Xem trước nội dung</h2>
        {template ? (
          <MessagePreview
            template={template}
            images={images}
            customer={people[at] ?? SAMPLE_CUSTOMER}
            customText={customText}
          />
        ) : (
          <div className="empty">Chọn hoặc tạo template để xem trước.</div>
        )}
        {template && (
          <div className="pager">
            <button
              className="icon-btn"
              title="Khách trước"
              disabled={at === 0}
              onClick={() => setIndex(at - 1)}
            >
              <Icon name="chevronLeft" />
            </button>
            <span className="hint">
              {people[at]
                ? `${at + 1}/${people.length}: ${people[at].name || 'Chưa có tên'}`
                : `Khách mẫu: ${SAMPLE_CUSTOMER.name}`}
            </span>
            <button
              className="icon-btn"
              title="Khách sau"
              disabled={at >= people.length - 1}
              onClick={() => setIndex(at + 1)}
            >
              <Icon name="chevronRight" />
            </button>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Điều khiển</h2>
        <div className="controls">
          <button className="btn" disabled={!template} onClick={showPreview}>
            <Icon name="eye" /> Xem trước
          </button>
          <button
            className="btn primary"
            disabled={disabled || asking !== null}
            onClick={() => void ask()}
          >
            <Icon name="play" /> Bắt đầu
          </button>
          <button className="btn" disabled={status !== 'RUNNING'} onClick={session.pause}>
            <Icon name="pause" /> Tạm dừng
          </button>
          <button className="btn" disabled={status !== 'PAUSED'} onClick={session.resume}>
            <Icon name="play" /> Tiếp tục
          </button>
          <button className="btn danger" disabled={!session.mine} onClick={session.end}>
            <Icon name="stop" /> Kết thúc
          </button>
          <button className="btn" disabled={status === 'IDLE'} onClick={session.reset}>
            <Icon name="reset" /> Reset
          </button>
        </div>
        {session.mine && (
          <button className="btn block" onClick={session.skip}>
            <Icon name="chevronRight" /> Bỏ qua khách kế tiếp
          </button>
        )}
        {asking ? (
          <Confirm
            plan={asking}
            settings={settings}
            disabled={disabled}
            onStart={() => void start()}
            onCancel={() => setAsking(null)}
          />
        ) : (
          <p className="hint">
            {block ||
              (settings.send.autoSubmit
                ? 'Bắt đầu sẽ hiện bảng xác nhận. Sau đó extension tự mở từng hội thoại và tự bấm gửi; không dùng tab này khi đang gửi.'
                : 'Bắt đầu sẽ hiện bảng xác nhận. Extension chỉ điền sẵn, bạn kiểm tra rồi tự bấm gửi.')}
          </p>
        )}
      </section>
    </>
  );
}

interface ConfirmProps {
  plan: PlanSummary;
  settings: Settings;
  disabled: boolean;
  onStart: () => void;
  onCancel: () => void;
}

function Confirm({ plan, settings, disabled, onStart, onCancel }: ConfirmProps) {
  const { maxPerHour, dailyLimit, sendFrom, sendTo, autoSubmit } = settings.send;
  const window = sendFrom === sendTo ? 'cả ngày' : `${sendFrom}–${sendTo}`;
  const box = useRef<HTMLDivElement>(null);
  // Bảng hiện dưới các nút, có thể nằm ngoài màn hình.
  useEffect(() => {
    void box.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);
  return (
    <div className="summary" role="group" aria-label="Xác nhận gửi" ref={box}>
      <p>
        <strong>Gửi cho {plan.total} khách</strong>
      </p>
      <ul className="plan">
        <li>Quá 24 giờ hoặc không rõ tin cuối: {plan.late}</li>
        {plan.fallback > 0 && <li>Phải tìm trong danh sách Inbox: {plan.fallback}</li>}
        {plan.excluded.map(({ reason, count }) => (
          <li key={reason}>
            Loại {count}: {reason}
          </li>
        ))}
        <li>
          Dự kiến {formatDuration(plan.seconds)}
          {plan.days > 1 && `, chia ${plan.days} ngày`}
        </li>
        <li>
          Tối đa {maxPerHour} khách/giờ, {dailyLimit} khách/ngày, khung giờ {window}
        </li>
        <li>{autoSubmit ? 'Extension tự bấm gửi' : 'Bạn tự bấm gửi từng tin'}</li>
      </ul>
      <div className="actions">
        <button className="btn" onClick={onCancel}>
          Quay lại
        </button>
        <button className="btn primary" disabled={disabled || !plan.total} onClick={onStart}>
          <Icon name="send" /> Xác nhận gửi
        </button>
      </div>
    </div>
  );
}
