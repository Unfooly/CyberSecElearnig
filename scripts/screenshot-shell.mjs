// Zrzuty szkieletu panelu „fiolet” (D-257) z podglądów /dev/* - do opisu PR i docs/brand/screens/fiolet/.
// Użycie: uruchom `NEXT_PUBLIC_DEV_HARNESS=1 npx next dev -p <port>` w apps/web, potem
//   node scripts/screenshot-shell.mjs <katalog-wyjściowy> http://localhost:<port> [katalog-wzorców]
// Robi: 1600×1000 (ekran, bez przewijania) i 390 (cała strona) dla panelu administratora (demo i organizacja testowa z małą liczbą danych),
// paska bocznego rozwiniętego, okna i panelu pracownika; z katalogiem wzorców dokłada zestawienie „wzorzec | wdrożenie”. Sprawdza brak
// poziomego przewijania (kod wyjścia 1, jeśli jest).
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [out, base, references] = process.argv.slice(2);
if (!out || !base) {
  console.error('Użycie: node scripts/screenshot-shell.mjs <katalog> <bazowy-url> [katalog-wzorców]');
  process.exit(2);
}
mkdirSync(out, { recursive: true });

const shots = [
  { name: 'admin-dashboard-demo', path: '/dev/dashboard-harness', reference: 'unfooly-01-dashboard.png' },
  { name: 'admin-dashboard-test-org', path: '/dev/dashboard-harness?data=small', reference: 'unfooly-01-dashboard.png' },
  { name: 'admin-elementy', path: '/dev/admin-theme-harness', reference: 'unfooly-05-zespol.png' },
  { name: 'admin-pasek-rozwiniety', path: '/dev/admin-theme-harness', expanded: true },
  { name: 'admin-okno', path: '/dev/admin-theme-harness?modal=1', viewportOnly: true },
  // Podpowiedź ikony paska bocznego na fokusie z klawiatury (Tab do drugiej pozycji nawigacji).
  { name: 'admin-podpowiedz-fokus', path: '/dev/admin-theme-harness', viewportOnly: true, focusNav: 2, desktopOnly: true },
  { name: 'pracownik-elementy', path: '/dev/admin-theme-harness?shell=employee', reference: 'unfooly-02-kursy.png' },
];
const sizes = [
  { suffix: '1600', width: 1600, height: 1000, viewportOnly: true },
  { suffix: '390', width: 390, height: 844, viewportOnly: false },
  // Laptop 1366×768 (obszar strony ~650 px): cały pasek boczny musi się zmieścić w oknie.
  { suffix: '1366x650', width: 1366, height: 650, viewportOnly: true, adminOnly: true },
];

const browser = await chromium.launch();
let failed = false;
for (const shot of shots) {
  for (const size of sizes) {
    if (shot.desktopOnly && size.width < 1024) continue;
    if (size.adminOnly && !shot.name.startsWith('admin-')) continue;
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
    if (shot.expanded) await context.addInitScript(() => window.localStorage.setItem('unfooly.sidebar.expanded', '1'));
    const page = await context.newPage();
    await page.goto(`${base}${shot.path}`, { waitUntil: 'networkidle', timeout: 180_000 });
    await page.waitForTimeout(1200);
    if (shot.focusNav) {
      await page.locator('aside nav a').nth(shot.focusNav - 1).focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await page.waitForTimeout(300);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    console.log(`${shot.name}-${size.suffix}: poziomy scroll ${overflow}px`);
    if (overflow > 0) failed = true;
    // Ostatni element paska bocznego („Wyloguj”) w oknie - inaczej przycisk jest nieosiągalny (pasek jest fixed).
    if (size.width >= 1024) {
      const sidebarBottom = await page.evaluate(() => {
        const items = document.querySelectorAll('aside[aria-label="Panel administratora"] a, aside[aria-label="Panel administratora"] button');
        const last = items[items.length - 1];
        return last ? Math.round(window.innerHeight - last.getBoundingClientRect().bottom) : null;
      });
      if (sidebarBottom !== null) {
        console.log(`${shot.name}-${size.suffix}: zapas pod paskiem bocznym ${sidebarBottom}px`);
        if (sidebarBottom < 0) failed = true;
      }
    }
    const file = join(out, `${shot.name}-${size.suffix}.png`);
    await page.screenshot({ path: file, fullPage: !(size.viewportOnly || shot.viewportOnly) });
    // Zestawienie z wzorcem (tylko 1600 - wzorce są desktopowe).
    if (references && shot.reference && size.suffix === '1600' && existsSync(join(references, shot.reference))) {
      const compare = await browser.newPage({ viewport: { width: 3240, height: 1080 }, deviceScaleFactor: 0.5 });
      // Data URI - strona z setContent (about:blank) nie wczyta obrazów z file://.
      const dataUri = (path) => `data:image/png;base64,${readFileSync(path).toString('base64')}`;
      const left = dataUri(join(references, shot.reference));
      const right = dataUri(file);
      await compare.setContent(
        `<body style="margin:0;background:#000;display:flex;gap:40px;padding:40px;font:600 22px sans-serif;color:#fff">` +
          `<figure style="margin:0;width:1600px"><figcaption>wzorzec</figcaption><img src="${left}" style="width:1600px"></figure>` +
          `<figure style="margin:0;width:1600px"><figcaption>wdrożenie</figcaption><img src="${right}" style="width:1600px"></figure></body>`,
      );
      await compare.waitForTimeout(300);
      await compare.screenshot({ path: join(out, `${shot.name}-obok-wzorca.png`), fullPage: true });
      await compare.close();
    }
    await context.close();
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
