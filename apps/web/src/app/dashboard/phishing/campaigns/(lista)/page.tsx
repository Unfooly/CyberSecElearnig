import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import { fetchOrganization, redirectIfPending } from '@/lib/organization';
import { isCampaignDraftList, type Campaign } from '@/lib/phishing-types';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { buttonClasses } from '@/components/ui/Button';
import PageHeader from '@/components/ui/PageHeader';
import CampaignsList from '../_components/CampaignsList';
import { CAMPAIGNS_SUBTITLE } from '../_components/campaigns-url';

// Kampanie symulacji phishingowych (ORG_ADMIN - middleware.ts /dashboard + apps/api RolesGuard).
export default async function PhishingCampaignsPage() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;

  // Strefa organizacji (daty okna wysyłki, D-293) równolegle z listą; bez niej - domyślna strefa z lib/datetime.
  // Szkice (D-357) równolegle; błąd ich wczytania nie blokuje listy kampanii (zakładka „Szkice” jest wtedy pusta).
  const init = { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' as const };
  const [result, organization, draftsResult] = await Promise.all([
    fetchJson<Campaign[]>(`${API_URL}/phishing/campaigns`, init),
    fetchOrganization(accessToken),
    fetchJson<unknown>(`${API_URL}/phishing/campaign-drafts`, init),
  ]);
  const drafts = draftsResult.ok && isCampaignDraftList(draftsResult.data) ? draftsResult.data : [];
  if (!result.ok && result.status === 401) {
    redirect('/login');
  }
  if (!result.ok && result.status === 403) {
    await redirectIfPending(accessToken);
  }
  const timezone = organization.ok ? organization.data.timezone : undefined;

  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size="full">
        {/* Lista ma własny nagłówek (D-302, układ D-333); przy błędzie - sam nagłówek z jedynym przyciskiem „Nowa kampania”. */}
        {result.ok ? (
          <CampaignsList campaigns={result.data} drafts={drafts} timezone={timezone} />
        ) : (
          <>
            <PageHeader
              large
              title="Kampanie"
              subtitle={CAMPAIGNS_SUBTITLE}
              actions={
                <Link href="/dashboard/phishing/campaigns/new" className={buttonClasses('primary')}>
                  Nowa kampania
                </Link>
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
