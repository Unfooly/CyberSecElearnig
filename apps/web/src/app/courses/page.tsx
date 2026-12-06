import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { requestAcceptLanguage } from '@/lib/bff';
import { contentAssetBase } from '@/lib/content-assets';
import { decodeJwtPayload } from '@/lib/jwt';
import type { CourseAssignmentSummary, CourseCatalogItem } from '@/lib/courses-types';
import { pinnedFromBadges, type Badge, type GamificationOverview, type Leaderboard } from '@/lib/gamification-types';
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
  // Wyłącznie do podświetlenia "to Ty" w LeaderboardTable - front NIE
  // weryfikuje podpisu (to nie jest linia obrony), tylko odczytuje `sub`,
  // dokładnie jak middleware.ts.
  const currentUserId = payload?.sub ?? null;

  // Baza adresów zasobów treści (miniatury kursów, D-084) - ta sama co w odtwarzaczu (courses/[courseId]/page.tsx).
  const contentBase = contentAssetBase(process.env.CONTENT_BASE_URL, process.env.NODE_ENV === 'development');

  const [coursesResult, catalogResult, gamificationResult, leaderboardResult, displayNameResult, pathsResult, badgesResult] = await Promise.all([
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
    fetchJson<Leaderboard>(`${API_URL}/gamification/leaderboard`, {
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
  ]);

  if (!coursesResult.ok && coursesResult.status === 401) {
    redirect('/login');
  }
  // 403 z guarda organizacji PENDING => ekran weryfikacji domeny.
  if (!coursesResult.ok && coursesResult.status === 403) {
    await redirectIfPending(accessToken);
  }

  return (
    <AppShell userEmail={userEmail} role={payload?.role}>
      <PageContainer size={1280}>
        <EmployeeHome
          courses={coursesResult.ok ? coursesResult.data : null}
          catalog={catalogResult.ok ? catalogResult.data : null}
          gamification={gamificationResult.ok ? gamificationResult.data : null}
          pinned={badgesResult.ok && Array.isArray(badgesResult.data) ? pinnedFromBadges(badgesResult.data) : null}
          leaderboard={leaderboardResult.ok ? leaderboardResult.data : null}
          currentUserId={currentUserId}
          firstName={firstNameOf(displayNameResult.ok ? displayNameResult.data : null)}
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
