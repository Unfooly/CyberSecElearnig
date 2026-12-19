import { notFound } from 'next/navigation';
import { Role } from '@cyberszkolo/shared';
import AppShell from '@/components/shell/AppShell';
import { HARNESS_ADMIN, HARNESS_DOMAIN } from '../harness-org';
import PageContainer from '@/components/ui/PageContainer';
import type { OrganizationOverview } from '@/lib/organization';
import SettingsClient from '../../dashboard/settings/SettingsClient';
import { parseSection } from '../../dashboard/settings/sections';

// Podgląd ustawień organizacji v3 (D-291) bez backendu i logowania - WYŁĄCZNIE do zrzutów, axe i ręcznego przeglądu (plik `.dev.tsx` istnieje
// tylko z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). `?sekcja=` jak na prawdziwej stronie; `?dane=brak` - organizacja bez
// danych firmy; `?domena=dluga` - domena 60+ znaków; `?stan=pending` - organizacja przed weryfikacją domeny. Zapisy idą do /api i bez
// backendu kończą się błędem (widać komunikaty przy polach).
export default function SettingsHarnessPage({
  searchParams = {},
}: {
  searchParams?: { sekcja?: string; dane?: string; domena?: string; stan?: string };
}) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const pending = searchParams.stan === 'pending';
  const domainName = searchParams.domena === 'dluga' ? 'bardzo-dluga-nazwa-domeny-firmy-z-oddzialami-w-calej-polsce.firma-demo.test' : HARNESS_DOMAIN;
  const organization: OrganizationOverview = {
    id: 'o1',
    name: 'Firma Demo',
    status: pending ? 'PENDING_DOMAIN_VERIFICATION' : 'ACTIVE',
    selfJoinEnabled: false,
    leaderboardEnabled: true,
    mailAnalysisAiEnabled: false,
    timezone: 'Europe/Warsaw',
    billing:
      searchParams.dane === 'brak'
        ? null
        : { legalName: 'Firma Demo Spółka z ograniczoną odpowiedzialnością', taxId: '1234563218', addressLine: 'ul. Przykładowa 1', postalCode: '00-001', city: 'Warszawa', country: 'PL' },
    domain: {
      name: domainName,
      verified: !pending,
      verifiedAt: pending ? null : '2026-11-02T09:00:00.000Z',
      lastCheckedAt: null,
      txtRecord: { type: 'TXT', host: `_unfooly-verify.${domainName}`, value: 'unfooly-verify=abc' },
    },
  };
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={HARNESS_ADMIN.nav} currentPath="/dashboard/settings">
      <PageContainer size="full">
        <SettingsClient
          organization={organization}
          initialSection={parseSection(searchParams.sekcja)}
          userEmail={HARNESS_ADMIN.email}
          userRole={Role.ORG_ADMIN}
          remindersEnabled={pending ? null : true}
          // Karta „Logowanie kontem Microsoft” w zakładce „Bezpieczeństwo i integracje” (D-356) - stan przed podłączeniem.
          sso={pending ? null : { available: true, connected: false, requireSso: false, connectedAt: null }}
          personalResults={
            pending
              ? null
              : {
                  settings: { personalResultsEnabled: false, justification: null, changedByEmail: null, updatedAt: null },
                  audit: [
                    {
                      id: 'a1',
                      action: 'DISABLED',
                      justification: null,
                      campaignId: null,
                      filter: null,
                      rowCount: null,
                      actorEmail: HARNESS_ADMIN.email,
                      createdAt: '2026-11-20T13:05:00.000Z',
                    },
                  ],
                }
          }
          history={
            pending
              ? null
              : {
                  items: [
                    {
                      id: 'h1',
                      createdAt: '2026-12-01T09:30:00.000Z',
                      actorEmail: HARNESS_ADMIN.email,
                      kind: 'LEADERBOARD',
                      objectId: null,
                      objectLabel: null,
                      oldValue: { enabled: false },
                      newValue: { enabled: true },
                    },
                    {
                      id: 'h2',
                      createdAt: '2026-11-28T15:12:00.000Z',
                      actorEmail: HARNESS_ADMIN.email,
                      kind: 'TIMEZONE',
                      objectId: null,
                      objectLabel: null,
                      oldValue: { timezone: 'UTC' },
                      newValue: { timezone: 'Europe/Warsaw' },
                    },
                  ],
                  nextCursor: null,
                }
          }
        />
      </PageContainer>
    </AppShell>
  );
}
