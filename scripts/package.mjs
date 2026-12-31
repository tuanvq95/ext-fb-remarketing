// Đóng gói dist/ thành release/fanpage-remarketing-<version>.zip (chạy trên Windows).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));
const target = `release/fanpage-remarketing-${version}.zip`;
mkdirSync('release', { recursive: true });
rmSync(target, { force: true });
execFileSync(
  'powershell',
  ['-NoProfile', '-Command', `Compress-Archive -Path dist/* -DestinationPath ${target}`],
  { stdio: 'inherit' },
);
console.log(`Đã tạo ${target}`);
