import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import { redirectIfPending } from '@/lib/organization';
import type { PhishingConfig, PhishingTemplate } from '@/lib/phishing-types';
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
export default async function NewPhishingCampaignPage({ searchParams }: { searchParams: { szablon?: string | string[] } }) {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;
  const init = { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' as const };

  const [templates, departments, config] = await Promise.all([
    fetchJson<PhishingTemplate[]>(`${API_URL}/phishing/templates`, init),
    fetchJson<DepartmentOption[]>(`${API_URL}/users/departments`, init),
    fetchJson<PhishingConfig>(`${API_URL}/phishing/config`, init),
  ]);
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
          <CampaignWizard templates={templates.data} departments={departments.data} config={config.data} initialTemplateId={initialTemplateId} />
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
