// Zrzuty strony głównej „fiolet” (D-257, PR 2) - do opisu PR i docs/brand/screens/fiolet/ (katalog lokalny, poza repo).
// Użycie: uruchom `npx next dev -p <port>` w apps/web (bez COMING_SOON), potem
//   node scripts/screenshot-landing.mjs <katalog-wyjściowy> http://localhost:<port> [plik-wzorca.png]
// Robi 1600×1000 i 390×844: cała strona i pierwszy ekran; z wzorcem - zestawienie „wzorzec | wdrożenie”. Kod wyjścia 1 przy poziomym
// przewijaniu.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [out, base, reference] = process.argv.slice(2);
if (!out || !base) {
  console.error('Użycie: node scripts/screenshot-landing.mjs <katalog> <bazowy-url> [plik-wzorca.png]');
  process.exit(2);
}
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
let failed = false;
for (const [width, height] of [
  [1600, 1000],
  [390, 844],
]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 240_000 });
  await page.waitForTimeout(1500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(`strona-glowna-${width}: poziomy scroll ${overflow}px`);
  if (overflow > 0) failed = true;
  const full = join(out, `strona-glowna-${width}.png`);
  await page.screenshot({ path: full, fullPage: true });
  await page.screenshot({ path: join(out, `strona-glowna-${width}-ekran.png`) });
  if (reference && width === 1600 && existsSync(reference)) {
    const compare = await browser.newPage({ viewport: { width: 3240, height: 1080 }, deviceScaleFactor: 0.5 });
    const dataUri = (path) => `data:image/png;base64,${readFileSync(path).toString('base64')}`;
    await compare.setContent(
      `<body style="margin:0;background:#000;display:flex;align-items:flex-start;gap:40px;padding:40px;font:600 22px sans-serif;color:#fff">` +
        `<figure style="margin:0;width:1600px"><figcaption>wzorzec</figcaption><img src="${dataUri(reference)}" style="width:1600px"></figure>` +
        `<figure style="margin:0;width:1600px"><figcaption>wdrożenie</figcaption><img src="${dataUri(full)}" style="width:1600px"></figure></body>`,
    );
    await compare.waitForTimeout(300);
    await compare.screenshot({ path: join(out, 'strona-glowna-obok-wzorca.png'), fullPage: true });
    await compare.close();
  }
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
