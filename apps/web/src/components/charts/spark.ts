// Pomocnicze obliczenia mini wykresu (SparkAreaChart, D-259) - osobno, żeby dało się je testować bez rysowania (jsdom nie liczy layoutu).

/** Zakres osi Y: dane z marginesem, żeby linia nie dotykała krawędzi; płaska seria rysuje się w połowie wysokości. null = brak danych. */
export function sparkDomain(values: (number | null)[]): [number, number] | null {
  const present = values.filter((value): value is number => value !== null);
  if (present.length === 0) return null;
  const min = Math.min(...present);
  const max = Math.max(...present);
  const pad = max === min ? Math.max(1, Math.abs(max) * 0.1) : (max - min) * 0.12;
  return [min - pad, max + pad];
}

/** Czy wartość stoi sama między przerwami (null) - taki punkt rysujemy kropką, bo wykres obszarowy bez sąsiadów go nie pokaże. */
export function isIsolated(values: (number | null)[], index: number): boolean {
  return (
    values[index] !== null &&
    values[index] !== undefined &&
    (index === 0 || values[index - 1] === null) &&
    (index === values.length - 1 || values[index + 1] === null)
  );
}
