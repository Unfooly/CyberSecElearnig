import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import { redirectIfPending } from '@/lib/organization';
import type { PhishingConfig } from '@/lib/phishing-types';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import NewTemplateFlow from '../_components/NewTemplateFlow';

// Nowy szablon od zera (D-354). ORG_ADMIN - middleware.ts /dashboard + apps/api RolesGuard (zapis: POST /phishing/templates).
export default async function NewTemplatePage() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;

  // Domena symulacji do podglądu pełnego adresu nadawcy; jej brak nie blokuje pisania szablonu.
  const configResult = await fetchJson<PhishingConfig>(`${API_URL}/phishing/config`, { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' });
  if (!configResult.ok && configResult.status === 401) {
    redirect('/login');
  }
  if (!configResult.ok && configResult.status === 403) {
    await redirectIfPending(accessToken);
  }

  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size="full">
        <NewTemplateFlow senderDomain={configResult.ok ? configResult.data.senderDomain : null} />
      </PageContainer>
    </AppShell>
  );
}
