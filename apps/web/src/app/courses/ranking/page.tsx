import { Role } from '@cyberszkolo/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { requestAcceptLanguage } from '@/lib/bff';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import type { DepartmentLeaderboard, Leaderboard } from '@/lib/gamification-types';
import { decodeJwtPayload } from '@/lib/jwt';
import { redirectIfPending } from '@/lib/organization';
import RankingView from './_components/RankingView';

// Ranking (D-298, makieta „ranking” - D-310): ranking osób (GET /gamification/leaderboard - dziesiątka + własny wiersz) i liga działów
// (GET /gamification/departments, oba okresy od razu - przełącznik działa bez dodatkowego żądania). Organizacja i osoba z tokena.
export default async function RankingPage() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const payload = decodeJwtPayload(accessToken);
  const init = { headers: { Authorization: `Bearer ${accessToken}`, ...requestAcceptLanguage() }, cache: 'no-store' as const };
  const [result, quarter, all] = await Promise.all([
    fetchJson<Leaderboard>(`${API_URL}/gamification/leaderboard`, init),
    fetchJson<DepartmentLeaderboard>(`${API_URL}/gamification/departments?period=quarter`, init),
    fetchJson<DepartmentLeaderboard>(`${API_URL}/gamification/departments?period=all`, init),
  ]);
  if (!result.ok && result.status === 401) {
    redirect('/login');
  }
  if (!result.ok && result.status === 403) {
    await redirectIfPending(accessToken);
  }

  return (
    <AppShell userEmail={payload?.email ?? null} role={payload?.role}>
      <PageContainer size="wide">
        {/* Dymek zostaje (D-313): jedyne miejsce, które mówi pracownikowi, jakie jego dane widzą inni. */}
        <PageHeader
          title="Ranking"
          subtitle="Najaktywniejsi pracownicy i średnie wyniki działów."
          info="Widać imię z inicjałem nazwiska, dział (od 5 osób), poziom, przypięte odznaki i XP. Ta sama liczba XP to to samo miejsce." />
        <RankingView
          leaderboard={result.ok ? result.data : null}
          currentUserId={payload?.sub ?? null}
          quarter={quarter.ok ? quarter.data : null}
          all={all.ok ? all.data : null}
          isAdmin={payload?.role === Role.ORG_ADMIN}
        />
      </PageContainer>
    </AppShell>
  );
}
