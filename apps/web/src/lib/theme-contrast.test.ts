import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import resolveConfig from 'tailwindcss/resolveConfig';
import tailwindConfig from '../../tailwind.config';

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

// Jasne tokeny dzielą blok z jasną wyspą (D-270) - jedna lista wartości dla :root i dla [data-theme='light'] w ciemnym motywie.
const rootBlock = block(":root,\n[data-theme='light']");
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
  // Tekst zwykły (także pomocniczy i placeholder: muted, muted-2) >= 4,5:1 na każdym tle panelu (D-290). `lilac` - tekst akcentu.
  const texts = ['ink', 'ink-2', 'muted', 'muted-2', 'accent-ink', 'lilac', 'success-ink', 'warning-ink', 'danger-ink', 'caution-ink', 'notice-ink'];
  const backgrounds = ['paper', 'frame', 'surface', 'raised', 'hover', 'nav-panel', 'field'];

  it.each(texts.flatMap((text) => backgrounds.map((bg) => [text, bg] as const)))('%s na %s >= 4.5:1', (text, bg) => {
    expect(contrast(t[text], t[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['accent-ink', 'accent'],
    ['success-ink', 'success'],
    ['warning-ink', 'warning'],
    ['danger-ink', 'danger'],
    ['caution-ink', 'caution'],
    ['notice-ink', 'notice'],
  ] as const)('%s na tle %s-soft (pigułki, komunikaty) >= 4.5:1', (text, tone) => {
    expect(contrast(t[text], soft[tone])).toBeGreaterThanOrEqual(4.5);
  });

  it('biały tekst na przycisku głównym i niebezpiecznym (także pod kursorem) >= 4.5:1', () => {
    for (const fill of ['accent-solid', 'accent-hover', 'danger-fill', 'danger-fill-hover']) {
      expect({ fill, ok: contrast(WHITE, t[fill]) >= 4.5 }).toEqual({ fill, ok: true });
    }
  });

  it('tekst pomocniczy na tle „soft” akcentu (zaznaczony wiersz tabeli, aktywna zakładka) >= 4.5:1', () => {
    for (const text of ['muted', 'muted-2', 'ink']) {
      expect({ text, ok: contrast(t[text], soft.accent) >= 4.5 }).toEqual({ text, ok: true });
    }
  });

  // Elementy interfejsu (WCAG 1.4.11) >= 3:1: obwódki pól i przełącznika w stanie wyłączonym (`border-strong`), pierścień fokusu i
  // paski postępu (`accent`), serie wykresów, kolory statusów jako kropki i tła sygnałów (`success|warning|danger`).
  it.each(['border-strong', 'accent', 'series-bad', 'series-good', 'success', 'warning', 'danger', 'info'])('element UI %s >= 3:1 na każdym tle', (element) => {
    for (const bg of backgrounds) {
      expect({ element, bg, ok: contrast(t[element], t[bg]) >= 3 }).toEqual({ element, bg, ok: true });
    }
  });

  it('przycisk główny pod kursorem jest ciemniejszy niż w spoczynku (nie jaśniejszy)', () => {
    expect(luminance(t['accent-hover'])).toBeLessThan(luminance(t['accent-solid']));
  });
});

describe('lustrzane zmienne hex (--muted, --accent-ink...) = kanały --c-* (SVG czyta hex, D-290)', () => {
  const hexOf = (source: string, name: string) => {
    const match = new RegExp(`\\n\\s*--${name}:\\s*#([0-9a-f]{6});`, 'i').exec(source);
    return match ? [0, 2, 4].map((i) => parseInt(match[1].slice(i, i + 2), 16)) : undefined;
  };
  const sources: Array<[string, string]> = [
    ['jasny', block(":root,\n[data-theme='light']")],
    ['ciemny', block("[data-theme='dark']")],
    ['wydruk', printBlock],
  ];
  it.each(sources)('motyw %s', (_name, source) => {
    const ch = channels(source);
    let checked = 0;
    for (const name of ['ink', 'muted', 'muted-2', 'accent', 'accent-hover', 'accent-ink']) {
      const hex = hexOf(source, name);
      if (hex && ch[name]) {
        expect({ name, hex }).toEqual({ name, hex: ch[name] });
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(4);
  });
});

describe('klasy tekstu statusów i akcentu (tailwind.config.ts, D-290)', () => {
  // `text-success|warning|danger|accent` muszą dawać odcień tekstowy (*-ink); jasne odcienie zostają dla teł i kropek.
  // Wynik scalenia konfiguracji (resolveConfig), nie tekst źródła.
  const theme = resolveConfig(tailwindConfig).theme as unknown as Record<string, Record<string, Record<string, string>>>;
  const channel = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;
  it.each([
    ['accent', 'accent-ink'],
    ['success', 'success-ink'],
    ['warning', 'warning-ink'],
    ['danger', 'danger-ink'],
  ])('text-%s = %s, tło bg-%s bez zmian', (name, token) => {
    expect(theme.textColor[name].DEFAULT).toBe(channel(token));
    expect(theme.backgroundColor[name].DEFAULT).toBe(channel(name));
    expect(theme.borderColor[name].DEFAULT).toBe(channel(name));
  });
  it('głębokie scalanie zachowuje pozostałe odcienie w klasach tekstu', () => {
    expect(theme.textColor.accent.solid).toBe(channel('accent-solid'));
    expect(theme.textColor.accent.ink).toBe(channel('accent-ink'));
    expect(theme.textColor.accent.soft).toBe('var(--accent-soft-c)');
    expect(theme.textColor.success.soft).toBe('var(--success-soft-c)');
    expect(theme.textColor.danger.ink).toBe(channel('danger-ink'));
  });
});

describe('ciemny motyw - paleta „fiolet” z decyzji właściciela (D-257)', () => {
  it('tło, rama, karta, tekst, akcenty i stany', () => {
    expect(dark.paper).toEqual([11, 8, 16]); // #0B0810
    expect(dark.frame).toEqual([14, 10, 20]); // #0E0A14
    expect(dark.surface).toEqual([22, 17, 30]); // #16111E
    expect(dark.ink).toEqual([255, 255, 255]);
    expect(dark.muted).toEqual([167, 161, 178]); // #A7A1B2
    expect(dark.accent).toEqual([139, 92, 246]); // #8B5CF6
    expect(dark['accent-ink']).toEqual([167, 139, 250]); // #A78BFA
    expect(dark.lilac).toEqual([205, 185, 247]); // #CDB9F7
    expect(dark['accent-deep']).toEqual([91, 47, 181]); // #5B2FB5
    expect(dark.success).toEqual([127, 224, 195]); // #7FE0C3
    expect(dark.warning).toEqual([242, 176, 74]); // #F2B04A
    expect(dark.danger).toEqual([240, 112, 95]); // #F0705F
  });

  it('biały na samym akcencie #8B5CF6 nie spełnia AA - dlatego tło pod białym tekstem to --accent-solid #7C3AED (D-290)', () => {
    expect(contrast(WHITE, dark.accent)).toBeLessThan(4.5);
    expect(dark['accent-solid']).toEqual([124, 58, 237]);
    expect(contrast(WHITE, dark['accent-solid'])).toBeGreaterThanOrEqual(5.69); // 5,70:1
    expect(dark['accent-hover']).toEqual([109, 40, 217]); // #6D28D9
  });

  it('linie = biały 9% na karcie (kolor nieprzezroczysty, dopuszczalna różnica zaokrąglenia 1)', () => {
    const expected = over(dark.surface, { rgb: WHITE, alpha: 0.09 });
    dark.border.forEach((value, i) => expect(Math.abs(value - expected[i])).toBeLessThanOrEqual(1));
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

describe('ciemny motyw - poświata i tła (D-257)', () => {
  // Najjaśniejsze punkty: środek plamy poświaty (pełna siła) na tle strony i na ramie; róg karty (sheen).
  const glowOnPage = over(dark.paper, rgba('glow-top'));
  const glowOnFrame = over(dark.frame, rgba('glow-top'));
  const cardCorner = over(dark.surface, rgba('card-sheen'));
  // `lilac` - tekst akcentu w ciemnym panelu (etykieta „Następny moduł”, D-260; nagłówki strony głównej, D-258).
  const texts = ['ink', 'ink-2', 'muted', 'accent-ink', 'success-ink', 'warning-ink', 'danger-ink', 'lilac'];

  it.each(['paper', 'surface', 'raised', 'hover'])('lilac na %s (ciemny motyw) >= 4.5:1', (bg) => {
    expect(contrast(dark.lilac, dark[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(texts)('%s w środku plamy poświaty (strona i rama) i w rogu karty >= 4.5:1', (text) => {
    for (const background of [glowOnPage, glowOnFrame, cardCorner]) {
      expect(contrast(dark[text], background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('pigułki „soft” w rogu karty >= 4.5:1', () => {
    const cornerSoft = softs(darkBlock, cardCorner);
    for (const [text, tone] of [
      ['accent-ink', 'accent'],
      ['success-ink', 'success'],
      ['warning-ink', 'warning'],
      ['danger-ink', 'danger'],
    ] as const) {
      expect({ tone, ok: contrast(dark[text], cornerSoft[tone]) >= 4.5 }).toEqual({ tone, ok: true });
    }
  });

  it('tła są tylko na ekranie (wydruk płaski) i tylko pod ciemnym motywem; jedna plama poświaty', () => {
    const screenStart = css.indexOf('\n@media screen {\n');
    expect(screenStart).toBeGreaterThan(-1);
    const screenBlock = css.slice(screenStart, css.indexOf('\n}\n', screenStart));
    for (const selector of ["[data-theme='dark'] .page-glow {", "[data-theme='dark'] .card-surface {"]) {
      expect(screenBlock).toContain(selector);
      expect(css.indexOf(selector)).toBe(css.indexOf(selector, screenStart));
    }
    // Żadnej innej reguły dla .card-surface ani .page-glow (np. bez zakresu motywu, poza @media screen). Styl „saas” od D-314 zostawia
    // kartom obwódkę 1 px (wcześniej D-298 ją zdejmował osobną regułą).
    expect(css.match(/^.*\.(card-surface|page-glow)\b.*\{$/gm)?.map((line) => line.trim())).toEqual([
      "[data-theme='dark'] .page-glow {",
      "[data-theme='dark'] .card-surface {",
    ]);
    // „Nic więcej nie świeci”: jedyny radialny gradient tła panelu to plama poświaty (pozostałe w arkuszu to drobne faktury odtwarzacza).
    expect(screenBlock.match(/radial-gradient\(/g)).toHaveLength(1);
    expect(css.match(/var\(--glow-top\)/g)).toHaveLength(1);
  });

  it('poświata przycisku i karty wyróżnionej tylko w ciemnym panelu: :root i wydruk mają `none`', () => {
    expect(rootBlock).toContain('--shadow-glow: none;');
    expect(rootBlock).toContain('--shadow-glow-card: none;');
    expect(printBlock).toContain('--shadow-glow: none;');
    expect(printBlock).toContain('--shadow-glow-card: none;');
    expect(darkBlock).toContain('--shadow-glow: 0 0 22px -4px rgba(139, 92, 246, 0.9);');
  });
});

describe('jasna wyspa w ciemnym motywie (D-270)', () => {
  it('[data-theme=light] ma te same tokeny co :root, własny kolor tekstu i jasny color-scheme, bez tła', () => {
    // Osobna reguła po bloku ciemnym (pierwsze wystąpienie selektora to druga linia wspólnego bloku z :root).
    const island = block("[data-theme='light']", '', css.indexOf("\n[data-theme='dark'] {\n"));
    expect(island).toContain('color-scheme: light;');
    expect(island).toContain('color: var(--ink);');
    expect(island).not.toMatch(/background/);
    // Kanały kolorów tylko we wspólnym bloku z :root - wyspa ich nie kopiuje (jedna lista wartości).
    expect(island).not.toMatch(/--c-/);
  });

  it('każda zmienna z ciemnego bloku ma jasną wartość we wspólnym bloku albo w regule wyspy - nic nie dziedziczy się z ciemnego przodka', () => {
    const island = block("[data-theme='light']", '', css.indexOf("\n[data-theme='dark'] {\n"));
    const names = (source: string) => new Set([...source.matchAll(/^\s*(--[a-z0-9-]+):/gm)].map((match) => match[1]));
    const covered = new Set([...names(rootBlock), ...names(island)]);
    expect([...names(darkBlock)].filter((name) => !covered.has(name))).toEqual([]);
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
    // Kształty wracają do jasnych (D-257: w panelu karta 22 px i pigułki).
    for (const declaration of ['--r-card: 16px;', '--r-btn: 10px;', '--r-pill: 10px;', '--btn-h: 40px;']) {
      expect(rootBlock).toContain(declaration);
      expect(printBlock).toContain(declaration);
    }
  });
});

// Styl „dashboard-saas” (D-298): dwa motywy panelu po zalogowaniu, wyłącznie na ekranie (@media screen), w zakresie [data-ui='saas'].
const saasStart = css.indexOf("\n  [data-ui='saas'][data-theme='light'] {\n");
const saasLightBlock = block("[data-ui='saas'][data-theme='light']", '  ', saasStart - 1);
const saasDarkBlock = block("[data-ui='saas'][data-theme='dark']", '  ', saasStart - 1);
const saasLight = channels(saasLightBlock);
const saasDark = channels(saasDarkBlock);
const saasLightSoft = softs(saasLightBlock, saasLight.surface);
const saasDarkSoft = softs(saasDarkBlock, saasDark.surface);

/** Odcień (0-360) i nasycenie (0-1) w HSL. */
function hueSat([r, g, b]: Rgb): { hue: number; sat: number } {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const light = (max + min) / 2;
  const sat = delta === 0 ? 0 : delta / (1 - Math.abs(2 * light - 1));
  let hue = 0;
  if (delta !== 0) {
    if (max === rn) hue = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) hue = 60 * ((bn - rn) / delta + 2);
    else hue = 60 * ((rn - gn) / delta + 4);
  }
  return { hue: (hue + 360) % 360, sat };
}

describe('styl „dashboard-saas” (D-298)', () => {
  it('bloki leżą wyłącznie w @media screen (wydruk wraca do jasnych tokenów) i mają komplet kanałów z :root', () => {
    const screenStart = css.lastIndexOf('\n@media screen {\n', saasStart);
    expect(screenStart).toBeGreaterThan(-1);
    expect(css.slice(screenStart, saasStart)).not.toMatch(/\n\}\n/);
    for (const [name, source] of [
      ['jasny', saasLight],
      ['ciemny', saasDark],
    ] as const) {
      expect({ name, missing: Object.keys(light).filter((token) => !(token in source)) }).toEqual({ name, missing: [] });
    }
  });

  it.each([
    ['jasny', saasLight],
    ['ciemny', saasDark],
  ])('motyw %s: marka fioletowa, kolory stanu (D-299) - zieleń, bursztyn, czerwień; nic poza tym', (_name, tokens) => {
    // Kolory stanu tylko w swoich kanałach: ocena dobra / ostrzeżenie / źle i serie wykresów. Reszta: szarość/czerń/biel albo fiolet.
    const stateHue: Record<string, (hue: number) => boolean> = {
      success: (hue) => hue >= 100 && hue <= 160,
      'success-ink': (hue) => hue >= 100 && hue <= 160,
      warning: (hue) => hue >= 10 && hue <= 50,
      'warning-ink': (hue) => hue >= 10 && hue <= 50,
      // D-349: żółty „Średni” (także środek gradientów ryzyka) i niebieski „Info” w rekomendacjach.
      caution: (hue) => hue >= 25 && hue <= 55,
      'caution-ink': (hue) => hue >= 25 && hue <= 55,
      'notice-ink': (hue) => hue >= 205 && hue <= 230,
      danger: (hue) => hue >= 350 || hue <= 10,
      'danger-ink': (hue) => hue >= 350 || hue <= 10,
      'danger-fill': (hue) => hue >= 350 || hue <= 10,
      'danger-fill-hover': (hue) => hue >= 350 || hue <= 10,
      'series-bad': (hue) => hue >= 350 || hue <= 10,
    };
    for (const [token, rgb] of Object.entries(tokens)) {
      const { hue, sat } = hueSat(rgb);
      const ok = token in stateHue ? sat >= 0.25 && stateHue[token](hue) : sat < 0.25 || (hue >= 245 && hue <= 290);
      expect({ token, ok }).toEqual({ token, ok: true });
    }
  });

  // Tekst w skali zinc (D-316): główny zinc-900, etykiety zinc-700, pomocniczy zinc-600.
  it('jasny motyw: tło #F7F7F8 (D-343: neutralne, bez lawendy), karta biała, tekst #18181B, etykiety #3F3F46, szary #52525B, akcent #7C3AED', () => {
    expect(saasLight.paper).toEqual([247, 247, 248]);
    expect(saasLight.border).toEqual([228, 228, 231]);
    expect(saasLight.surface).toEqual([255, 255, 255]);
    expect(saasLight.ink).toEqual([24, 24, 27]);
    expect(saasLight['ink-2']).toEqual([63, 63, 70]);
    expect(saasLight.muted).toEqual([82, 82, 91]);
    expect(saasLight['accent-solid']).toEqual([124, 58, 237]);
    expect(saasDark.paper).toEqual([11, 8, 16]);
    expect(saasDark.surface).toEqual([22, 17, 30]);
  });

  it.each([
    ['jasny', saasLight],
    ['ciemny', saasDark],
  ])('motyw %s: przycisk „niebezpieczny” czerwony (D-299), biały tekst na nim i pod kursorem >= 4.5:1', (_name, tokens) => {
    expect(contrast(WHITE, tokens['danger-fill'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(WHITE, tokens['danger-fill-hover'])).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['jasny', saasLight],
    ['ciemny', saasDark],
  ])('motyw %s: promień karty 8 px, bez cienia i poświaty (D-343: płaski panel)', (_name) => {
    const source = _name === 'jasny' ? saasLightBlock : saasDarkBlock;
    expect(source).toContain('--r-card: 8px;');
    expect(source).toContain('--shadow-card: none;');
    expect(source).toContain('--shadow-glow: none;');
    expect(source).toContain('--glow-top: transparent;');
  });
});

describe.each([
  ['saas jasny', saasLight, saasLightSoft],
  ['saas ciemny', saasDark, saasDarkSoft],
])('motyw %s - kontrast AA', (_name, t, soft) => {
  const texts = ['ink', 'ink-2', 'muted', 'muted-2', 'accent-ink', 'lilac', 'success-ink', 'warning-ink', 'danger-ink', 'caution-ink', 'notice-ink'];
  const backgrounds = ['paper', 'frame', 'surface', 'raised', 'hover', 'nav-panel', 'field'];

  it.each(texts.flatMap((text) => backgrounds.map((bg) => [text, bg] as const)))('%s na %s >= 4.5:1', (text, bg) => {
    expect(contrast(t[text], t[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['accent-ink', 'accent'],
    ['success-ink', 'success'],
    ['warning-ink', 'warning'],
    ['danger-ink', 'danger'],
    ['muted', 'accent'],
    ['ink', 'accent'],
  ] as const)('%s na tle %s-soft (pigułki, aktywna pozycja menu) >= 4.5:1', (text, tone) => {
    expect(contrast(t[text], soft[tone])).toBeGreaterThanOrEqual(4.5);
  });

  it('biały tekst na --accent-solid i pod kursorem >= 4.5:1; odwrócona pigułka (tło ink, tekst surface) >= 4.5:1', () => {
    for (const fill of ['accent-solid', 'accent-hover']) {
      expect({ fill, ok: contrast(WHITE, t[fill]) >= 4.5 }).toEqual({ fill, ok: true });
    }
    expect(contrast(t.ink, t.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['border-strong', 'accent', 'series-bad', 'series-good', 'success', 'warning', 'danger', 'info'])('element UI %s >= 3:1 na każdym tle', (element) => {
    for (const bg of backgrounds) {
      expect({ element, bg, ok: contrast(t[element], t[bg]) >= 3 }).toEqual({ element, bg, ok: true });
    }
  });

  it('serie wykresu (kliknięcia czerwień, zgłoszenia czerń/biel) rozróżnialne między sobą >= 3:1', () => {
    expect(contrast(t['series-bad'], t['series-good'])).toBeGreaterThanOrEqual(3);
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
