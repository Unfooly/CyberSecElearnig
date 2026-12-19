import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import { HARNESS_ADMIN } from '../harness-org';
import PageContainer from '@/components/ui/PageContainer';
import type { Campaign, CampaignDraftListItem, CampaignListResult } from '@/lib/phishing-types';
import CampaignsList from '../../dashboard/phishing/campaigns/_components/CampaignsList';

// Podgląd listy kampanii (D-293) bez logowania i backendu - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje tylko
// z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). Dane przykładowe poniżej; `?zestaw=pusty` - organizacja bez kampanii.
// Parametry listy jak na /dashboard/phishing/campaigns (?status=&strona=&ile=).

const AS_OF = '2026-12-10T12:00:00.000Z';
const shown = (delivered: number, clicked: number, submitted: number, reported: number): CampaignListResult => ({
  minGroupSize: 3,
  dataAsOf: AS_OF,
  insufficientData: false,
  delivered,
  clicked,
  submitted,
  reported,
  clickRate: Math.round((clicked / delivered) * 1000) / 10,
  reportRate: Math.round((reported / delivered) * 1000) / 10,
});
const hidden: CampaignListResult = { minGroupSize: 3, dataAsOf: AS_OF, insufficientData: true, delivered: null, clicked: null, submitted: null, reported: null, clickRate: null, reportRate: null };

let next = 0;
function campaign(name: string, templateName: string, status: Campaign['status'], start: string, end: string, total: number, sent: number, results: CampaignListResult): Campaign {
  next += 1;
  return {
    id: `harness-${next}`,
    name,
    status,
    audienceType: 'ALL',
    templateName,
    subject: templateName,
    senderName: 'Dział IT',
    senderAddress: 'it@symulacje.example.test',
    windowStart: start,
    windowEnd: end,
    createdAt: start,
    cancelledAt: null,
    completedAt: status === 'COMPLETED' ? end : null,
    createdByEmail: HARNESS_ADMIN.email,
    counts: { total, pending: Math.max(0, total - sent), sent, failed: 0, uncertain: 0 },
    failures: [],
    results,
  };
}

const CAMPAIGNS: Campaign[] = [
  campaign('Paczka czeka na dopłatę – grudzień', 'Kurier – dopłata do przesyłki', 'SCHEDULED', '2026-12-15T08:00:00.000Z', '2026-12-17T15:00:00.000Z', 38, 0, hidden),
  campaign('Faktura do zapłaty – test zimowy', 'Faktura do zapłaty – przeterminowana', 'RUNNING', '2026-12-09T08:00:00.000Z', '2026-12-11T15:00:00.000Z', 40, 26, shown(26, 4, 1, 9)),
  campaign('testowa', 'Sklep – Flash Sale przed Świętami', 'COMPLETED', '2026-12-09T12:32:00.000Z', '2026-12-09T12:47:00.000Z', 2, 0, hidden),
  campaign('Reset hasła do poczty – test jesienny dla całej firmy, wszystkie działy i oddziały regionalne', 'Reset hasła do poczty firmowej', 'COMPLETED', '2026-11-16T08:00:00.000Z', '2026-11-19T15:00:00.000Z', 40, 40, shown(40, 7, 3, 13)),
  campaign('Zarząd prosi o pilny przelew', 'Dyrektor prosi o pilny przelew', 'CANCELLED', '2026-10-20T08:00:00.000Z', '2026-10-20T12:00:00.000Z', 12, 5, shown(5, 1, 0, 2)),
  campaign('Faktura do zapłaty – test wiosenny', 'Faktura do zapłaty – przeterminowana', 'COMPLETED', '2026-09-27T08:00:00.000Z', '2026-09-30T15:00:00.000Z', 40, 40, shown(40, 11, 5, 8)),
  campaign('Dział finansów – próba', 'Dyrektor prosi o pilny przelew', 'COMPLETED', '2026-09-20T08:33:00.000Z', '2026-09-20T08:43:00.000Z', 2, 2, hidden),
];

// Szkice (D-357): zakładka „Szkice” (`?status=szkice`) - pełny i ledwo zaczęty.
const DRAFTS: CampaignDraftListItem[] = [
  { id: 's1', name: 'Faktura do zapłaty – test zimowy', templateId: 't1', templateName: 'Faktura do zapłaty – przeterminowana', audienceType: 'DEPARTMENTS', departmentCount: 3, userCount: 0, windowStart: '2027-01-11T08:00:00.000Z', windowEnd: '2027-01-14T15:00:00.000Z', updatedAt: '2026-12-18T14:20:00.000Z' },
  { id: 's2', name: '', templateId: null, templateName: null, audienceType: 'ALL', departmentCount: 0, userCount: 0, windowStart: null, windowEnd: null, updatedAt: '2026-12-17T09:05:00.000Z' },
];

export default function CampaignsHarnessPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const campaigns = searchParams.zestaw === 'pusty' ? [] : CAMPAIGNS;
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={HARNESS_ADMIN.nav} currentPath="/dashboard/phishing/campaigns">
      <PageContainer size="full">
        <CampaignsList campaigns={campaigns} drafts={searchParams.zestaw === 'pusty' ? [] : DRAFTS} timezone="Europe/Warsaw" />
      </PageContainer>
    </AppShell>
  );
}
