import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { requestAcceptLanguage } from '@/lib/bff';
import { contentAssetBase } from '@/lib/content-assets';
import { decodeJwtPayload } from '@/lib/jwt';
import type { CourseAssignmentSummary, CourseCatalogItem } from '@/lib/courses-types';
import { pinnedFromBadges, type Badge, type GamificationOverview, type Leaderboard, type LearningStreak } from '@/lib/gamification-types';
import type { MyLearningPath } from '@/lib/assignment-types';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import EmployeeHome from './_components/EmployeeHome';
import { redirectIfPending } from '@/lib/organization';

export default async function CoursesPage() {
  // middleware.ts już przekierował niezalogowanego - to dodatkowe
  // zabezpieczenie, nie główna linia obrony (patrz middleware.ts).
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }

  const payload = decodeJwtPayload(accessToken);
  const userEmail = payload?.email ?? null;

  // Baza adresów zasobów treści (miniatury kursów, D-084) - ta sama co w odtwarzaczu (courses/[courseId]/page.tsx).
  const contentBase = contentAssetBase(process.env.CONTENT_BASE_URL, process.env.NODE_ENV === 'development');

  // Ranking (D-340): druga makieta „Moduły” pokazuje miejsce w firmie - tylko własna pozycja z istniejącego GET /gamification/leaderboard
  // (wyłączony albo niedostępny ranking = bez statystyki). Pełny ranking dalej ma własną stronę (/courses/ranking).
  const [coursesResult, catalogResult, gamificationResult, displayNameResult, pathsResult, badgesResult, leaderboardResult, streakResult] = await Promise.all([
    fetchJson<CourseAssignmentSummary[]>(`${API_URL}/courses/my`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
    fetchJson<CourseCatalogItem[]>(`${API_URL}/courses/catalog`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
    // Accept-Language: nazwy osiągnięć w języku szkoleń (poprawki m3, pkt c) - API wybiera konto > przeglądarka > EN.
    fetchJson<GamificationOverview>(`${API_URL}/users/me/gamification`, {
      headers: { Authorization: `Bearer ${accessToken}`, ...requestAcceptLanguage() },
      cache: 'no-store',
    }),
    fetchJson<unknown>(`${API_URL}/users/me/display-name`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
    // Ścieżki szkoleń z certyfikatem (D-236).
    fetchJson<MyLearningPath[]>(`${API_URL}/certificates/my-paths`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
    // Przypięte odznaki na karcie gracza (D-268) - ta sama lista co na stronie osiągnięć, nazwy w języku szkoleń.
    fetchJson<Badge[]>(`${API_URL}/gamification/badges`, {
      headers: { Authorization: `Bearer ${accessToken}`, ...requestAcceptLanguage() },
      cache: 'no-store',
    }),
    fetchJson<Leaderboard>(`${API_URL}/gamification/leaderboard`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
    // Dni nauki z rzędu (D-345) - tylko własne; błąd = profil bez licznika.
    fetchJson<LearningStreak>(`${API_URL}/gamification/streak`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
  ]);
  const displayName = displayNameResult.ok ? displayNameResult.data : null;
  const badges = badgesResult.ok && Array.isArray(badgesResult.data) ? badgesResult.data : null;

  if (!coursesResult.ok && coursesResult.status === 401) {
    redirect('/login');
  }
  // 403 z guarda organizacji PENDING => ekran weryfikacji domeny.
  if (!coursesResult.ok && coursesResult.status === 403) {
    await redirectIfPending(accessToken);
  }

  return (
    <AppShell userEmail={userEmail} role={payload?.role}>
      <PageContainer size="wide">
        <EmployeeHome
          courses={coursesResult.ok ? coursesResult.data : null}
          catalog={catalogResult.ok ? catalogResult.data : null}
          gamification={gamificationResult.ok ? gamificationResult.data : null}
          pinned={badges ? pinnedFromBadges(badges) : null}
          badges={badges ? { unlocked: badges.filter((badge) => badge.isUnlocked).length, total: badges.length } : null}
          firstName={firstNameOf(displayName)}
          lastInitial={lastInitialOf(displayName)}
          rank={rankOf(leaderboardResult.ok ? leaderboardResult.data : null)}
          streak={streakOf(streakResult.ok ? streakResult.data : null)}
          contentBase={contentBase}
          paths={pathsResult.ok && Array.isArray(pathsResult.data) ? pathsResult.data : null}
        />
      </PageContainer>
    </AppShell>
  );
}

/** Imię z GET /users/me/display-name (jak strona osiągnięć) - nie z adresu e-mail („jkowalski@” dawało „Jkowalski”, B-190). */
function firstNameOf(data: unknown): string | null {
  const record = (data ?? {}) as { firstName?: unknown };
  return typeof record.firstName === 'string' && record.firstName.trim().length > 0 ? record.firstName.trim() : null;
}

/** Inicjał nazwiska z tego samego endpointu (jedna litera, bez kropki); brak - null. */
function lastInitialOf(data: unknown): string | null {
  const record = (data ?? {}) as { lastInitial?: unknown };
  const initial = typeof record.lastInitial === 'string' ? record.lastInitial.trim().charAt(0) : '';
  return initial.length > 0 ? initial.toUpperCase() : null;
}

/** Bieżąca seria dni nauki (D-345); 0, błąd albo nieznany kształt - null (bez licznika). */
function streakOf(data: LearningStreak | null): number | null {
  const current = data?.current;
  return typeof current === 'number' && Number.isInteger(current) && current > 0 ? current : null;
}

/** Własne miejsce w rankingu organizacji - tylko gdy ranking włączony i dostępny (D-309); inaczej null (bez statystyki). */
function rankOf(data: Leaderboard | null): number | null {
  if (!data || !data.enabled || !data.available || !data.me) return null;
  return Number.isInteger(data.me.rank) && data.me.rank > 0 ? data.me.rank : null;
}
