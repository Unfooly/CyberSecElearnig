import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { requestAcceptLanguage } from '@/lib/bff';
import { decodeJwtPayload } from '@/lib/jwt';
import type { Badge } from '@/lib/gamification-types';
import Topbar from '@/components/Topbar';
import AchievementsProfile from './_components/AchievementsProfile';
import { redirectIfPending } from '@/lib/organization';

/** „Anna N.” z imienia i inicjału nazwiska własnego konta (GET /users/me/display-name); bez imienia - brak linii w nagłówku. */
function displayNameOf(data: unknown): string | null {
  const record = (data ?? {}) as { firstName?: unknown; lastInitial?: unknown };
  if (typeof record.firstName !== 'string' || record.firstName.length === 0) return null;
  return typeof record.lastInitial === 'string' && record.lastInitial.length > 0 ? `${record.firstName} ${record.lastInitial}.` : record.firstName;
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

  const [result, nameResult] = await Promise.all([
    // Accept-Language: nazwy, opisy i grafiki osiągnięć w języku szkoleń (poprawki m3, pkt c).
    fetchJson<Badge[]>(`${API_URL}/gamification/badges`, {
      headers: { Authorization: `Bearer ${accessToken}`, ...requestAcceptLanguage() },
      cache: 'no-store',
    }),
    fetchJson<unknown>(`${API_URL}/users/me/display-name`, {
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
    <div className="min-h-dvh bg-paper">
      <Topbar userEmail={userEmail} role={payload?.role} />
      <PageContainer size={1280}>
        {result.ok && Array.isArray(result.data) ? (
          <AchievementsProfile badges={result.data} displayName={nameResult.ok ? displayNameOf(nameResult.data) : null} />
        ) : (
          <>
            <PageHeader title="Osiągnięcia" />
            <p role="alert" className="rounded-card border border-border bg-danger-soft p-4 text-sm font-semibold text-danger">
              Nie udało się załadować osiągnięć. Spróbuj odświeżyć stronę za chwilę.
            </p>
          </>
        )}
      </PageContainer>
    </div>
  );
}
