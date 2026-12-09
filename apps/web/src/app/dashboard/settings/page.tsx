import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import type { PersonalResultsSettings, VisibilityAuditEntry } from '@/lib/phishing-types';
import { fetchOrganization } from '@/lib/organization';
import PendingHeader from '@/components/PendingHeader';
import AppShell from '@/components/shell/AppShell';
import PageHeader from '@/components/ui/PageHeader';
import PageContainer from '@/components/ui/PageContainer';
import PhishingResultsSettings from './PhishingResultsSettings';
import TrainingReminderSettings from './TrainingReminderSettings';
import OutlookAddinSettings from './OutlookAddinSettings';
import SettingsClient from './SettingsClient';
import SettingsHistory from './SettingsHistory';
import { isSettingsHistoryPage, type SettingsHistoryPage } from '@/lib/settings-history';

// Ustawienia organizacji (ORG_ADMIN - middleware.ts + API). Działają także dla
// organizacji PENDING (API: /organization/* oznaczone @AllowPendingOrganization).
export default async function SettingsPage() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;

  const result = await fetchOrganization(accessToken);
  if (!result.ok && result.status === 401) {
    redirect('/login');
  }

  // Organizacja PENDING: uproszczony nagłówek (pełny Topbar prowadziłby do stron zablokowanych przez API).
  const isPending = result.ok && result.data.status === 'PENDING_DOMAIN_VERIFICATION';

  // Ustawienia wyników osobowych symulacji: tylko dla organizacji ACTIVE (API blokuje PENDING).
  const init = { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' as const };
  const [resultsSettings, resultsAudit, reminderSettings, settingsHistory] =
    result.ok && !isPending
      ? await Promise.all([
          fetchJson<PersonalResultsSettings>(`${API_URL}/phishing/results/settings`, init),
          fetchJson<VisibilityAuditEntry[]>(`${API_URL}/phishing/results/settings/audit`, init),
          fetchJson<{ remindersEnabled: boolean }>(`${API_URL}/course-assignments/settings`, init),
          // Historia zmian ustawień (B-199, D-246); jej błąd ukrywa tylko tę kartę.
          fetchJson<SettingsHistoryPage>(`${API_URL}/organization/settings/history`, init),
        ])
      : [null, null, null, null];

  const content = (
    // Wspólny kontener (B-190): margines i szerokość jak w reszcie panelu.
    // Dwie kolumny od lg (makieta 09, D-263) - szerszy kontener niż dawna jedna kolumna 760 px.
    <PageContainer size={1280}>
      <PageHeader title="Ustawienia organizacji" />
      {result.ok ? (
        <>
          <SettingsClient organization={result.data}>
            {reminderSettings?.ok && <TrainingReminderSettings initialEnabled={reminderSettings.data.remindersEnabled} />}
            {resultsSettings?.ok && (
              <PhishingResultsSettings initial={resultsSettings.data} initialAudit={resultsAudit?.ok ? resultsAudit.data : []} />
            )}
            {/* Dodatek Outlook (D-285): po weryfikacji domeny (API nie wydaje tokenów organizacji PENDING). */}
            {!isPending && <OutlookAddinSettings initialAiEnabled={result.data.mailAnalysisAiEnabled === true} />}
          </SettingsClient>
          {settingsHistory?.ok && isSettingsHistoryPage(settingsHistory.data) && (
            // key = najnowszy wpis: po zapisie ustawienia (router.refresh) nowa pierwsza strona zastępuje stan karty (także dociągnięte starsze).
            <SettingsHistory key={settingsHistory.data.items[0]?.id ?? 'pusto'} initial={settingsHistory.data} timezone={result.data.timezone} />
          )}
        </>
      ) : (
        <p role="alert" className="rounded-card border border-border bg-danger-soft p-4 text-sm text-danger">
          Nie udało się załadować ustawień. Spróbuj odświeżyć stronę za chwilę.
        </p>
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
