import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

// Motywy kolorów (D-237, WCAG AA): wartości czytane wprost z globals.css (kanały --c-* i warianty --*-soft-c), więc zmiana tokenu bez
// sprawdzenia kontrastu wywala CI. Tekst zwykły >= 4.5:1 (także na tłach „soft” pigułek i komunikatów); biały na przyciskach >= 4.5:1;
// blok wydruku przywraca KAŻDY jasny token.
type Rgb = [number, number, number];
// CRLF -> LF: na Windows plik może mieć końce linii CRLF (git autocrlf).
const css = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8').replace(/\r\n/g, '\n');

/** Blok reguły zaczynający się DOKŁADNIE od `selector {` na początku linii (z podanym wcięciem); koniec - `}` z tym samym wcięciem. */
function block(selector: string, indent = '', from = 0): string {
  const open = `\n${indent}${selector} {\n`;
  const start = css.indexOf(open, from);
  if (start === -1) throw new Error(`Brak bloku ${selector}`);
  const end = css.indexOf(`\n${indent}}`, start + open.length);
  return css.slice(start, end);
}

function channels(source: string): Record<string, Rgb> {
  const result: Record<string, Rgb> = {};
  for (const match of source.matchAll(/--c-([a-z0-9-]+):\s*(\d+) (\d+) (\d+);/g)) {
    result[match[1]] = [Number(match[2]), Number(match[3]), Number(match[4])];
  }
  return result;
}

/** Warianty soft: `#rrggbb` albo `rgb(r g b / a)` - wynik nałożony na podane tło. */
function softs(source: string, background: Rgb): Record<string, Rgb> {
  const result: Record<string, Rgb> = {};
  for (const match of source.matchAll(/--([a-z]+)-soft-c:\s*([^;]+);/g)) {
    const value = match[2].trim();
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
    const rgba = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(value);
    if (hex) result[match[1]] = [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16)];
    else if (rgba) {
      const alpha = Number(rgba[4]);
      result[match[1]] = [1, 2, 3].map((i) => Math.round(Number(rgba[i]) * alpha + background[i - 1] * (1 - alpha))) as Rgb;
    } else throw new Error(`Nieznany format ${match[1]}-soft-c: ${value}`);
  }
  return result;
}

