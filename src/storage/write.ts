/** Hàng đợi: các thao tác đọc-sửa-ghi chạy lần lượt, không đè nhau. */
export function createLock() {
  let queue: Promise<unknown> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  };
}

export async function writeStorage(items: Record<string, unknown>): Promise<void> {
  try {
    await chrome.storage.local.set(items);
  } catch (error) {
    if (String(error).toLowerCase().includes('quota')) {
      throw new Error('Bộ nhớ extension đã đầy: hãy export dữ liệu rồi xoá bớt', { cause: error });
    }
    throw error;
  }
}
