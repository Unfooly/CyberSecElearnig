// Kontrast WCAG 2.1 AA (axe, reguła color-contrast) na trasach dostępnych bez backendu: strony publiczne i podglądy /dev/* (D-290).
// Użycie: uruchom w apps/web `NEXT_PUBLIC_DEV_HARNESS=1 npx next dev -p <port>`, potem
//   node scripts/a11y-contrast.mjs <bazowy-url> [--out <plik.json>] [--theme dark|light|both] [--strict]
// Motyw jasny: atrybut data-theme="dark" podmieniony na "light" po załadowaniu (aplikacja nie ma przełącznika motywu - jasny to tokeny :root,
// jasne wyspy odtwarzacza i wydruk). Wynik: tabela trasa | szerokość | motyw | naruszenia, opcjonalnie JSON ze szczegółami.
// --strict: kod wyjścia 1 przy jakimkolwiek naruszeniu (docelowo w CI; dziś krok nieblokujący).
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const base = args.find((arg) => /^https?:\/\//.test(arg));
const option = (name) => {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
};
if (!base) {
  console.error('Użycie: node scripts/a11y-contrast.mjs <bazowy-url> [--out <plik.json>] [--theme dark|light|both] [--strict]');
  process.exit(2);
}
const themeArg = option('--theme') ?? 'both';
if (!['dark', 'light', 'both'].includes(themeArg)) {
  console.error(`--theme: dark, light albo both (podano: ${themeArg})`);
  process.exit(2);
}
const themes = themeArg === 'both' ? ['dark', 'light'] : [themeArg];
// Wyniki „incomplete” axe (tekst na gradiencie/poświacie, np. .page-glow, card-sheen) są tylko liczone - te pary pokrywa test jednostkowy
// theme-contrast.test.ts (poświata nałożona na tło).
const strict = args.includes('--strict');
const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

// darkOnly: strona bez wariantu jasnego (landing ma stałe kolory ciemnej sekcji - `_landing/layout-constants.ts`, D-257); wymuszony
// jasny motyw dałby fałszywe naruszenia (biały tekst sekcji filmu na jasnym tle), więc sprawdzamy ją tylko w ciemnym.
const ROUTES = [
  { name: 'landing', path: '/', darkOnly: true },
  { name: 'logowanie', path: '/login' },
  { name: 'rejestracja', path: '/register' },
  { name: 'nie-pamietam-hasla', path: '/forgot-password' },
  { name: 'regulamin', path: '/regulamin' },
  { name: 'polityka-prywatnosci', path: '/polityka-prywatnosci' },
  { name: 'pracownik-start', path: '/dev/employee-home-harness' },
  { name: 'kursy', path: '/dev/courses-harness' },
  { name: 'osiagniecia', path: '/dev/achievements-harness' },
  { name: 'dashboard-admina', path: '/dev/dashboard-harness' },
  { name: 'dashboard-admina-malo-danych', path: '/dev/dashboard-harness?data=small' },
  { name: 'dashboard-okno-trudnosci', path: '/dev/dashboard-harness?difficulty=open' },
  { name: 'pakiet-dowodow', path: '/dev/evidence-harness' },
  { name: 'ustawienia-organizacja', path: '/dev/settings-harness?sekcja=organizacja' },
  { name: 'ustawienia-pracownicy', path: '/dev/settings-harness?sekcja=pracownicy' },
  { name: 'ustawienia-powiadomienia', path: '/dev/settings-harness?sekcja=powiadomienia' },
  { name: 'ustawienia-prywatnosc', path: '/dev/settings-harness?sekcja=prywatnosc' },
  { name: 'ustawienia-bezpieczenstwo', path: '/dev/settings-harness?sekcja=bezpieczenstwo' },
  { name: 'ustawienia-konto', path: '/dev/settings-harness?sekcja=konto' },
  { name: 'elementy-panelu', path: '/dev/admin-theme-harness' },
  { name: 'elementy-panelu-okno', path: '/dev/admin-theme-harness?modal=1' },
  { name: 'elementy-pracownika', path: '/dev/admin-theme-harness?shell=employee' },
  { name: 'modul-start', path: '/dev/player-harness?start=1' },
  { name: 'modul-scena', path: '/dev/player-harness' },
  { name: 'modul-rozmowa', path: '/dev/player-harness?block=rozmowa-anna' },
  { name: 'modul-mail', path: '/dev/player-harness?block=ten-mail' },
  { name: 'modul-akta', path: '/dev/player-harness?block=akta-sprawy' },
  { name: 'modul-podsumowanie', path: '/dev/player-harness?block=rozwiazanie-sprawy' },
  { name: 'modul-quiz-niezaliczony', path: '/dev/player-harness?start=1&completed=1&quizFailed=1' },
  { name: 'modul-koniec', path: '/dev/player-harness?start=1&completed=1&reward=1' },
];
const VIEWPORTS = [
  { label: '1440', width: 1440, height: 900 },
  { label: '390', width: 390, height: 844 },
];

const browser = await chromium.launch();
const results = [];
for (const route of ROUTES) {
  for (const viewport of VIEWPORTS) {
    for (const theme of themes) {
      if (route.darkOnly && theme === 'light') continue;
      // bypassCSP: axe wstrzykiwany jako skrypt inline - CSP strony (nonce) by go zablokował. Tylko w tym narzędziu, nie w aplikacji.
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, reducedMotion: 'reduce', bypassCSP: true });
      const page = await context.newPage();
      let entry = { route: route.name, path: route.path, viewport: viewport.label, theme, violations: [], incomplete: 0, error: null };
      try {
        await page.goto(`${base}${route.path}`, { waitUntil: 'networkidle', timeout: 180_000 });
        await page.waitForTimeout(800);
        if (theme === 'light') {
          await page.evaluate(() => {
            for (const element of document.querySelectorAll('[data-theme="dark"]')) element.setAttribute('data-theme', 'light');
          });
          await page.waitForTimeout(200);
        }
        await page.addScriptTag({ content: axeSource });
        const outcome = await page.evaluate(async () => {
          // eslint-disable-next-line no-undef
          const run = await axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['violations', 'incomplete'] });
          const nodes = (list) =>
            list.flatMap((rule) =>
              rule.nodes.map((node) => ({
                target: node.target.join(' '),
                html: node.html.slice(0, 160),
                ...(node.any[0]?.data ?? {}),
              })),
            );
          return { violations: nodes(run.violations), incomplete: nodes(run.incomplete).length };
        });
        entry = { ...entry, ...outcome };
      } catch (error) {
        entry.error = String(error).slice(0, 200);
      }
      results.push(entry);
      console.log(`${route.name} | ${viewport.label} | ${theme} | ${entry.error ? `BŁĄD: ${entry.error}` : `${entry.violations.length} naruszeń (niepewne: ${entry.incomplete})`}`);
      await context.close();
    }
  }
}
await browser.close();

const out = option('--out');
if (out) writeFileSync(out, JSON.stringify(results, null, 2));
const total = results.reduce((sum, entry) => sum + entry.violations.length, 0);
console.log(`Razem naruszeń: ${total}`);
if (strict && (total > 0 || results.some((entry) => entry.error))) process.exit(1);
