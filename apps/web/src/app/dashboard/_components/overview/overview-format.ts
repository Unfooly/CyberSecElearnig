// Formatowanie liczb Przeglądu dashboardu (przebudowa 2026-12-07). Czyste funkcje - testy w overview.test.tsx.

/** Procent z przecinkiem dziesiętnym: 25.3 -> „25,3%”. */
export const pct = (value: number) => `${String(value).replace('.', ',')}%`;

/** Od tylu % ukończenia pasek działu/modułu jest w kolorze akcentu (poniżej - ostrzeżenie). */
export const COMPLETION_OK = 60;

/** Liczba bez znaku procentu (do dużej liczby z małym „%” obok). */
export const num = (value: number) => String(value).replace('.', ',');

/**
 * Czas w minutach do kafelka: do 90 min - „45” + „min”; powyżej - godziny i minuty („3 godz. 23” + „min”, pełna godzina: „3 godz.”).
 * `spoken` - pełny zapis dla czytnika ekranu.
 */
export function formatDuration(minutes: number): { value: string; unit: string | null; spoken: string } {
  const total = Math.round(minutes);
  if (total <= 90) return { value: String(total), unit: 'min', spoken: `${total} min` };
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (rest === 0) return { value: `${hours} godz.`, unit: null, spoken: `${hours} godz.` };
  return { value: `${hours} godz. ${rest}`, unit: 'min', spoken: `${hours} godz. ${rest} min` };
}
