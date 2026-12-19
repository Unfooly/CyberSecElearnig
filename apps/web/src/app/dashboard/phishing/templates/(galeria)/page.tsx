import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import { fetchOrganization, redirectIfPending } from '@/lib/organization';
import type { PhishingTemplate, TemplateGeneratorStatus } from '@/lib/phishing-types';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import TemplatesGallery from '../_components/TemplatesGallery';

// Galeria szablonów symulacji phishingowych (D-295; ORG_ADMIN - middleware.ts /dashboard + apps/api RolesGuard).
export default async function PhishingTemplatesPage() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;

  const init = { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' as const };
  const [result, generatorResult, organization] = await Promise.all([
    fetchJson<PhishingTemplate[]>(`${API_URL}/phishing/templates`, init),
    // Karta generatora ze zrzutu (D-284) tylko, gdy serwer ma go włączonego - także przy wyczerpanym limicie; błąd statusu = bez karty.
    fetchJson<TemplateGeneratorStatus>(`${API_URL}/phishing/templates/generate/status`, init),
    // Strefa organizacji do daty w nazwie pliku CSV (D-354); bez niej - domyślna strefa z lib/datetime.
    fetchOrganization(accessToken),
  ]);
  const generator = generatorResult.ok && generatorResult.data.enabled ? generatorResult.data : null;
  if (!result.ok && result.status === 401) {
    redirect('/login');
  }
  if (!result.ok && result.status === 403) {
    await redirectIfPending(accessToken);
  }

  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size="full">
        {/* Nagłówek, karty i lista w komponencie galerii - jak w Kampaniach (D-302, D-311, układ D-334). */}
        <TemplatesGallery
          templates={result.ok ? result.data : []}
          generator={generator}
          loadError={!result.ok}
          timezone={organization.ok ? organization.data.timezone : undefined}
        />
      </PageContainer>
    </AppShell>
  );
}
