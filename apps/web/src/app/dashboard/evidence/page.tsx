import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import AppShell from '@/components/shell/AppShell';
import PageHeader from '@/components/ui/PageHeader';
import PageContainer from '@/components/ui/PageContainer';
import { ONBOARDING_PATH } from '@/lib/home-path';
import { fetchOrganization, redirectIfPending } from '@/lib/organization';
import { parsePeriod } from '@/lib/dashboard-format';
import type { DashboardEvidence } from '@/lib/dashboard-standing-types';
import EvidenceView from '../_components/EvidenceView';

// Pakiet dowodów szkoleń (D-240): dane z GET /dashboard/evidence?days=30|90|365 (domyślnie 365, ORG_ADMIN - middleware i API), pobrane na
// serwerze bez cache. Druk przez systemowe okno („Drukuj / zapisz PDF”), wydruk jasny. Ciemny motyw panelu z app/dashboard/layout.tsx.
// Bez domyślnego argumentu całej funkcji: `next build` sprawdza sygnaturę strony (PageProps).
export default async function EvidencePage({ searchParams = {} }: { searchParams?: { days?: string | string[] } }) {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;
  const days = parsePeriod(searchParams.days, 365);

  // Logo organizacji (D-358) równolegle; bez niego (brak logo, błąd odczytu) pakiet pokazuje samą nazwę.
  const [result, organization] = await Promise.all([
    fetchJson<DashboardEvidence>(`${API_URL}/dashboard/evidence?days=${days}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
    fetchOrganization(accessToken),
  ]);
  const logoHash = organization.ok && typeof organization.data.logo?.hash === 'string' ? organization.data.logo.hash : null;
  if (!result.ok && result.status === 401) {
    redirect('/login');
  }
  if (!result.ok && result.status === 403) {
    // Organizację mamy już z żądania wyżej - drugi odczyt (redirectIfPending) tylko wtedy, gdy tamten się nie udał.
    if (organization.ok) {
      if (organization.data.status === 'PENDING_DOMAIN_VERIFICATION') redirect(ONBOARDING_PATH);
    } else {
      await redirectIfPending(accessToken);
    }
  }

  return (
    <AppShell userEmail={userEmail}>
      {/* Pełna szerokość jak strona główna Dashboardu (D-344). */}
      <PageContainer size="full">
        {result.ok ? (
          <EvidenceView evidence={result.data} logoHash={logoHash} />
        ) : (
          <>
            <PageHeader title="Pakiet dowodów szkoleń" />
            <p role="alert" className="rounded-card border border-border bg-danger-soft p-4 text-sm text-danger-ink">
              {result.status === 429
                ? 'Pakiet był pobierany kilka razy w ostatniej minucie. Spróbuj ponownie za chwilę.'
                : 'Nie udało się przygotować pakietu dowodów. Spróbuj odświeżyć stronę za chwilę.'}
            </p>
          </>
        )}
      </PageContainer>
    </AppShell>
  );
}
