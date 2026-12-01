import type { RiskHistoryPoint } from '@/lib/dashboard-types';

// Trend wskaźnika ryzyka (D-238): dzienne zapisy (D-229, do 365 dni) zwinięte do 12 miesięcy kalendarzowych - średnia dni z wynikiem;
// miesiąc bez zapisów - null (przerwa w linii, nie zero). Czyste funkcje - testy w dashboard-cards.test.tsx.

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
  const sums = new Map<string, { sum: number; count: number }>();
  for (const point of history) {
    if (point.score === null) continue;
    const key = point.day.slice(0, 7);
    const bucket = sums.get(key) ?? { sum: 0, count: 0 };
    bucket.sum += point.score;
    bucket.count += 1;
    sums.set(key, bucket);
  }
  return keys.map((key) => {
    const bucket = sums.get(key);
    return { month: key, score: bucket ? Math.round(bucket.sum / bucket.count) : null };
  });
}

/** Ile pierwszych dni okresu może mieć zapis, żeby uznać go za „początek okresu”. */
export const PERIOD_START_TOLERANCE_DAYS = 7;

/**
 * Wynik na początku okresu: najwcześniejszy dzień z wynikiem w pierwszych PERIOD_START_TOLERANCE_DAYS dniach okresu
 * (start ≤ dzień < start + 7 dni, start = dziś − `days`). Gdy historia jest krótsza niż okres (pierwszy zapis później) - null,
 * żeby zmiana „od początku okresu” nie była liczona od dowolnego późniejszego dnia.
 */
export function scoreAtPeriodStart(history: RiskHistoryPoint[], today: string, days: number): number | null {
  const start = new Date(`${today}T00:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - days);
  const startKey = start.toISOString().slice(0, 10);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + PERIOD_START_TOLERANCE_DAYS);
  const endKey = end.toISOString().slice(0, 10);
  const candidates = history
    .filter((point) => point.score !== null && point.day >= startKey && point.day < endKey && point.day < today)
    .sort((a, b) => a.day.localeCompare(b.day));
  return candidates.length > 0 ? candidates[0].score : null;
}

/** Granica poziomu „niskie ryzyko” (risk-score.ts: wynik < 34) - linia celu na trendzie. */
export const RISK_TARGET = 33;
