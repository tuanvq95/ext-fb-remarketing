import type { Status } from '../App';
import type { Template, TemplateInput } from '../types';
import { Icon } from './Icon';
import { request } from './request';

interface Props {
  templates: Template[];
  onEdit: (template: TemplateInput) => void;
  notify: (status: Status) => void;
}

export const BLANK_TEMPLATE: TemplateInput = {
  name: '',
  description: '',
  content: '',
  links: [],
  linkPosition: 'END',
  images: [],
  enabled: true,
};

const summary = ({ description, content, images, links }: Template) => {
  const text = description || content.replace(/\s+/g, ' ').trim().slice(0, 50);
  return `${text || '(không có nội dung)'} · ${images.length} ảnh · ${links.length} link`;
};

export function Templates({ templates, onEdit, notify }: Props) {
  const run = async (work: Promise<unknown>, done: string) => {
    try {
      await work;
      notify({ text: done, error: false });
    } catch (error) {
      notify({ text: error instanceof Error ? error.message : String(error), error: true });
    }
  };

  return (
    <section className="card">
      <div className="card-head">
        <h2>Template tin nhắn</h2>
        <button className="btn small" onClick={() => onEdit(BLANK_TEMPLATE)}>
          <Icon name="plus" /> Thêm
        </button>
      </div>
      {!templates.length && (
        <div className="empty">Chưa có template. Bấm &quot;Thêm&quot; để tạo.</div>
      )}
      <div className="tpl-list">
        {templates.map((t) => (
          <div key={t.id} className={t.enabled ? 'tpl-item' : 'tpl-item off'}>
            <div className="tpl-main">
              <div className="tpl-name">{t.name}</div>
              <div className="tpl-meta">{summary(t)}</div>
            </div>
            <input
              type="checkbox"
              title="Bật/tắt template"
              checked={t.enabled}
              onChange={(e) =>
                void run(
                  request('template.save', { template: { ...t, enabled: e.target.checked } }),
                  e.target.checked ? 'Đã bật template' : 'Đã tắt template',
                )
              }
            />
            <button className="icon-btn" title="Sửa" onClick={() => onEdit(t)}>
              <Icon name="edit" size={15} />
            </button>
            <button
              className="icon-btn"
              title="Nhân bản"
              // Ảnh không bao giờ bị sửa tại chỗ nên bản sao dùng chung được.
              onClick={() =>
                onEdit({ ...t, id: undefined, name: `${t.name.slice(0, 70)} (bản sao)` })
              }
            >
              <Icon name="copy" size={15} />
            </button>
            <button
              className="icon-btn"
              title="Xoá"
              onClick={() => {
                if (confirm(`Xoá template "${t.name}"?`)) {
                  void run(request('template.delete', t.id), 'Đã xoá template');
                }
              }}
            >
              <Icon name="trash" size={15} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
