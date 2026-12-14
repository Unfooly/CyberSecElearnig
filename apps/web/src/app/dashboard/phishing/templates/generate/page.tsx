import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import { redirectIfPending } from '@/lib/organization';
import type { PhishingConfig, TemplateGeneratorStatus } from '@/lib/phishing-types';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { buttonClasses } from '@/components/ui/Button';
import { ArrowLeft } from '@/components/icons';
import GenerateTemplateFlow from '../_components/GenerateTemplateFlow';
import { GENERATOR_BREADCRUMBS, GENERATOR_SUBTITLE } from '../_components/templates-url';

// Szablon ze zrzutu maila (D-284). ORG_ADMIN - middleware.ts /dashboard + apps/api RolesGuard; dostępność i limit z API.
export default async function GenerateTemplatePage() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;
  const init = { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' as const };

  const [statusResult, configResult] = await Promise.all([
    fetchJson<TemplateGeneratorStatus>(`${API_URL}/phishing/templates/generate/status`, init),
    fetchJson<PhishingConfig>(`${API_URL}/phishing/config`, init),
  ]);
  if (!statusResult.ok && statusResult.status === 401) {
    redirect('/login');
  }
  if (!statusResult.ok && statusResult.status === 403) {
    await redirectIfPending(accessToken);
  }

  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size="full">
        {/* Nagłówek (D-335) renderuje sam przepływ - jego „Powrót do szablonów” pyta o utratę szkicu, a przejście w aplikacji nie
            wywołuje beforeunload. Tu tylko stany bez przepływu (błąd, generator wyłączony), bez szkicu do stracenia. */}
        {(!statusResult.ok || !statusResult.data.enabled) && (
          <PageHeader
            title="Szablon ze zrzutu maila"
            breadcrumbs={GENERATOR_BREADCRUMBS}
            subtitle={GENERATOR_SUBTITLE}
            actions={
              <Link href="/dashboard/phishing/templates" className={buttonClasses('secondary')}>
                <ArrowLeft size={16} aria-hidden="true" />
                Powrót do szablonów
              </Link>
            }
          />
        )}
        {!statusResult.ok ? (
          <p role="alert" className="rounded-card border border-border bg-danger-soft p-4 text-sm text-danger">
            Nie udało się sprawdzić dostępności generatora. Spróbuj odświeżyć stronę za chwilę albo{' '}
            <Link href="/dashboard/phishing/templates" className="font-semibold underline">
              wróć do szablonów
            </Link>
            .
          </p>
        ) : !statusResult.data.enabled ? (
          <p role="note" className="rounded-card border border-border bg-paper p-4 text-sm text-muted">
            Generator szablonów ze zrzutu nie jest włączony. Możesz sklonować i dostosować jeden z{' '}
            <Link href="/dashboard/phishing/templates?typ=globalne" className="font-semibold text-accent-ink underline">
              gotowych szablonów
            </Link>
            .
          </p>
        ) : (
          <GenerateTemplateFlow status={statusResult.data} senderDomain={configResult.ok ? configResult.data.senderDomain : null} />
        )}
      </PageContainer>
    </AppShell>
  );
}
