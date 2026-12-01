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
  min: (n) => `${num(n)} min`,
};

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

export interface SparkPoint {
  x: number;
  y: number;
}

/** Odcinek mini wykresu: 2+ punkty - linia, 1 punkt (wartość otoczona null-ami) - kropka. */
export type SparkSegment = SparkPoint[];

/** Atrybut `points` SVG polyline dla odcinka. */
export const sparkPoints = (segment: SparkSegment) => segment.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

/**
 * Odcinki mini wykresu w prostokącie width×height; null-e przerywają linię (osobne odcinki). Pojedyncza wartość między null-ami
 * zostaje jako odcinek jednopunktowy (rysowany kropką), żeby nie znikała z wykresu.
 */
export function sparklineSegments(values: (number | null)[], width: number, height: number, pad = 2): SparkSegment[] {
  const known = values.filter((value): value is number => value !== null);
  if (known.length === 0) return [];
  const min = Math.min(...known);
  const max = Math.max(...known);
  const span = max - min || 1;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const segments: SparkSegment[] = [];
  let current: SparkSegment = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length > 0) segments.push(current);
      current = [];
      return;
    }
    const x = pad + index * step;
    // Płaska seria rysuje się w połowie wysokości, nie na dnie.
    const y = max === min ? height / 2 : pad + (1 - (value - min) / span) * (height - pad * 2);
    current.push({ x, y });
  });
  if (current.length > 0) segments.push(current);
  return segments;
}
