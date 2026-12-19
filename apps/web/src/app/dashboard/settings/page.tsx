import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import type { PersonalResultsSettings, VisibilityAuditEntry } from '@/lib/phishing-types';
import { fetchOrganization } from '@/lib/organization';
import PendingHeader from '@/components/PendingHeader';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import SettingsClient from './SettingsClient';
import { isSsoStatus, type SsoStatus } from '@/lib/sso-status';
import { parseSection } from './sections';
import { isSettingsHistoryPage, type SettingsHistoryPage } from '@/lib/settings-history';

// Ustawienia organizacji v3 (ORG_ADMIN - middleware.ts + API; D-291). Sekcja w adresie: `?sekcja=organizacja|pracownicy|powiadomienia|bezpieczenstwo|
// prywatnosc|konto` (nieznana albo brak → organizacja). Działają także dla organizacji PENDING (API: /organization/* oznaczone
// @AllowPendingOrganization); sekcje zależne od ACTIVE pokazują wtedy wyjaśnienie zamiast przełączników.
export default async function SettingsPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const tokenPayload = decodeJwtPayload(accessToken);
  const userEmail = tokenPayload?.email ?? null;
  const initialSection = parseSection(searchParams?.sekcja);

  const result = await fetchOrganization(accessToken);
  if (!result.ok && result.status === 401) {
    redirect('/login');
  }

  // Organizacja PENDING: uproszczony nagłówek (pełny Topbar prowadziłby do stron zablokowanych przez API).
  const isPending = result.ok && result.data.status === 'PENDING_DOMAIN_VERIFICATION';

  // Ustawienia wyników osobowych, przypomnień i historia: tylko dla organizacji ACTIVE (API blokuje PENDING).
  const init = { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' as const };
  const [resultsSettings, resultsAudit, reminderSettings, settingsHistory, ssoStatus] =
    result.ok && !isPending
      ? await Promise.all([
          fetchJson<PersonalResultsSettings>(`${API_URL}/phishing/results/settings`, init),
          fetchJson<VisibilityAuditEntry[]>(`${API_URL}/phishing/results/settings/audit`, init),
          fetchJson<{ remindersEnabled: boolean }>(`${API_URL}/course-assignments/settings`, init),
          // Historia zmian ustawień (B-199, D-246); jej błąd ukrywa tylko tę listę.
          fetchJson<SettingsHistoryPage>(`${API_URL}/organization/settings/history`, init),
          // Logowanie kontem Microsoft (D-322); błąd pokazuje komunikat tylko w tej karcie.
          fetchJson<SsoStatus>(`${API_URL}/organization/sso`, init),
        ])
      : [null, null, null, null, null];

  const content = (
    // Wspólny kontener (B-190): przy lewej krawędzi jak reszta panelu (D-316, D-321), pełna szerokość (D-326); sekcje w siatce 4/12 + 8/12 (D-318).
    <PageContainer size="full">
      {result.ok ? (
        <SettingsClient
          organization={result.data}
          initialSection={initialSection}
          remindersEnabled={reminderSettings?.ok && typeof reminderSettings.data.remindersEnabled === 'boolean' ? reminderSettings.data.remindersEnabled : null}
          personalResults={resultsSettings?.ok ? { settings: resultsSettings.data, audit: resultsAudit?.ok ? resultsAudit.data : [] } : null}
          history={settingsHistory?.ok && isSettingsHistoryPage(settingsHistory.data) ? settingsHistory.data : null}
          sso={ssoStatus?.ok && isSsoStatus(ssoStatus.data) ? ssoStatus.data : null}
          userEmail={userEmail}
          userRole={tokenPayload?.role ?? null}
        />
      ) : (
        <>
          {/* Ten sam nagłówek co po wczytaniu (D-320) - przy błędzie nic nie „skacze”. */}
          <PageHeader large title="Ustawienia" subtitle="Zarządzanie kontem organizacji, domenami, integracjami i bezpieczeństwem." />
          <p role="alert" className="rounded-card border border-border bg-danger-soft p-4 text-sm text-danger">
            Nie udało się załadować ustawień. Spróbuj odświeżyć stronę za chwilę.
          </p>
        </>
      )}
    </PageContainer>
  );

  // Organizacja PENDING: bez paska bocznego i ramy - tylko uproszczony nagłówek (ciemny motyw daje app/dashboard/layout.tsx).
  return isPending ? (
    <div className="min-h-dvh bg-paper">
      <PendingHeader />
      {content}
    </div>
  ) : (
    <AppShell userEmail={userEmail}>{content}</AppShell>
  );
}
