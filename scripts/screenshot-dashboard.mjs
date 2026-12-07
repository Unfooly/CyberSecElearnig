// Zrzuty dashboardu administratora z podglądu /dev/dashboard-harness (D-238) - do opisu PR i docs/brand/screens/dashboard/.
// Użycie: uruchom `NEXT_PUBLIC_DEV_HARNESS=1 npx next dev -p <port>` w apps/web, potem
//   node scripts/screenshot-dashboard.mjs <katalog-wyjściowy> http://localhost:<port>
// Robi: demo i organizacja testowa (mało danych) w 1440 i 390 px (całe strony), wydruk (media print, ma być jasny) i sprawdza, że strona
// nie przewija się w poziomie (kod wyjścia 1, jeśli tak).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [out, base] = process.argv.slice(2);
if (!out || !base) {
  console.error('Użycie: node scripts/screenshot-dashboard.mjs <katalog> <bazowy-url>');
  process.exit(2);
}
mkdirSync(out, { recursive: true });

// Zakładki (przebudowa 2026-12-07): każda zakładka w 1827×1010 (ekran makiety `dashboard-przeglad`), demo i organizacja testowa; Przegląd
// dodatkowo w 1440 i 390. `fit` - Przegląd ma się zmieścić na jednym ekranie (strona nie przewija się w pionie, kod wyjścia 1, jeśli tak).
const TABS = ['przeglad', 'szkolenia', 'symulacje', 'dzialy', 'zgloszenia', 'dowody'];
const tabShots = TABS.flatMap((tab) =>
  [
    ['demo', ''],
    ['test-org', 'data=small'],
  ].map(([org, data]) => ({
    name: `dashboard-${tab}-${org}-1827`,
    width: 1827,
    height: 1010,
    query: `?${[data, tab === 'przeglad' ? '' : `widok=${tab}`].filter(Boolean).join('&')}`,
    fit: tab === 'przeglad',
    viewportOnly: tab === 'przeglad',
  })),
);

// Pakiet dowodów (D-240) - podgląd /dev/evidence-harness (przykładowe dane i organizacja bez danych).
const shots = [
  ...tabShots,
  { name: 'dashboard-przeglad-demo-1440', width: 1440, query: '' },
  { name: 'dashboard-przeglad-demo-390', width: 390, query: '' },
  { name: 'dashboard-przeglad-test-org-390', width: 390, query: '?data=small' },
  // `max` (B-215): najdłuższe teksty i pełne listy - Przegląd nadal mieści się na jednym ekranie.
  { name: 'dashboard-przeglad-max-1827', width: 1827, height: 1010, query: '?data=max', fit: true, viewportOnly: true },
  { name: 'dashboard-przeglad-max-390', width: 390, query: '?data=max' },
  { name: 'dashboard-league-off-1440', width: 1440, query: '?league=off&widok=dzialy' },
  // Okno „Ustaw trudność symulacji” (D-242) - otwarte na starcie; zrzut samego ekranu (okno jest przypięte do widoku).
  { name: 'dashboard-difficulty-dialog-1440', width: 1440, query: '?difficulty=open&widok=dzialy', viewportOnly: true },
  { name: 'dashboard-difficulty-dialog-390', width: 390, query: '?difficulty=open&widok=dzialy', viewportOnly: true },
  { name: 'evidence-demo-1440', width: 1440, path: '/dev/evidence-harness', query: '' },
  { name: 'evidence-demo-390', width: 390, path: '/dev/evidence-harness', query: '' },
  { name: 'evidence-empty-390', width: 390, path: '/dev/evidence-harness', query: '?data=empty' },
];

const browser = await chromium.launch();
let failed = false;
for (const shot of shots) {
  const page = await browser.newPage({ viewport: { width: shot.width, height: shot.height ?? 900 }, deviceScaleFactor: 1 });
  await page.goto(`${base}${shot.path ?? '/dev/dashboard-harness'}${shot.query}`, { waitUntil: 'networkidle', timeout: 180_000 });
  await page.waitForTimeout(1500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (shot.fit) {
    const below = await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight);
    console.log(`${shot.name}: pionowy scroll ${below}px (ma być 0)`);
    if (below > 0) failed = true;
  }
  const smallText = await page.evaluate(() =>
    [...document.querySelectorAll('main *')].filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 12 && !el.closest('.sr-only, svg')).length,
  );
  console.log(`${shot.name}: poziomy scroll ${overflow}px, elementy z tekstem < 12px: ${smallText}`);
  if (overflow > 0) failed = true;
  await page.screenshot({ path: join(out, `${shot.name}.png`), fullPage: !shot.viewportOnly });
  await page.close();
}
const print = await browser.newPage({ viewport: { width: 1100, height: 900 } });
await print.goto(`${base}/dev/dashboard-harness`, { waitUntil: 'networkidle', timeout: 180_000 });
await print.emulateMedia({ media: 'print' });
await print.waitForTimeout(1000);
console.log('wydruk - tło:', await print.evaluate(() => getComputedStyle(document.querySelector('[data-theme]')).backgroundColor));
await print.screenshot({ path: join(out, 'dashboard-print.png'), fullPage: true });
await print.goto(`${base}/dev/evidence-harness`, { waitUntil: 'networkidle', timeout: 180_000 });
await print.emulateMedia({ media: 'print' });
await print.waitForTimeout(1000);
await print.screenshot({ path: join(out, 'evidence-print.png'), fullPage: true });
await browser.close();
process.exit(failed ? 1 : 0);
