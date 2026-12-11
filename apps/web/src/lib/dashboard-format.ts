// Formatowanie liczb dashboardu (D-238): procenty, etykiety okresów. Czyste funkcje - testowane w dashboard-format.test.ts.
import type { SummaryPeriodDays } from './dashboard-summary-types';

const PERCENT = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1, useGrouping: false });

/** Procent po polsku przez Intl („24,1%”, nie „24.1%”; D-305) - jedno miejsce dla wszystkich kart dashboardu. */
export function formatPercent(value: number): string {
  return `${PERCENT.format(value)}%`;
}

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

// Zmiana względem poprzedniego okresu (`delta`) usunięta (D-305): kafelki wg makiety dashboard-pelny (D-299) jej nie pokazują, a API
// zwraca `previous: null`, gdy w poprzednim okresie nie było danych - przy powrocie porównania pokazuj wtedy „brak porównania”.
