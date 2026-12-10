import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import { redirectIfPending } from '@/lib/organization';
import type { PhishingTemplate, TemplateGeneratorStatus } from '@/lib/phishing-types';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { buttonClasses } from '@/components/ui/Button';
import PageHeader from '@/components/ui/PageHeader';
import TemplatesGallery from '../_components/TemplatesGallery';

// Galeria szablonów symulacji phishingowych (D-295; ORG_ADMIN - middleware.ts /dashboard + apps/api RolesGuard).
export default async function PhishingTemplatesPage() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;

  const init = { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' as const };
  const [result, generatorResult] = await Promise.all([
    fetchJson<PhishingTemplate[]>(`${API_URL}/phishing/templates`, init),
    // Karta generatora ze zrzutu (D-284) tylko, gdy serwer ma go włączonego - także przy wyczerpanym limicie; błąd statusu = bez karty.
    fetchJson<TemplateGeneratorStatus>(`${API_URL}/phishing/templates/generate/status`, init),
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
      <PageContainer size={1280}>
        <PageHeader
          title="Szablony symulacji"
          subtitle="Szablony globalne są tylko do odczytu. Sklonuj szablon, żeby zmienić temat, treść i nadawcę."
          actions={
            <Link href="/dashboard/phishing/campaigns" className={buttonClasses('secondary')}>
              Kampanie
            </Link>
          }
        />
        {result.ok ? (
          <TemplatesGallery templates={result.data} generator={generator} />
        ) : (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
            <span>Nie udało się załadować szablonów. Spróbuj ponownie za chwilę.</span>
            <a href="/dashboard/phishing/templates" className={buttonClasses('secondary', 'sm')}>
              Spróbuj ponownie
            </a>
          </div>
        )}
      </PageContainer>
    </AppShell>
  );
}
