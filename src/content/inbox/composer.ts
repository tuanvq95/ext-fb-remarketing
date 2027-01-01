import { clear, composerText, contentOf, query, queryAll, squash, waitFor } from './dom';
import { withDefaults, type Selectors } from './selectors';

type All = Required<Selectors>;

/** Mỗi cách đính ảnh được chờ chừng này để trang phản ứng trước khi thử cách khác. */
const REACT_TIMEOUT = 5000;
const UPLOAD_TIMEOUT = 90_000;
const REMOVE = ['Gỡ', 'Xóa', 'Xoá', 'Remove']
  .map((label) => `[role="button"][aria-label^="${label}"]`)
  .join();

/** Ô soạn cùng các nút và ảnh đính kèm quanh nó. */
export class Composer {
  readonly input: HTMLElement;
  /** Khung nhỏ nhất chứa cả ô soạn lẫn nút đính kèm; null thì không đính ảnh được. */
  readonly area: HTMLElement | null;
  /** Số ảnh sẵn có trong khung (biểu tượng) khi chưa đính gì. */
  private readonly idle: number;

  constructor(
    input: HTMLElement,
    private readonly selectors: All,
  ) {
    this.input = input;
    let node = input.parentElement;
    while (node && node !== document.body && !query(node, selectors.attach)) {
      node = node.parentElement;
    }
    this.area = node === document.body ? null : node;
    this.idle = this.images();
  }

  /** Các phần tử trong khung soạn, không tính bên trong ô nhập. */
  inArea(selector: string): HTMLElement[] {
    const { area, input } = this;
    return queryAll(selector).filter((el) => area?.contains(el) && !input.contains(el));
  }

  private images = () => this.inArea(this.selectors.preview).length;

  /** Số ảnh đã đính kể từ lúc bắt đầu. */
  attached = () => this.images() - this.idle;

  /** Có chữ hoặc ảnh của người khác để lại. */
  isBusy = () => composerText(this.input) !== '' || this.hasFiles();

  hasFiles = () => this.inArea(REMOVE).length > 0 || this.inArea('img[src^="blob:"]').length > 0;

  private isUploading = () => this.inArea('[role="progressbar"]').length > 0;

  sendButton(): HTMLElement | null {
    const { send } = this.selectors;
    const button = (this.area && query(this.area, send)) ?? query(document, send);
    const off =
      button?.getAttribute('aria-disabled') === 'true' || button?.hasAttribute('disabled');
    return off ? null : button;
  }

  /** Đính các ảnh và chờ tải xong; false nếu không đủ đúng số ảnh. */
  async attach(files: File[]): Promise<boolean> {
    const reacted = () => this.attached() > 0 || this.isUploading();
    for (const way of [this.byInput, this.byPaste, this.byDrop]) {
      if (!way(files)) continue;
      if (await waitFor(reacted, REACT_TIMEOUT)) break;
    }
    if (!reacted()) return false;
    const ready = () => this.attached() === files.length && !this.isUploading();
    return waitFor(ready, UPLOAD_TIMEOUT);
  }

  private byInput = (files: File[]): boolean => {
    const { file } = this.selectors;
    // Mẫu mặc định chỉ tìm trong khung soạn: trang có thể có ô chọn file khác.
    const own = file !== withDefaults({}).file;
    const input = own ? query(document, file) : this.inArea(file)[0];
    if (!(input instanceof HTMLInputElement) || (files.length > 1 && !input.multiple)) return false;
    input.files = transfer(files).files;
    for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true }));
    return true;
  };

  private byPaste = (files: File[]): boolean => {
    this.input.focus();
    const init = { clipboardData: transfer(files), bubbles: true, cancelable: true };
    this.input.dispatchEvent(new ClipboardEvent('paste', init));
    return true;
  };

  private byDrop = (files: File[]): boolean => {
    const init = { dataTransfer: transfer(files), bubbles: true, cancelable: true };
    for (const type of ['dragenter', 'dragover', 'drop']) {
      this.input.dispatchEvent(new DragEvent(type, init));
    }
    return true;
  };

  /** Gỡ chữ và ảnh do extension thêm; false nếu còn sót. */
  async clean(): Promise<boolean> {
    if (composerText(this.input)) clear(this.input);
    return waitFor(() => {
      // Gỡ từng ảnh một: gỡ xong trang dựng lại các nút còn lại.
      this.inArea(REMOVE)[0]?.click();
      return !this.isBusy() && this.attached() <= 0;
    }, 5000);
  }
}

function transfer(files: File[]): DataTransfer {
  const data = new DataTransfer();
  for (const file of files) data.items.add(file);
  return data;
}

/** Ghi lại vùng tin nhắn trước khi gửi, để sau đó chỉ xét các tin mới. */
export function watchMessages(selectors: All, text: string, images: number) {
  const region = () => query(document, selectors.messages);
  const marked = () => [...(region()?.querySelectorAll('[data-message-id]') ?? [])];
  const wanted = squash(text);
  const count = (els: Element[]) => ({
    texts: wanted ? els.reduce((n, el) => n + contentOf(el).split(wanted).length - 1, 0) : 0,
    images: els.reduce((n, el) => n + el.querySelectorAll(selectors.sentImage).length, 0),
  });
  const whole = () => count([region()].filter((el) => el !== null));
  const before = whole();
  const lastId = marked().at(-1)?.getAttribute('data-message-id');

  /** Chữ và đủ số ảnh đã hiện trong các tin mới. */
  return () => {
    let now = whole();
    let base = before;
    if (lastId) {
      const list = marked();
      const index = list.findLastIndex((el) => el.getAttribute('data-message-id') === lastId);
      // Tin cũ nạp thêm lúc này không được tính là tin vừa gửi.
      if (index < 0) return false;
      now = count(list.slice(index + 1));
      base = { texts: 0, images: 0 };
    }
    return (!wanted || now.texts > base.texts) && now.images >= base.images + images;
  };
}