function luminance([r, g, b]: Rgb): number {
  const linear = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const rootBlock = block(':root');
const darkBlock = block("[data-theme='dark']");
const printBlock = block("[data-theme='dark']", '  ', css.indexOf('@media print'));
const light = channels(rootBlock);
const dark = { ...light, ...channels(darkBlock) };
const lightSoft = softs(rootBlock, light.surface);
const darkSoft = softs(darkBlock, dark.surface);
const WHITE: Rgb = [255, 255, 255];

describe.each([
  ['jasny', light, lightSoft],
  ['ciemny', dark, darkSoft],
])('motyw %s - kontrast tekstu AA', (_name, t, soft) => {
  const texts = ['ink', 'ink-2', 'muted', 'accent-ink', 'success-ink', 'warning-ink', 'danger-ink'];
  const backgrounds = ['paper', 'surface', 'raised', 'hover'];

  it.each(texts.flatMap((text) => backgrounds.map((bg) => [text, bg] as const)))('%s na %s >= 4.5:1', (text, bg) => {
    expect(contrast(t[text], t[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['accent-ink', 'accent'],
    ['success-ink', 'success'],
    ['warning-ink', 'warning'],
    ['danger-ink', 'danger'],
  ] as const)('%s na tle %s-soft (pigułki, komunikaty) >= 4.5:1', (text, tone) => {
    expect(contrast(t[text], soft[tone])).toBeGreaterThanOrEqual(4.5);
  });

  it('biały tekst na przycisku głównym i niebezpiecznym (także pod kursorem) >= 4.5:1', () => {
    for (const fill of ['accent-fill', 'accent-hover', 'danger-fill', 'danger-fill-hover']) {
      expect(contrast(WHITE, t[fill])).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('ciemny motyw - wartości z decyzji właściciela (D-237)', () => {
  it('tło, powierzchnie, linie i tekst', () => {
    expect(dark.paper).toEqual([14, 14, 16]);
    expect(dark.surface).toEqual([23, 23, 26]);
    expect(dark.raised).toEqual([30, 30, 34]);
    expect(dark.border).toEqual([42, 42, 47]);
    expect(dark.ink).toEqual([242, 242, 239]);
    expect(dark.muted).toEqual([168, 168, 163]);
    expect(dark['accent-fill']).toEqual([108, 92, 231]);
  });
});

/** Token `--name: rgb(r g b / a);` z bloku ciemnego motywu. */
function rgba(name: string): { rgb: Rgb; alpha: number } {
  const match = new RegExp(`--${name}:\\s*rgb\\((\\d+) (\\d+) (\\d+) \\/ ([\\d.]+)\\);`).exec(darkBlock);
  if (!match) throw new Error(`Brak tokenu --${name}`);
  return { rgb: [Number(match[1]), Number(match[2]), Number(match[3])], alpha: Number(match[4]) };
}
function over(background: Rgb, layer: { rgb: Rgb; alpha: number }): Rgb {
  return background.map((value, i) => value * (1 - layer.alpha) + layer.rgb[i] * layer.alpha) as Rgb;
}

describe('ciemny motyw - gradienty (D-243)', () => {
  // Najjaśniejszy możliwy punkt tła strony: obie poświaty w pełnej sile w jednym miejscu, pod pasem sekcji w pełnej sile jego akcentu.
  const page = over(over(dark.paper, rgba('glow-accent')), rgba('glow-lilac'));
  const band = over(over(page, rgba('band-bg')), rgba('band-glow'));
  const texts = ['ink', 'ink-2', 'muted', 'accent-ink', 'success-ink', 'warning-ink', 'danger-ink'];

  it.each(texts)('%s na najjaśniejszym punkcie tła strony i pasa sekcji >= 4.5:1', (text) => {
    expect(contrast(dark[text], page)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark[text], band)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(texts)('%s na końcu gradientu karty (card-tint) >= 4.5:1', (text) => {
    expect(contrast(dark[text], dark['card-tint'])).toBeGreaterThanOrEqual(4.5);
  });

  it('pigułki „soft” na końcu gradientu karty >= 4.5:1', () => {
    const tintSoft = softs(darkBlock, dark['card-tint']);
    for (const [text, tone] of [
      ['accent-ink', 'accent'],
      ['success-ink', 'success'],
      ['warning-ink', 'warning'],
      ['danger-ink', 'danger'],
    ] as const) {
      expect({ tone, ok: contrast(dark[text], tintSoft[tone]) >= 4.5 }).toEqual({ tone, ok: true });
    }
  });

  it('gradienty są tylko na ekranie (wydruk płaski) i tylko pod ciemnym motywem', () => {
    const screenStart = css.indexOf('\n@media screen {\n');
    expect(screenStart).toBeGreaterThan(-1);
    const screenBlock = css.slice(screenStart, css.indexOf('\n}\n', screenStart));
    for (const selector of ["[data-theme='dark']::before {", "[data-theme='dark'] .dash-band-alt {", "[data-theme='dark'] .card-surface {"]) {
      expect(screenBlock).toContain(selector);
      expect(css.indexOf(selector)).toBe(css.indexOf(selector, screenStart));
    }
    // Żadnej innej reguły dla .card-surface (np. bez zakresu motywu, poza @media screen).
    expect(css.match(/^.*\.card-surface\b.*\{$/gm)?.map((line) => line.trim())).toEqual(["[data-theme='dark'] .card-surface {"]);
  });
});

describe('wydruk (@media print) - zawsze jasny', () => {
  it('przywraca każdy token z :root (kanały i warianty soft), z wartościami jasnymi poza białym tłem strony', () => {
    const print = channels(printBlock);
    for (const [name, value] of Object.entries(light)) {
      expect({ name, value: print[name] }).toEqual({ name, value: name === 'paper' ? [255, 255, 255] : value });
    }
    for (const name of Object.keys(lightSoft)) expect(printBlock).toContain(`--${name}-soft-c:`);
    expect(printBlock).toContain('--shadow-card: none;');
  });
});

describe('klasy Tailwinda', () => {
  // Warianty soft to var() z gotowym kolorem (w ciemnym motywie z alfą) - Tailwind 3 nie nałoży na nie /alpha i klasa po cichu znika.
  it('nikt nie używa wariantu soft z modyfikatorem przezroczystości (np. bg-accent-soft/60)', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(tsx|ts|css)$/.test(entry) && !entry.endsWith('.test.ts') && /-soft\/(\d|\[)/.test(readFileSync(path, 'utf8'))) offenders.push(path);
      }
    };
    walk(join(__dirname, '..'));
    expect(offenders).toEqual([]);
  });
});
