import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { requestAcceptLanguage } from '@/lib/bff';
import { decodeJwtPayload } from '@/lib/jwt';
import { activityPageOf, type Badge, type Leaderboard } from '@/lib/gamification-types';
import { contentAssetBase } from '@/lib/content-assets';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import type { LevelOverview } from './_components/LevelCard';
import AppShell from '@/components/shell/AppShell';
import AchievementsProfile from './_components/AchievementsProfile';
import { redirectIfPending } from '@/lib/organization';

/** Poziom i XP do banera - tylko gdy liczby są liczbami (inaczej baner bez części o poziomie zamiast „Poziom undefined”). */
function levelOf(data: unknown): LevelOverview | null {
  const { xp, level, nextLevelXp, currentLevelProgressPercent } = (data ?? {}) as Partial<LevelOverview>;
  const numbers = [xp, level, nextLevelXp, currentLevelProgressPercent];
  if (!numbers.every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
  // Tylko sprawdzone pola - typ nie obiecuje danych (odznaki), których nikt nie zweryfikował.
  // Avatar tylko jako tekst (inaczej ikona domyślna).
  const avatarUrl = (data as { avatarUrl?: unknown }).avatarUrl;
  return {
    xp: xp!,
    level: level!,
    nextLevelXp: nextLevelXp!,
    currentLevelProgressPercent: currentLevelProgressPercent!,
    avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : null,
  };
}

/** Własne miejsce w rankingu firmy - tylko przy włączonym i dostępnym rankingu i dodatniej, całkowitej pozycji; inaczej null (bez kafelka). */
function rankOf(data: unknown): number | null {
  const board = (data ?? {}) as Partial<Leaderboard>;
  const rank = board.enabled === true && board.available === true ? board.me?.rank : undefined;
  return typeof rank === 'number' && Number.isInteger(rank) && rank > 0 ? rank : null;
}

export default async function AchievementsPage() {
  // middleware.ts już przekierował niezalogowanego - to dodatkowe
  // zabezpieczenie, nie główna linia obrony (ten sam wzorzec co
  // courses/page.tsx).
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const payload = decodeJwtPayload(accessToken);
  const userEmail = payload?.email ?? null;

  const contentBase = contentAssetBase(process.env.CONTENT_BASE_URL, process.env.NODE_ENV === 'development');
  const [result, levelResult, coursesResult, activityResult, leaderboardResult] = await Promise.all([
    // Accept-Language: nazwy, opisy i grafiki osiągnięć w języku szkoleń (poprawki m3, pkt c).
    fetchJson<Badge[]>(`${API_URL}/gamification/badges`, {
      headers: { Authorization: `Bearer ${accessToken}`, ...requestAcceptLanguage() },
      cache: 'no-store',
    }),
    // Poziom i avatar w banerze; błąd ukrywa tylko część o poziomie (kafelki zostają).
    fetchJson<unknown>(`${API_URL}/users/me/gamification`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
    // „Doświadczenie”, przycisk do następnego modułu (D-308) i kafelek najmocniejszej kategorii (D-341); błąd ukrywa tylko je.
    fetchJson<CourseAssignmentSummary[]>(`${API_URL}/courses/my`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
    // Oś czasu „Działania” (D-307): pierwsza strona; dalsze przez BFF (/api/gamification/activity).
    fetchJson<unknown>(`${API_URL}/gamification/activity`, {
      headers: { Authorization: `Bearer ${accessToken}`, ...requestAcceptLanguage() },
      cache: 'no-store',
    }),
    // Kafelek „#N W firmie” w banerze (D-341); błąd albo wyłączony ranking - bez kafelka.
    fetchJson<unknown>(`${API_URL}/gamification/leaderboard`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
  ]);

  if (!result.ok && result.status === 401) {
    redirect('/login');
  }
  if (!result.ok && result.status === 403) {
    await redirectIfPending(accessToken);
  }

  return (
    // Tło, kontener i błąd w tokenach aplikacji (B-190: strona miała własną paletę slate i inny kontener niż reszta). Bez małego linku
    // „← Wróć do kursów” - „Kursy” są w górnym menu, a link był celem dotyku poniżej 44 px.
    <AppShell userEmail={userEmail} role={payload?.role}>
      <PageContainer size="wide">
        {result.ok && Array.isArray(result.data) ? (
          <AchievementsProfile
            badges={result.data}
            overview={levelResult.ok ? levelOf(levelResult.data) : null}
            courses={coursesResult.ok && Array.isArray(coursesResult.data) ? coursesResult.data : null}
            activity={activityResult.ok ? activityPageOf(activityResult.data) : null}
            contentBase={contentBase}
            now={new Date().toISOString()}
            rank={leaderboardResult.ok ? rankOf(leaderboardResult.data) : null}
          />
        ) : (
          <>
            <PageHeader title="Osiągnięcia" />
            <p role="alert" className="rounded-card border border-border bg-danger-soft p-4 text-sm font-semibold text-danger">
              Nie udało się załadować osiągnięć. Spróbuj odświeżyć stronę za chwilę.
            </p>
          </>
        )}
      </PageContainer>
    </AppShell>
  );
}
