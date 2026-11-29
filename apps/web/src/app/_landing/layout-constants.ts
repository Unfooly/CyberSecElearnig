// Wspólna szerokość/gutter kontenera sekcji landingu - jedno miejsce, żeby LandingNav.tsx i sections.tsx nie
// rozjechały się przy kolejnej zmianie.
export const WRAP = 'mx-auto w-full max-w-[1200px] px-5 sm:px-10';
// Większe przyciski niż w aplikacji (mockup landingu: 56 px / 48 px).
export const BTN_LG = 'h-14 rounded-[14px] px-7 text-base';

// Ciemny styl strony głównej (D-226, wzór układu wskazany przez właściciela 2026-11-29, kolory Unfooly): granat tła grafik brandkitu,
// karty o ton jaśniejsze, fiolet marki jako jedyny akcent. Kontrast tekstu: muted #A8AFC2 na #111520 ~8:1, akcent #B8AEFF ~9:1.
export const DARK = {
  page: 'bg-[#111520]',
  surface: 'bg-[#171C2A]',
  raised: 'bg-[#1E2434]',
  border: 'border-[#283048]',
  muted: 'text-[#A8AFC2]',
  accentText: 'text-[#B8AEFF]',
} as const;
// Drugi przycisk na ciemnym tle (wariant secondary aplikacji jest jasny).
export const BTN_ON_DARK = 'border-white/20 bg-white/5 text-white hover:border-white/50 hover:bg-white/10';
