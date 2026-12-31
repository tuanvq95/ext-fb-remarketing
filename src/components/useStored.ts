import { useEffect, useState } from 'react';

/** Đọc dữ liệu từ storage và tự cập nhật khi key liên quan thay đổi. */
export function useStored<T>(read: () => Promise<T>, key: string): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    const load = () => void read().then(setValue);
    load();
    const onChanged = (changes: object, area: string) => {
      if (area === 'local' && key in changes) load();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, [read, key]);
  return value;
}
