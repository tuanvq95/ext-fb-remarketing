import { useEffect, useState } from 'react';
import { compose, render } from '../services/templateService';
import { getImages } from '../storage/images';
import type { Customer, TemplateInput } from '../types';

type Person = Pick<Customer, 'name' | 'phone' | 'address'>;

export const SAMPLE_CUSTOMER: Person = {
  name: 'Nguyễn Văn An',
  phone: '0901234567',
  address: '12 Lê Lợi, Quận 1',
};

/** Dữ liệu ảnh đang lưu, theo id; null khi chưa đọc xong. */
export function useImages(ids: string[]): Record<string, string> | null {
  const [images, setImages] = useState<Record<string, string> | null>(null);
  const key = ids.join(',');
  useEffect(() => {
    let live = true;
    void getImages(key ? key.split(',') : []).then((found) => live && setImages(found));
    return () => {
      live = false;
    };
  }, [key]);
  return images;
}

interface Props {
  template: Pick<TemplateInput, 'content' | 'links' | 'linkPosition' | 'images'>;
  images: Record<string, string> | null;
  customer: Person;
  customText: string;
}

/** Tin như khách sẽ thấy. Nội dung chỉ hiện dạng chữ, không hiểu HTML. */
export function MessagePreview({ template, images, customer, customText }: Props) {
  const { text, missing } = render(compose(template, customText), customer);
  if (!text.trim() && !template.images.length) {
    return <div className="empty">Chưa có nội dung để xem trước.</div>;
  }
  return (
    <div className="pv">
      {missing.length > 0 && (
        <div className="warning">
          Chưa có giá trị cho: {missing.map((v) => `{{${v}}}`).join(', ')}
        </div>
      )}
      {text.trim() && <div className="pv-text">{text}</div>}
      {template.images.length > 0 && (
        <div className="thumbs">
          {template.images.map(({ id, name }) => (
            <div key={id} className="thumb">
              <Picture data={images && (images[id] ?? '')} name={name} />
              <span className="thumb-name">{name}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** data: null khi đang đọc, rỗng khi không có ảnh. */
export function Picture({ data, name }: { data: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  if (data === null) return <span className="picture">Đang tải…</span>;
  if (!data || broken) return <span className="picture error">Không tải được ảnh</span>;
  return (
    <img className="picture" src={data} alt={name} title={name} onError={() => setBroken(true)} />
  );
}
