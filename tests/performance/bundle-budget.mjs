import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST_ASSETS = join(process.cwd(), 'frontend', 'dist', 'assets');
const MAX_GZIP_BYTES = 250 * 1024; // 250 KB target per spec §3.3

if (!existsSync(DIST_ASSETS)) {
  console.error('Missing frontend/dist/assets. Run "npm run build" first.');
  process.exit(1);
}

const files = readdirSync(DIST_ASSETS).filter((f) => f.endsWith('.js') || f.endsWith('.css'));
let mainBundleGzip = 0;

console.log('=== Frontend Production Bundle Gzip Audit ===');
for (const file of files) {
  const raw = readFileSync(join(DIST_ASSETS, file));
  const gz = gzipSync(raw).length;
  const kb = (gz / 1024).toFixed(2);
  console.log(`- ${file}: ${kb} KB gzip (raw ${(raw.length / 1024).toFixed(2)} KB)`);
  if (file.startsWith('index-') && file.endsWith('.js')) {
    mainBundleGzip += gz;
  }
}

console.log(
  `\nMain JS bundle gzip total: ${(mainBundleGzip / 1024).toFixed(2)} KB / Limit: 250.00 KB`,
);

if (mainBundleGzip > MAX_GZIP_BYTES) {
  console.error('FAIL: Main JS bundle exceeds 250 KB gzip limit!');
  process.exit(1);
}

console.log('PASS: Bundle size is within the <= 250 KB gzip budget.');
