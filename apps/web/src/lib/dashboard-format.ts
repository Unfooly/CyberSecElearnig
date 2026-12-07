// Formatowanie liczb dashboardu (D-238): zmiana względem poprzedniego okresu, etykiety okresów. Czyste funkcje - testowane w dashboard-format.test.ts.
import type { SummaryPeriodDays } from './dashboard-summary-types';

export const PERIODS: { days: SummaryPeriodDays; label: string; long: string }[] = [
  { days: 30, label: '30 dni', long: 'ostatnie 30 dni' },
  { days: 90, label: '90 dni', long: 'ostatnie 90 dni' },
  { days: 365, label: '12 mies.', long: 'ostatnie 12 miesięcy' },
];

export const DEFAULT_PERIOD: SummaryPeriodDays = 90;

/** `?days=` z adresu: tylko dozwolone wartości, inne - `fallback` (dashboard: 90 dni; pakiet dowodów, D-240: 365 dni). */
export function parsePeriod(raw: string | string[] | undefined, fallback: SummaryPeriodDays = DEFAULT_PERIOD): SummaryPeriodDays {
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  return value === 30 || value === 90 || value === 365 ? value : fallback;
}

export function periodLabel(days: SummaryPeriodDays): string {
  return PERIODS.find((period) => period.days === days)?.long ?? `ostatnie ${days} dni`;
}

/**
 * Notka o opóźnieniu widoczności kliknięć i zgłoszeń (D-239, RESULTS_CACHE_TTL_SECONDS z API): „Dane z opóźnieniem do 1 h”; 0 = brak notki.
 */
export function visibilityDelayNote(minutes: number): string | null {
  if (minutes <= 0) return null;
  return minutes % 60 === 0 ? `Dane z opóźnieniem do ${minutes / 60} h` : `Dane z opóźnieniem do ${minutes} min`;
}

export type DeltaUnit = 'pp' | 'count' | 'min';

export interface Delta {
  /** Tekst bez znaku kierunku, np. „9 pp”, „4 os.”, „3”. */
  text: string;
  direction: 'up' | 'down' | 'flat';
  /** Czy zmiana to poprawa (true), pogorszenie (false); null - bez zmiany. */
  improved: boolean | null;
  /** Pełne zdanie dla czytnika ekranu. */
  spoken: string;
}

// Polski zapis dziesiętny (przecinek).
const num = (n: number) => String(n).replace('.', ',');
const UNIT_TEXT: Record<DeltaUnit, (n: number) => string> = {
  pp: (n) => `${num(n)} pp`,
  count: (n) => num(n),
  min: minutesText,
};

/** Zmiana w minutach: do 90 min „45 min”, powyżej „3 godz. 23 min” - ten sam format co wartość kafelka (B-215). */
function minutesText(n: number): string {
  const total = Math.round(n);
  if (total <= 90) return `${num(n)} min`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? `${hours} godz.` : `${hours} godz. ${rest} min`;
}

/**
 * Zmiana względem poprzedniego okresu. `betterWhen` - kierunek, który jest poprawą (zaległości: mniej = lepiej).
 * `spokenSuffix` - punkt odniesienia w zdaniu dla czytnika ekranu (karta ryzyka: „od początku okresu”).
 * Brak którejkolwiek wartości - null (nie pokazujemy zmiany).
 */
export function delta(
  current: number | null,
  previous: number | null,
  unit: DeltaUnit,
  betterWhen: 'up' | 'down',
  spokenSuffix = 'względem poprzedniego okresu',
): Delta | null {
  if (current === null || previous === null) return null;
  const diff = Math.round((current - previous) * 10) / 10;
  if (diff === 0) return { text: UNIT_TEXT[unit](0), direction: 'flat', improved: null, spoken: `bez zmian ${spokenSuffix}` };
  const direction = diff > 0 ? 'up' : 'down';
  const amount = UNIT_TEXT[unit](Math.abs(diff));
  return {
    text: amount,
    direction,
    improved: direction === betterWhen,
    spoken: `${direction === 'up' ? 'wzrost' : 'spadek'} o ${amount} ${spokenSuffix}`,
  };
}
