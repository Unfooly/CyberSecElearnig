/** Dane wiersza użytkownika i licznika w menu bocznym (D-298) - wyłącznie własne konto. */
export interface NavSummary {
  firstName: string | null;
  lastInitial: string | null;
  level: number | null;
  /** Liczba nowych zgłoszeń - tylko administrator; inne role: null. */
  newReports: number | null;
  /** Ranking włączony w organizacji (pozycja „Ranking” w menu pracownika); null - nieznane (bez pozycji). */
  rankingEnabled: boolean | null;
}

export const EMPTY_NAV_SUMMARY: NavSummary = { firstName: null, lastInitial: null, level: null, newReports: null, rankingEnabled: null };

/** Biała lista pól odpowiedzi API (BFF i klient) - tekst albo null, liczby całkowite >= 0 albo null. */
export function sanitizeNavSummary(data: unknown): NavSummary {
  const source = (data ?? {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' && value.trim().length > 0 ? value.trim() : null);
  const count = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null);
  return {
    firstName: text(source.firstName),
    lastInitial: text(source.lastInitial),
    level: count(source.level),
    newReports: count(source.newReports),
    rankingEnabled: typeof source.rankingEnabled === 'boolean' ? source.rankingEnabled : null,
  };
}
