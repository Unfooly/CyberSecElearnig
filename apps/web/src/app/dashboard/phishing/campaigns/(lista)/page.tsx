import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import { fetchOrganization, redirectIfPending } from '@/lib/organization';
import type { Campaign } from '@/lib/phishing-types';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { buttonClasses } from '@/components/ui/Button';
import PageHeader from '@/components/ui/PageHeader';
import CampaignsList from '../_components/CampaignsList';

// Kampanie symulacji phishingowych (ORG_ADMIN - middleware.ts /dashboard + apps/api RolesGuard).
export default async function PhishingCampaignsPage() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;

  // Strefa organizacji (daty okna wysyłki, D-293) równolegle z listą; bez niej - domyślna strefa z lib/datetime.
  const [result, organization] = await Promise.all([
    fetchJson<Campaign[]>(`${API_URL}/phishing/campaigns`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }),
    fetchOrganization(accessToken),
  ]);
  if (!result.ok && result.status === 401) {
    redirect('/login');
  }
  if (!result.ok && result.status === 403) {
    await redirectIfPending(accessToken);
  }
  const timezone = organization.ok ? organization.data.timezone : undefined;

  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size={1280}>
        {/* Lista ma własny nagłówek z filtrem statusu (makieta „kampanie”, D-302); przy błędzie - sam nagłówek z akcjami. */}
        {result.ok ? (
          <CampaignsList campaigns={result.data} timezone={timezone} />
        ) : (
          <>
            <PageHeader
              title="Kampanie"
              actions={
                <>
                  <Link href="/dashboard/phishing/templates" className={buttonClasses('secondary')}>
                    Szablony
                  </Link>
                  <Link href="/dashboard/phishing/campaigns/new" className={buttonClasses('primary')}>
                    Nowa kampania
                  </Link>
                </>
              }
            />
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-danger-soft px-4 py-3 text-sm font-semibold text-danger-ink">
              <span>Nie udało się załadować kampanii. Spróbuj ponownie za chwilę.</span>
              <a href="/dashboard/phishing/campaigns" className={buttonClasses('secondary', 'sm')}>
                Spróbuj ponownie
              </a>
            </div>
          </>
        )}
      </PageContainer>
    </AppShell>
  );
}
