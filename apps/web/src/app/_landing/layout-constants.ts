// Wspólna szerokość/gutter kontenera sekcji landingu - jedno miejsce, żeby LandingNav.tsx i sections.tsx nie
// rozjechały się przy kolejnej zmianie.
export const WRAP = 'mx-auto w-full max-w-[1200px] px-5 sm:px-10';
// Większe przyciski niż w aplikacji (makieta 00 „fiolet”, D-257: 48 px, zaokrąglone 12 px - nie pigułki jak w panelu).
export const BTN_LG = 'h-12 !rounded-[12px] px-6 text-base';

// Strona główna w palecie „fiolet” (D-257): korzeń strony ma data-theme="dark", więc tokeny aplikacji dają kolory palety
// (tło #0B0810, karta #16111E, linie = biel 9%, tekst pomocniczy #A7A1B2, liliowy #CDB9F7). Kontrast sprawdza theme-contrast.test.ts.
export const DARK = {
  page: 'bg-paper',
  surface: 'bg-surface',
  raised: 'bg-raised',
  border: 'border-border',
  muted: 'text-muted',
  accentText: 'text-lilac',
} as const;
// Drugi przycisk na ciemnym tle - wariant secondary w ciemnym motywie już jest ciemny; zostaje tylko jaśniejszy obrys pod kursorem.
export const BTN_ON_DARK = 'hover:border-white/40';
