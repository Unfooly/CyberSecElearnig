// Wykresy w czasie dashboardu (D-281): oś od pierwszego miesiąca z danymi, nie sztywne 12 miesięcy - pusty początek sugerował, że
// w tamtych miesiącach coś było „zerem”. Przy mniej niż MIN_CHART_POINTS punktach z danymi zamiast wykresu: liczba i jedno zdanie.

export const MIN_CHART_POINTS = 2;

/** Punkty od pierwszego, który ma jakąkolwiek wartość (`hasValue`); bez danych - pusta lista. Dziury w środku zostają (przerwa w linii). */
export function fromFirstData<T>(points: readonly T[], hasValue: (point: T) => boolean): T[] {
  const first = points.findIndex(hasValue);
  return first === -1 ? [] : points.slice(first);
}

/** Ile punktów ma wartość. */
export function countWithData<T>(points: readonly T[], hasValue: (point: T) => boolean): number {
  return points.filter(hasValue).length;
}

/** Ostatni punkt z wartością albo null. */
export function lastWithData<T>(points: readonly T[], hasValue: (point: T) => boolean): T | null {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    if (hasValue(points[index])) return points[index];
  }
  return null;
}
