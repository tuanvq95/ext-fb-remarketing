import { parseJson } from '../../services/backup';
import { asObject } from '../../storage/raw';
import { Composer } from './composer';
import { composerText, nameOf, query, queryAll } from './dom';
import {
  SELECTOR_KEYS,
  threadIdFrom,
  withDefaults,
  type SelectorKey,
  type Selectors,
} from './selectors';

export interface CheckResult {
  key: SelectorKey;
  /** later: trang chưa ở trạng thái kiểm tra được. */
  state: 'found' | 'missing' | 'later';
  /** Việc cần làm; rỗng khi đã thấy. */
  hint: string;
}

const PICK = 'Bấm Chọn rồi bấm vào phần tử này trên trang';

/** Thử từng mẫu trên trang đang mở. */
export function checkSelectors(own: Selectors): CheckResult[] {
  const s = withDefaults(own);
  const inInbox = location.pathname.includes('/inbox');
  const row = query(document, s.item);
  const header = query(document, s.header);
  const input = query(document, s.composer);
  const messages = query(document, s.messages);
  const opened = Boolean(header || input || messages || threadIdFrom(location.href));
  const composer = input && new Composer(input, s);

  const found: Record<SelectorKey, boolean> = {
    item: row !== null,
    name: row !== null && query(row, s.name) !== null,
    header: header !== null,
    composer: input !== null,
    send: query(document, s.send) !== null,
    messages: messages !== null,
    attach: query(document, s.attach) !== null,
    file: own.file ? query(document, s.file) !== null : Boolean(composer?.inArea(s.file).length),
    // Khung soạn luôn có sẵn biểu tượng dạng ảnh nên chỉ tính khi đã đính ảnh.
    preview: Boolean(composer?.hasFiles() && composer.inArea(s.preview).length),
    sentImage: messages !== null && query(messages, s.sentImage) !== null,
  };
  /** Lý do chưa kiểm tra được; rỗng nghĩa là đáng lẽ phải thấy. */
  const later: Record<SelectorKey, string> = {
    item: inInbox ? '' : 'Mở trang Inbox của Page rồi kiểm tra lại',
    name: row ? '' : 'Cần thấy dòng hội thoại trước',
    header: opened ? '' : 'Mở một hội thoại rồi kiểm tra lại',
    composer: opened ? '' : 'Mở một hội thoại rồi kiểm tra lại',
    send:
      input && composerText(input)
        ? ''
        : 'Gõ vài chữ vào ô soạn tin (không gửi) rồi kiểm tra lại, xong thì xoá chữ',
    messages: opened ? '' : 'Mở một hội thoại rồi kiểm tra lại',
    attach: opened ? '' : 'Mở một hội thoại rồi kiểm tra lại',
    file: own.file ? '' : 'Không bắt buộc: không có ô này thì ảnh được dán vào ô soạn tin',
    preview: composer?.hasFiles()
      ? ''
      : 'Đính thử một ảnh (không gửi) rồi kiểm tra lại, xong thì gỡ ảnh',
    sentImage: 'Mở một hội thoại Page đã gửi ảnh rồi kiểm tra lại',
  };
  return SELECTOR_KEYS.map(({ key }) => {
    if (found[key]) return { key, state: 'found', hint: '' };
    return later[key]
      ? { key, state: 'later', hint: later[key] }
      : { key, state: 'missing', hint: PICK };
  });
}

/** Tìm lại phần tử vừa chọn bằng mẫu mới tạo; trả về lý do không dùng được, rỗng là dùng được. */
export function pickProblem(
  key: SelectorKey,
  el: Element,
  selector: string,
  itemSelector: string,
): string {
  if (!selector) {
    return key === 'name'
      ? 'Không nhận diện được: hãy chọn dòng hội thoại trước, rồi bấm vào tên trong dòng'
      : 'Không nhận diện được phần tử này';
  }
  if (key === 'item') {
    const rows = queryAll(selector);
    return rows.length > 1 && rows.some((row) => row.contains(el))
      ? ''
      : 'Mẫu không khớp các dòng hội thoại khác, hãy bấm vào chỗ khác trong dòng';
  }
  if (key === 'name') {
    const row = el.closest(itemSelector);
    const match = row && query(row, selector);
    if (!match?.contains(el)) return 'Không tìm lại được phần tử vừa chọn';
    const rows = queryAll(itemSelector);
    const named = rows.filter((r) => nameOf(query(r, selector))).length;
    return named < Math.min(2, rows.length)
      ? 'Mẫu chỉ đúng với một khách, hãy bấm đúng vào chữ tên'
      : '';
  }
  const match = query(document, selector);
  if (!match?.contains(el)) return 'Không tìm lại được phần tử vừa chọn';
  if (key === 'composer' && !match.matches('[contenteditable="true"], textarea')) {
    return 'Đây không phải ô nhập tin, hãy bấm vào đúng ô soạn tin';
  }
  if (key === 'file' && !match.matches('input[type="file"]')) {
    return 'Đây không phải ô chọn file';
  }
  return '';
}

/** Đọc JSON nhận diện do người dùng sửa hoặc nhập; sai thì báo đúng mục sai. */
export function parseSelectors(text: string): Selectors {
  const value = parseJson(text);
  if (asObject(value) !== value) throw new Error('Nhận diện phải là một đối tượng JSON');
  const result: Selectors = {};
  for (const [key, selector] of Object.entries(asObject(value))) {
    const known = SELECTOR_KEYS.find((s) => s.key === key);
    if (!known) throw new Error(`Không có mục "${key}"`);
    if (typeof selector !== 'string') throw new Error(`Mục "${key}" phải là chuỗi`);
    if (!selector.trim()) continue;
    try {
      document.createDocumentFragment().querySelector(selector);
    } catch (cause) {
      throw new Error(`Mục "${key}" không phải CSS selector hợp lệ`, { cause });
    }
    result[known.key] = selector.trim();
  }
  return result;
}
