import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('manifest chỉ xin đúng các quyền cần dùng, không mở file cho trang web', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8')) as Record<
    string,
    unknown
  >;
  expect(manifest.permissions).toEqual(['storage', 'unlimitedStorage', 'identity', 'alarms']);
  expect(manifest.host_permissions).toEqual(['https://graph.facebook.com/*']);
  for (const key of [
    'web_accessible_resources',
    'externally_connectable',
    'content_security_policy',
  ]) {
    expect(manifest).not.toHaveProperty(key);
  }
});

test('mọi icon khai báo trong manifest đều có file', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8')) as {
    icons: Record<string, string>;
    action: { default_icon: Record<string, string> };
  };
  const files = [...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)];
  expect(files.filter((file) => !existsSync(`public/${file}`))).toEqual([]);
});
