import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Status } from '../App';
import { compressImage, dataUrlToBlob } from '../services/imageFile';
import {
  compose,
  MAX_IMAGES,
  MAX_LINKS,
  MAX_MESSAGE_LENGTH,
  normalizeUrl,
  parseLinks,
  unusedLinks,
  validateTemplate,
  VARIABLES,
} from '../services/templateService';
import type { TemplateImage, TemplateInput } from '../types';
import { Icon } from './Icon';
import { MessagePreview, Picture, SAMPLE_CUSTOMER, useImages } from './MessagePreview';
import { request } from './request';

interface Props {
  /** Template đang sửa; không có id là tạo mới. */
  initial: TemplateInput;
  onClose: () => void;
  notify: (status: Status) => void;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const nameFromUrl = (url: string) => {
  const last = new URL(url).pathname.split('/').pop();
  return last || new URL(url).hostname;
};

export function TemplateEditor({ initial, onClose, notify }: Props) {
  const [form, setForm] = useState(initial);
  const [linksText, setLinksText] = useState(initial.links.join('\n'));
  const [added, setAdded] = useState<Record<string, string>>({});
  const [imageUrl, setImageUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [imageError, setImageError] = useState('');
  const [needPermission, setNeedPermission] = useState(false);
  const content = useRef<HTMLTextAreaElement>(null);
  const files = useRef<HTMLInputElement>(null);

  const stored = useImages(initial.images.map((image) => image.id));
  const images = stored && { ...stored, ...added };
  const { links, invalid: badLinks } = parseLinks(linksText);
  const draft: TemplateInput = { ...form, links };
  const invalid = badLinks.length
    ? `Link không hợp lệ: ${badLinks.join(', ')}`
    : validateTemplate(draft);
  const unused = unusedLinks(draft);
  const length = compose(draft).length;
  const dirty =
    JSON.stringify(form) !== JSON.stringify(initial) || linksText !== initial.links.join('\n');

  const change = (patch: Partial<TemplateInput>) =>
    setForm((current) => ({ ...current, ...patch }));

  const addImage = (image: Omit<TemplateImage, 'id'>, data: string) => {
    const id = crypto.randomUUID();
    setAdded((current) => ({ ...current, [id]: data }));
    setForm((current) => ({ ...current, images: [...current.images, { ...image, id }] }));
  };

  const addFiles = async (picked: File[]) => {
    const room = MAX_IMAGES - form.images.length;
    const errors = picked.length > room ? [`Tối đa ${MAX_IMAGES} ảnh, đã bỏ bớt`] : [];
    setBusy(true);
    setNeedPermission(false);
    for (const file of picked.slice(0, room)) {
      try {
        addImage({ name: file.name }, await compressImage(file, file.name));
      } catch (error) {
        errors.push(messageOf(error));
      }
    }
    setImageError(errors.join('. '));
    setBusy(false);
  };

  const addUrl = async () => {
    const url = normalizeUrl(imageUrl);
    setNeedPermission(false);
    if (!url) return setImageError('URL ảnh không hợp lệ');
    setBusy(true);
    setImageError('');
    try {
      const result = await request('image.fetch', url);
      if ('needPermission' in result) {
        setNeedPermission(true);
      } else {
        const name = nameFromUrl(url);
        addImage({ name, url }, await compressImage(dataUrlToBlob(result.dataUrl), name));
        setImageUrl('');
      }
    } catch (error) {
      setImageError(messageOf(error));
    }
    setBusy(false);
  };

  const moveLeft = (index: number) => {
    const next = [...form.images];
    next.splice(index - 1, 0, ...next.splice(index, 1));
    change({ images: next });
  };

  const insert = (key: string) => {
    const box = content.current!;
    const { selectionStart: start, selectionEnd: end, value } = box;
    const text = `{{${key}}}`;
    flushSync(() => change({ content: value.slice(0, start) + text + value.slice(end) }));
    box.focus();
    box.setSelectionRange(start + text.length, start + text.length);
  };

  const save = async () => {
    setBusy(true);
    try {
      const data = form.images.flatMap(({ id }) => (images?.[id] ? [[id, images[id]]] : []));
      await request('template.save', { template: draft, images: Object.fromEntries(data) });
      notify({ text: 'Đã lưu template', error: false });
      onClose();
    } catch (error) {
      notify({ text: messageOf(error), error: true });
      setBusy(false);
    }
  };

  const full = form.images.length >= MAX_IMAGES;

  return (
    <>
      <section className="card">
        <h2>{initial.id ? 'Sửa template' : 'Thêm template'}</h2>
        {dirty && invalid && <div className="error-box">{invalid}</div>}
        <label className="field">
          <span>Tên template *</span>
          <input
            value={form.name}
            maxLength={80}
            onChange={(e) => change({ name: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Mô tả (chỉ bạn thấy)</span>
          <input
            value={form.description}
            maxLength={200}
            onChange={(e) => change({ description: e.target.value })}
          />
        </label>
        <label className="field" style={{ marginBottom: 0 }}>
          <span>Nội dung</span>
          <textarea
            ref={content}
            rows={8}
            value={form.content}
            onChange={(e) => change({ content: e.target.value })}
          />
        </label>
        <div className="chips">
          {VARIABLES.map(({ key, hint }) => (
            <button key={key} className="chip" title={hint} onClick={() => insert(key)}>
              {`{{${key}}}`}
            </button>
          ))}
        </div>
        <p className="hint">
          Bấm biến để chèn tại con trỏ. {length}/{MAX_MESSAGE_LENGTH} ký tự, tính cả link.
        </p>
        <label className="field" style={{ marginTop: 10 }}>
          <span>
            Link (mỗi dòng một link, {links.length}/{MAX_LINKS})
          </span>
          <textarea
            rows={3}
            value={linksText}
            placeholder="https://example.com"
            onChange={(e) => setLinksText(e.target.value)}
          />
        </label>
        {unused.length > 0 && (
          <p className="warning">Link không được dùng trong nội dung: {unused.join(', ')}</p>
        )}
        <label className="field" style={{ marginTop: 10 }}>
          <span>Vị trí link</span>
          <select
            value={form.linkPosition}
            onChange={(e) => change({ linkPosition: e.target.value as 'START' | 'END' })}
          >
            <option value="END">Cuối tin (mặc định)</option>
            <option value="START">Đầu tin</option>
          </select>
        </label>
        <p className="hint">
          Muốn link giữa tin: chèn {'{{links}}'} hoặc {'{{link1}}'}.
        </p>
        <label className="switch">
          <span>Bật template</span>
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => change({ enabled: e.target.checked })}
          />
        </label>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Hình ảnh</h2>
          <span className="hint">
            {form.images.length}/{MAX_IMAGES} ảnh
          </span>
        </div>
        <div className="inline-form">
          <input
            aria-label="URL ảnh"
            value={imageUrl}
            placeholder="https://… (URL ảnh)"
            onChange={(e) => setImageUrl(e.target.value)}
          />
          <button
            className="btn small"
            disabled={busy || full || !imageUrl.trim()}
            onClick={() => void addUrl()}
          >
            <Icon name="link" /> Thêm
          </button>
        </div>
        <input
          ref={files}
          type="file"
          hidden
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])];
            e.target.value = '';
            void addFiles(picked);
          }}
        />
        <button
          className="btn small block"
          disabled={busy || full}
          onClick={() => files.current!.click()}
        >
          <Icon name="upload" /> {busy ? 'Đang xử lý…' : 'Tải ảnh từ máy'}
        </button>
        {imageError && (
          <div className="error-box" role="alert">
            {imageError}
          </div>
        )}
        {needPermission && (
          <div className="warning">
            Chưa có quyền tải ảnh từ URL. Cấp quyền xong quay lại bấm Thêm.{' '}
            <button
              className="link"
              onClick={() => void request('options.open').catch((e) => setImageError(messageOf(e)))}
            >
              Mở trang cấp quyền
            </button>
          </div>
        )}
        {form.images.length ? (
          <div className="thumbs">
            {form.images.map(({ id, name }, index) => (
              <div key={id} className="thumb">
                <Picture data={images && (images[id] ?? '')} name={name} />
                <button
                  className="rm"
                  title="Xoá ảnh"
                  onClick={() => change({ images: form.images.filter((i) => i.id !== id) })}
                >
                  <Icon name="x" size={12} />
                </button>
                <div className="thumb-tools">
                  <button
                    className="icon-btn"
                    title="Đưa lên trước"
                    disabled={index === 0}
                    onClick={() => moveLeft(index)}
                  >
                    <Icon name="chevronLeft" />
                  </button>
                  <span className="thumb-name">{name}</span>
                  <button
                    className="icon-btn"
                    title="Đưa ra sau"
                    disabled={index === form.images.length - 1}
                    onClick={() => moveLeft(index + 1)}
                  >
                    <Icon name="chevronRight" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty" style={{ marginTop: 8 }}>
            Chưa có ảnh.
          </div>
        )}
        <p className="hint">
          JPG, PNG, WEBP, GIF, tối đa 8MB mỗi ảnh. Ảnh được nén JPEG, cạnh dài tối đa 1280px; GIF
          động thành ảnh tĩnh.
        </p>
      </section>

      <section className="card">
        <h2>Xem trước</h2>
        <MessagePreview
          template={draft}
          images={images}
          customer={SAMPLE_CUSTOMER}
          customText="[nội dung nhập thêm]"
        />
      </section>

      <div className="actions">
        <button
          className="btn"
          disabled={busy}
          onClick={() => {
            if (!dirty || confirm('Bỏ các thay đổi chưa lưu?')) onClose();
          }}
        >
          Huỷ
        </button>
        <button className="btn primary" disabled={busy || Boolean(invalid)} onClick={save}>
          Lưu template
        </button>
      </div>
    </>
  );
}
