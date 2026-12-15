import localFont from 'next/font/local';

/**
 * Fonty z plików w repo (`./fonts/*.woff2`, licencja SIL OFL 1.1 - nota w `public/licenses/third-party-notices.txt`). Wcześniej
 * `next/font/google` pobierał je z Google przy każdym buildzie i chwilowa awaria pobierania wywracała budowę obrazu. Pliki to dokładnie te,
 * które serwował Google (podzbiory latin i latin-ext); przeglądarka dalej bierze je wyłącznie z naszego originu (CSP font-src 'self').
 *
 * Każdy podzbiór to osobna rodzina z własnym `unicode-range` (next/font/local nie zna zakresu per plik), dlatego tokeny w globals.css i
 * `typewriter` w tailwind.config.ts wymieniają obie zmienne: polskie litery spoza latin-1 (ą, ł, ż...) są TYLKO w `-ext`. Font zastępczy
 * o dopasowanych wymiarach stoi po obu podzbiorach (`@font-face` w globals.css) - stąd `adjustFontFallback: false`; wstawiony przez Next
 * za pierwszym podzbiorem przejąłby polskie litery. Zakresy powtórzone wprost, bo kompilator Next przyjmuje tu tylko literały.
 */
const jakartaLatin = localFont({
  src: './fonts/plus-jakarta-sans-latin.woff2',
  weight: '500 800',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  variable: '--font-jakarta',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

const jakartaLatinExt = localFont({
  src: './fonts/plus-jakarta-sans-latin-ext.woff2',
  weight: '500 800',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  variable: '--font-jakarta-ext',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});

// Font UI panelu po zalogowaniu (`data-ui="saas"`, D-316): czytelniejszy w małych rozmiarach niż Jakarta. Zmienna, nie klasa - przełącza go
// token `--font-ui` w globals.css; landing, odtwarzacz i ekrany logowania zostają przy foncie marki. Font zmienny: jeden plik na podzbiór.
const interLatin = localFont({
  src: './fonts/inter-latin.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  variable: '--font-inter',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

const interLatinExt = localFont({
  src: './fonts/inter-latin-ext.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  variable: '--font-inter-ext',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});

// Font "maszynowy" WYŁĄCZNIE do numeru sprawy (odprawa) i treści dokumentów w teczce (docs/brand/BRAND.md, D-081).
// preload: false - używany na jednym ekranie odtwarzacza, nie ma powodu dociągać go na każdej stronie.
const typewriterLatin = localFont({
  src: [
    { path: './fonts/courier-prime-400-latin.woff2', weight: '400', style: 'normal' },
    { path: './fonts/courier-prime-700-latin.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  variable: '--font-typewriter',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

const typewriterLatinExt = localFont({
  src: [
    { path: './fonts/courier-prime-400-latin-ext.woff2', weight: '400', style: 'normal' },
    { path: './fonts/courier-prime-700-latin-ext.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  variable: '--font-typewriter-ext',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});

/** Klasy na `<html>`: same zmienne CSS, krój wybierają tokeny. */
export const FONT_VARIABLES = [jakartaLatin, jakartaLatinExt, interLatin, interLatinExt, typewriterLatin, typewriterLatinExt]
  .map((font) => font.variable)
  .join(' ');
