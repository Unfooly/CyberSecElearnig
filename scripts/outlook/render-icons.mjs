// Ikony PNG dodatku „Zgłoś phishing” w Outlooku (D-285) z apps/web/public/icon.svg. Outlook wymaga PNG (manifest: IconUrl 64,
// HighResolutionIconUrl 128, przycisk 16/32/80). Uruchom po zmianie logo: `node scripts/outlook/render-icons.mjs`.
// `sharp` jest zależnością apps/api (hoistowaną do głównego node_modules) - skrypt to narzędzie deweloperskie, nie część builda web.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const source = path.join(root, 'apps/web/public/icon.svg');
const target = path.join(root, 'apps/web/public/outlook');

for (const size of [16, 32, 64, 80, 128]) {
  const file = path.join(target, `icon-${size}.png`);
  await sharp(source, { density: Math.max(72, (72 * size) / 64) * 2 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(file);
  console.log(`zapisano ${path.relative(root, file)}`);
}
