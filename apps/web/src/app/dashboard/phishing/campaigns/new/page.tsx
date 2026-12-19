import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import { redirectIfPending } from '@/lib/organization';
import { isCampaignDraft, type PhishingConfig, type PhishingTemplate } from '@/lib/phishing-types';
import { isSafeId } from '@/lib/safe-id';
import type { DepartmentOption } from '@/lib/users-types';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { ButtonLink } from '@/components/ui/Button';
import { ArrowLeft } from '@/components/icons';
import { NEW_CAMPAIGN_BREADCRUMBS } from '../_components/campaigns-url';
import CampaignWizard from '../_components/CampaignWizard';

// Kreator kampanii (D-296): szablon -> odbiorcy -> okno -> podgląd i uruchomienie; krok w adresie `?krok=`. `?szablon=<id>` („Użyj” w galerii szablonów, D-295)
// zaznacza szablon na starcie - tylko, gdy jest na liście szablonów widocznych dla organizacji (inaczej ignorowany).
// `?szkic=<id>` (D-357, „Edytuj” na liście szkiców) wczytuje szkic z serwera; nieznany albo usunięty szkic = zwykły pusty kreator
// z informacją (bez ujawniania, czy taki identyfikator istnieje gdzie indziej - API odpowiada 404 także na cudzy).
export default async function NewPhishingCampaignPage({ searchParams }: { searchParams: { szablon?: string | string[]; szkic?: string | string[] } }) {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;
  const init = { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' as const };

  const draftParam = typeof searchParams?.szkic === 'string' && isSafeId(searchParams.szkic) ? searchParams.szkic : null;
  const [templates, departments, config, draftResult] = await Promise.all([
    fetchJson<PhishingTemplate[]>(`${API_URL}/phishing/templates`, init),
    fetchJson<DepartmentOption[]>(`${API_URL}/users/departments`, init),
    fetchJson<PhishingConfig>(`${API_URL}/phishing/config`, init),
    draftParam ? fetchJson<unknown>(`${API_URL}/phishing/campaign-drafts/${draftParam}`, init) : Promise.resolve(null),
  ]);
  const draft = draftResult?.ok && isCampaignDraft(draftResult.data) ? draftResult.data : null;
  // Brak szkicu (404, także cudzy albo zły identyfikator w adresie) to co innego niż awaria odczytu - inny komunikat.
  const draftRequested = Boolean(searchParams?.szkic);
  const draftFailed = draftRequested && !draft && draftResult !== null && (draftResult.ok || draftResult.status !== 404);
  const draftMissing = draftRequested && !draft && !draftFailed;
  for (const result of [templates, departments, config]) {
    if (!result.ok && result.status === 401) {
      redirect('/login');
    }
  }
  if (!templates.ok && templates.status === 403) {
    await redirectIfPending(accessToken);
  }
  const requested = typeof searchParams?.szablon === 'string' ? searchParams.szablon : null;
  const initialTemplateId = templates.ok && requested && templates.data.some((item) => item.id === requested) ? requested : null;

  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size="full">
        {/* Nagłówek z podtytułem kroku renderuje kreator (D-336); tu tylko stan błędu. */}
        {templates.ok && departments.ok && config.ok ? (
          <>
            {draftFailed && (
              <p role="alert" className="mb-4 rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger-ink">
                Nie udało się wczytać szkicu. Odśwież stronę za chwilę - poniżej jest nowa, pusta kampania, a szkic pozostał bez zmian.
              </p>
            )}
            {draftMissing && (
              <p role="status" className="mb-4 rounded-btn border border-border bg-raised px-3 py-2 text-sm">
                Nie znaleziono tego szkicu - mógł zostać usunięty albo uruchomiony jako kampania. Poniżej nowa kampania.
              </p>
            )}
            {/* key: przejście między szkicami (albo ze szkicu do pustego kreatora) montuje kreator od nowa z właściwymi danymi. */}
            <CampaignWizard
              key={draft?.id ?? 'nowa'}
              templates={templates.data}
              departments={departments.data}
              config={config.data}
              initialTemplateId={initialTemplateId}
              draft={draft}
            />
          </>
        ) : (
          <>
            <PageHeader
              title="Nowa kampania"
              breadcrumbs={NEW_CAMPAIGN_BREADCRUMBS}
              actions={
                <ButtonLink href="/dashboard/phishing/campaigns" variant="secondary">
                  <ArrowLeft size={16} aria-hidden="true" />
                  Wszystkie kampanie
                </ButtonLink>
              }
            />
            <p role="alert" className="rounded-card border border-border bg-danger-soft p-4 text-sm text-danger">
              Nie udało się załadować danych kreatora. Spróbuj odświeżyć stronę za chwilę.
            </p>
          </>
        )}
      </PageContainer>
    </AppShell>
  );
}
