#!/usr/bin/env node
// Generator ikon aplikacji z UIcons by Flaticon (D-327).
//
// Pakiet @flaticon/flaticon-uicons zawiera wyłącznie fonty ikon (ok. 350 KB na styl) i arkusze CSS z tysiącami klas. Zamiast ładować je na
// każdej stronie wycinamy z fontu tylko ikony z mapy (`src/components/icons/uicons-map.json`) i zapisujemy je jako małe komponenty SVG
// (`src/components/icons/uicons.generated.tsx`). Licencja Flaticon pozwala modyfikować ikony; darmowe użycie wymaga przypisu
// „Uicons by Flaticon” (stopka landingu i panelu).
//
// Użycie (z katalogu apps/web):  node scripts/build-uicons.mjs           - zapisuje plik
//                                node scripts/build-uicons.mjs --check   - kończy się błędem, gdy plik nie zgadza się z mapą
// Test `src/components/icons/uicons.test.tsx` (vitest, CI) robi to samo co --check.
// `/*#__PURE__*/` przy każdej ikonie: bundler usuwa nieużywane ikony (strona ładuje tylko swoje).

import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAP_PATH = path.join(WEB_DIR, 'src/components/icons/uicons-map.json');
export const OUTPUT_PATH = path.join(WEB_DIR, 'src/components/icons/uicons.generated.tsx');

const STYLES = {
  br: { css: 'bold/rounded.css', prefix: 'fi-br-' },
  sr: { css: 'solid/rounded.css', prefix: 'fi-sr-' },
};

// Glify UIcons leżą w kwadracie 0..300 (oś Y w górę). Odwracamy oś i zostawiamy margines 30 jednostek z każdej strony (viewBox 360), żeby
// ikona zajmowała ~83% pola - tyle co ikony 24 px z marginesem 2 px, których używaliśmy wcześniej (rozmiary w kodzie zostają bez zmian).
const EM = 300;

/** Nazwa komponentu -> slug klasy CSS (`Volume2` -> `volume-2`, `FileCheck2` -> `file-check-2`). */
export function slugOf(name) {
  return name
    .replace(/([a-z])([A-Z0-9])/g, '$1-$2')
    .replace(/([0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
}

function round(value) {
  return Number(value.toFixed(1)).toString();
}

/** Ścieżka SVG glifu w układzie ekranu (Y w dół), współrzędne zaokrąglone do 0,1 jednostki. */
function glyphPath(glyph) {
  const flipped = glyph.path.scale(1, -1).translate(0, EM);
  return flipped
    .toSVG()
    .replace(/-?\d+(\.\d+)?(e-?\d+)?/g, (n) => round(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function loadStyle(require, key) {
  const style = STYLES[key];
  const cssDir = path.join(path.dirname(require.resolve('@flaticon/flaticon-uicons/package.json')), 'css');
  const css = readFileSync(path.join(cssDir, style.css), 'utf8');
  const woff2 = css.match(/url\(\.\.\/([^)]+\.woff2)\)/);
  if (!woff2) throw new Error(`Brak fontu woff2 w ${style.css}`);
  const fontkit = require('fontkit');
  const font = fontkit.openSync(path.join(cssDir, woff2[1]));
  if (font.unitsPerEm !== EM) throw new Error(`Nieoczekiwany unitsPerEm ${font.unitsPerEm} w ${woff2[1]} (oczekiwano ${EM})`);
  const codepoints = new Map();
  for (const match of css.matchAll(new RegExp(`\\.${style.prefix}([a-z0-9-]+):before\\{content:"\\\\([0-9a-f]+)"\\}`, 'g'))) {
    codepoints.set(match[1], parseInt(match[2], 16));
  }
  return { font, codepoints };
}

/** Pełna treść pliku uicons.generated.tsx dla bieżącej mapy (deterministyczna - kolejność alfabetyczna). */
export function render() {
  const require = createRequire(path.join(WEB_DIR, 'package.json'));
  const map = JSON.parse(readFileSync(MAP_PATH, 'utf8'));
  const styles = {};
  const lines = [];
  for (const name of Object.keys(map).filter((key) => !key.startsWith('$')).sort()) {
    const [styleKey, icon] = map[name];
    if (!STYLES[styleKey]) throw new Error(`${name}: nieznany styl „${styleKey}” (dozwolone: ${Object.keys(STYLES).join(', ')})`);
    styles[styleKey] ??= loadStyle(require, styleKey);
    const codepoint = styles[styleKey].codepoints.get(icon);
    if (codepoint === undefined) throw new Error(`${name}: brak ikony „${icon}” w stylu ${styleKey}`);
    const d = glyphPath(styles[styleKey].font.glyphForCodePoint(codepoint));
    lines.push(`/** UIcons ${STYLES[styleKey].prefix}${icon} */`, `export const ${name} = /*#__PURE__*/ createIcon('${slugOf(name)}', '${d}');`);
  }
  return [
    '// WYGENEROWANE przez apps/web/scripts/build-uicons.mjs z src/components/icons/uicons-map.json - nie edytuj ręcznie.',
    '// Ikony: UIcons by Flaticon (https://www.flaticon.com/uicons), licencja Flaticon - wymagany przypis (D-327).',
    "import { createIcon } from './create-icon';",
    '',
    ...lines,
    '',
  ].join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const content = render();
  if (process.argv.includes('--check')) {
    const current = readFileSync(OUTPUT_PATH, 'utf8');
    if (current.replace(/\r\n/g, '\n') !== content) {
      console.error('uicons.generated.tsx nie zgadza się z uicons-map.json - uruchom: node scripts/build-uicons.mjs');
      process.exit(1);
    }
    console.log('OK: ikony zgodne z mapą.');
  } else {
    writeFileSync(OUTPUT_PATH, content);
    console.log(`Zapisano ${path.relative(WEB_DIR, OUTPUT_PATH)}.`);
  }
}
