import type { RiskHistoryPoint } from '@/lib/dashboard-types';

// Trend wskaźnika ryzyka (D-238): dzienne zapisy (D-229, do 365 dni; dzisiejszy punkt = bieżący wynik) zwinięte do 12 miesięcy
// kalendarzowych. Punkt miesiąca = OSTATNI wynik w miesiącu (stan na koniec miesiąca), nie średnia dni - dzięki temu bieżący miesiąc
// to dokładnie wynik z nagłówka karty (wcześniej średnia mieszała dni sprzed zmiany danych z dzisiejszym wynikiem: 43/100 obok „gru 70”,
// D-305). Miesiąc bez zapisów - null (przerwa w linii, nie zero). Czyste funkcje - testy w dashboard-cards.test.tsx.

export interface MonthlyRiskPoint {
  month: string;
  score: number | null;
}

export function monthlyRisk(history: RiskHistoryPoint[], today: string, months = 12): MonthlyRiskPoint[] {
  const [year, month] = today.split('-').map(Number);
  const keys: string[] = [];
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(year, month - 1 - offset, 1));
    keys.push(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  const last = new Map<string, { day: string; score: number }>();
  for (const point of history) {
    if (point.score === null) continue;
    const key = point.day.slice(0, 7);
    const current = last.get(key);
    if (!current || point.day >= current.day) last.set(key, { day: point.day, score: point.score });
  }
  return keys.map((key) => ({ month: key, score: last.get(key)?.score ?? null }));
}
