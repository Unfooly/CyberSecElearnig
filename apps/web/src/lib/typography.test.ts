import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import resolveConfig from 'tailwindcss/resolveConfig';
import tailwindConfig from '../../tailwind.config';

// Typografia panelu (D-316): font, `text-xs` i wygładzanie ustawiane tokenami w globals.css - test pilnuje mechaniki, bo jsdom nie liczy
// stylów, a regresja (np. `antialiased` wrócone na body) przeszłaby testy komponentów bez śladu.
const css = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8').replace(/\r\n/g, '\n');

/** Treść bloku zaczynającego się od `selector {` na początku linii (bez wcięcia), do `}` na początku linii. */
function topBlock(selector: string): string {
  const open = `\n${selector} {\n`;
  const start = css.indexOf(open);
  if (start === -1) throw new Error(`Brak bloku ${selector}`);
  return css.slice(start + open.length, css.indexOf('\n}', start + open.length));
}

/** Wszystkie deklaracje własności (bez komentarzy) wraz z selektorem bloku, w którym stoją - najbliższy `selektor {` wyżej. */
function declarationsOf(property: string): { selector: string; value: string }[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const result: { selector: string; value: string }[] = [];
  for (const match of stripped.matchAll(new RegExp(`${property}:\\s*([^;]+);`, 'g'))) {
    const before = stripped.slice(0, match.index);
    const selector = /([^{};]+)\{[^{}]*$/.exec(before)?.[1].trim() ?? '';
    result.push({ selector, value: match[1].trim() });
  }
  return result;
}

describe('typografia panelu (D-316)', () => {
  it(':root - font marki i `text-xs` 12/16 px poza panelem', () => {
    const root = topBlock(":root,\n[data-theme='light']");
    expect(root).toMatch(/--font-ui: var\(--font-jakarta\)/);
    expect(root).toMatch(/--fs-xs: 12px;/);
    expect(root).toMatch(/--lh-xs: 16px;/);
  });

  it("[data-ui='saas'] - Inter, `text-xs` 13/20 px, waga regularna i warianty glifów", () => {
    const panel = topBlock("[data-ui='saas']");
    expect(panel).toMatch(/--font-ui: var\(--font-inter\)/);
    expect(panel).toMatch(/--fs-xs: 13px;/);
    expect(panel).toMatch(/--lh-xs: 20px;/);
    expect(panel).toMatch(/font-family: var\(--font-ui\);/);
    expect(panel).toMatch(/font-weight: 400;/);
    expect(panel).toMatch(/font-feature-settings: 'cv02', 'cv03', 'cv04', 'cv11';/);
  });

  it('fonty z repo: podzbiór latin, potem latin-ext (polskie litery), dopiero potem font zastępczy; build nie sięga do Google', () => {
    // Font zastępczy przed `-ext` przejąłby ą, ł, ż... (tych liter nie ma w podzbiorze latin).
    expect(topBlock(":root,\n[data-theme='light']")).toContain("--font-ui: var(--font-jakarta), var(--font-jakarta-ext), 'Plus Jakarta Sans Fallback',");
    expect(topBlock("[data-ui='saas']")).toContain("--font-ui: var(--font-inter), var(--font-inter-ext), 'Inter Fallback',");
    const theme = resolveConfig(tailwindConfig).theme as unknown as { fontFamily: Record<string, string[]> };
    expect(theme.fontFamily.typewriter.slice(0, 3)).toEqual(['var(--font-typewriter)', 'var(--font-typewriter-ext)', '"Courier Prime Fallback"']);

    const app = join(__dirname, '..', 'app');
    const fonts = readFileSync(join(app, 'fonts.ts'), 'utf8');
    for (const source of [fonts, readFileSync(join(app, 'layout.tsx'), 'utf8')]) expect(source).not.toMatch(/from 'next\/font\/google'/);
    const files = [...fonts.matchAll(/'(\.\/fonts\/[^']+\.woff2)'/g)].map((match) => match[1]);
    expect(files).toHaveLength(8);
    for (const file of files) expect(readFileSync(join(app, file)).subarray(0, 4).toString('latin1')).toBe('wOF2');
    for (const name of ['Plus Jakarta Sans', 'Inter', 'Courier Prime']) expect(css).toContain(`font-family: '${name} Fallback';`);
  });

  it('wygładzanie `antialiased` wyłącznie w ciemnym motywie - nigdy na body ani w jasnym', () => {
    const antialiased = declarationsOf('-webkit-font-smoothing').filter((item) => item.value === 'antialiased');
    expect(antialiased.map((item) => item.selector)).toEqual(["[data-theme='dark']"]);
    // Jasne wyspy (D-270) w ciemnej ramie wracają do domyślnego renderowania.
    const auto = declarationsOf('-webkit-font-smoothing').filter((item) => item.value === 'auto');
    expect(auto.map((item) => item.selector)).toEqual(["[data-theme='light']"]);
  });

  it('Tailwind: `font-sans` i `text-xs` czytają tokeny', () => {
    const theme = resolveConfig(tailwindConfig).theme as unknown as {
      fontFamily: Record<string, string[]>;
      fontSize: Record<string, [string, { lineHeight: string }]>;
    };
    expect(theme.fontFamily.sans).toEqual(['var(--font-ui)']);
    expect(theme.fontSize.xs).toEqual(['var(--fs-xs)', { lineHeight: 'var(--lh-xs)' }]);
    // Pozostałe rozmiary bez zmian (rozszerzenie, nie podmiana skali).
    expect(theme.fontSize.sm[0]).toBe('0.875rem');
  });
});
