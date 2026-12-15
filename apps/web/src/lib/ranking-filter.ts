import type { LeaderboardPeriod } from './gamification-types';

// Filtry rankingu w adresie strony (D-346): /courses/ranking?okres=miesiac&dzial=<id>. Wspólne dla strony (serwer) i paska filtrów
// (klient), dlatego poza plikami 'use client'.
export const RANKING_PATH = '/courses/ranking';

export const RANKING_PERIODS: readonly { key: LeaderboardPeriod; slug: string | null; label: string }[] = [
  { key: 'all', slug: null, label: 'Cały czas' },
  { key: 'month', slug: 'miesiac', label: 'Ten miesiąc' },
  { key: 'week', slug: 'tydzien', label: 'Ten tydzień' },
];

export interface RankingFilter {
  period: LeaderboardPeriod;
  departmentId: string | null;
}

type Param = string | string[] | undefined;

/** Filtr z adresu; nieznany okres albo powtórzony parametr - jak bez filtra. Dział sprawdza API (nieznany = ranking niedostępny). */
export function parseRankingFilter(params: { okres?: Param; dzial?: Param }): RankingFilter {
  const period = RANKING_PERIODS.find((entry) => entry.slug !== null && entry.slug === params.okres)?.key ?? 'all';
  const departmentId = typeof params.dzial === 'string' && params.dzial.length > 0 && params.dzial.length <= 64 ? params.dzial : null;
  return { period, departmentId };
}

export function rankingHref({ period, departmentId }: RankingFilter): string {
  const query = new URLSearchParams();
  const slug = RANKING_PERIODS.find((entry) => entry.key === period)?.slug;
  if (slug) query.set('okres', slug);
  if (departmentId) query.set('dzial', departmentId);
  const text = query.toString();
  return text ? `${RANKING_PATH}?${text}` : RANKING_PATH;
}

/** Zapytanie do GET /gamification/leaderboard; bez filtra - sam adres. */
export function leaderboardQuery({ period, departmentId }: RankingFilter): string {
  const query = new URLSearchParams();
  if (period !== 'all') query.set('period', period);
  if (departmentId) query.set('departmentId', departmentId);
  const text = query.toString();
  return text ? `?${text}` : '';
}
