import { Role } from '@cyberszkolo/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { requestAcceptLanguage } from '@/lib/bff';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import type { DepartmentLeaderboard, Leaderboard, LearningStreak } from '@/lib/gamification-types';
import { decodeJwtPayload } from '@/lib/jwt';
import { redirectIfPending } from '@/lib/organization';
import { leaderboardQuery, parseRankingFilter } from '@/lib/ranking-filter';
import RankingView from './_components/RankingView';

type SearchParams = Record<string, string | string[] | undefined>;

// Ranking (makieta „Ranking firmowy”, D-346): ranking osób (GET /gamification/leaderboard - dwudziestka + własny wiersz) z okresem i działem
// z adresu strony oraz liga działów (GET /gamification/departments, oba okresy od razu). Organizacja i osoba wyłącznie z tokena. Tytuł
// strony (h1) jest w banerze.
export default async function RankingPage({ searchParams = {} }: { searchParams?: SearchParams }) {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const payload = decodeJwtPayload(accessToken);
  const filter = parseRankingFilter(searchParams);
  const init = { headers: { Authorization: `Bearer ${accessToken}`, ...requestAcceptLanguage() }, cache: 'no-store' as const };
  const [result, quarter, all] = await Promise.all([
    fetchJson<Leaderboard>(`${API_URL}/gamification/leaderboard${leaderboardQuery(filter)}`, init),
    fetchJson<DepartmentLeaderboard>(`${API_URL}/gamification/departments?period=quarter`, init),
    fetchJson<DepartmentLeaderboard>(`${API_URL}/gamification/departments?period=all`, init),
  ]);
  if (!result.ok && result.status === 401) {
    redirect('/login');
  }
  if (!result.ok && result.status === 403) {
    await redirectIfPending(accessToken);
  }
  // Seria (D-345) jest widoczna tylko na własnej karcie pierwszego miejsca - tylko wtedy o nią pytamy. Błąd = karta bez serii.
  const leads = result.ok && payload?.sub !== undefined && result.data.top[0]?.userId === payload.sub;
  const streak = leads ? await fetchJson<LearningStreak>(`${API_URL}/gamification/streak`, init) : null;

  return (
    <AppShell userEmail={payload?.email ?? null} role={payload?.role}>
      <PageContainer size="wide">
        <RankingView
          leaderboard={result.ok ? result.data : null}
          currentUserId={payload?.sub ?? null}
          quarter={quarter.ok ? quarter.data : null}
          all={all.ok ? all.data : null}
          isAdmin={payload?.role === Role.ORG_ADMIN}
          filter={filter}
          streak={streak?.ok ? streak.data.current : null}
        />
      </PageContainer>
    </AppShell>
  );
}
