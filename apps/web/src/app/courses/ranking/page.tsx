import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import Card from '@/components/ui/Card';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { requestAcceptLanguage } from '@/lib/bff';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import type { Leaderboard } from '@/lib/gamification-types';
import { decodeJwtPayload } from '@/lib/jwt';
import { redirectIfPending } from '@/lib/organization';
import LeaderboardTable from '../_components/LeaderboardTable';

// Ranking organizacji jako osobna strona menu pracownika (D-298): ta sama tabela i te same dane co dotąd na stronie startowej
// (GET /gamification/leaderboard - dziesiątka + własny wiersz, organizacja z tokena). Wygląd wg makiety ranking-* - PR 11 przebudowy.
export default async function RankingPage() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const payload = decodeJwtPayload(accessToken);
  const result = await fetchJson<Leaderboard>(`${API_URL}/gamification/leaderboard`, {
    headers: { Authorization: `Bearer ${accessToken}`, ...requestAcceptLanguage() },
    cache: 'no-store',
  });
  if (!result.ok && result.status === 401) {
    redirect('/login');
  }
  if (!result.ok && result.status === 403) {
    await redirectIfPending(accessToken);
  }

  const leaderboard = result.ok ? result.data : null;
  const currentUserId = payload?.sub ?? null;

  return (
    <AppShell userEmail={payload?.email ?? null} role={payload?.role}>
      <PageContainer size={1280}>
        <PageHeader title="Ranking" info="Ranking organizacji: pierwsza dziesiątka i Twoja pozycja. Widać imię z inicjałem nazwiska, poziom i XP." />
        {!leaderboard || currentUserId === null ? (
          <p role="alert" className="rounded-card bg-danger-soft p-4 text-sm font-semibold text-danger">
            Nie udało się załadować rankingu. Spróbuj odświeżyć stronę za chwilę.
          </p>
        ) : !leaderboard.enabled ? (
          <Card className="p-5 text-sm text-muted">Ranking jest wyłączony w Twojej organizacji.</Card>
        ) : (
          <Card>
            <LeaderboardTable leaderboard={leaderboard} currentUserId={currentUserId} />
          </Card>
        )}
      </PageContainer>
    </AppShell>
  );
}
