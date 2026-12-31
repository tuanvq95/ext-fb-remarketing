import { useState } from 'react';
import type { Status } from '../App';
import { validateTemplate, VARIABLES } from '../services/templateService';
import type { Template } from '../types';
import { request } from './request';

interface Props {
  templates: Template[];
  notify: (status: Status) => void;
}

type Draft = Omit<Template, 'id'> & { id?: string };

export function Templates({ templates, notify }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);

  const run = async (work: Promise<unknown>, done: string) => {
    try {
      await work;
      notify({ text: done, error: false });
      return true;
    } catch (error) {
      notify({ text: error instanceof Error ? error.message : String(error), error: true });
      return false;
    }
  };

  const invalid = draft ? validateTemplate(draft.name, draft.content) : '';

  return (
    <section className="card">
      <h2>Template</h2>
      {templates.map((t) => (
        <div key={t.id} className="choice">
          <input
            type="checkbox"
            title="Bật/tắt"
            checked={t.enabled}
            onChange={(e) =>
              void run(request('template.save', { ...t, enabled: e.target.checked }), 'Đã cập nhật')
            }
          />
          <span className="grow">{t.name}</span>
          <button className="link" onClick={() => setDraft(t)}>
            Sửa
          </button>
          <button
            className="link"
            onClick={() =>
              setDraft({ name: `${t.name} (bản sao)`, content: t.content, enabled: t.enabled })
            }
          >
            Nhân bản
          </button>
          <button
            className="link"
            onClick={() => {
              if (confirm(`Xoá template "${t.name}"?`)) {
                void run(request('template.delete', t.id), 'Đã xoá template');
              }
            }}
          >
            Xoá
          </button>
        </div>
      ))}
      {!draft && (
        <button className="btn" onClick={() => setDraft({ name: '', content: '', enabled: true })}>
          Thêm template
        </button>
      )}
      {draft && (
        <>
          <label className="field">
            <span>Tên</span>
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Nội dung (biến: {VARIABLES.map((v) => `{{${v}}}`).join(' ')})</span>
            <textarea
              rows={6}
              value={draft.content}
              onChange={(e) => setDraft({ ...draft, content: e.target.value })}
            />
          </label>
          {invalid && <p className="hint">{invalid}</p>}
          <div className="row">
            <button
              className="btn primary"
              disabled={Boolean(invalid)}
              onClick={async () => {
                if (await run(request('template.save', draft), 'Đã lưu template')) setDraft(null);
              }}
            >
              Lưu template
            </button>
            <button className="btn" onClick={() => setDraft(null)}>
              Đóng
            </button>
          </div>
        </>
      )}
    </section>
  );
}
