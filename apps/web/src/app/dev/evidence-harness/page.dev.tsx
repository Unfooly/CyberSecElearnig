import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import { HARNESS_ADMIN } from '../harness-org';
import PageContainer from '@/components/ui/PageContainer';
import { parsePeriod } from '@/lib/dashboard-format';
import type { DashboardEvidence } from '@/lib/dashboard-standing-types';
import EvidenceView from '../../dashboard/_components/EvidenceView';

// Podgląd pakietu dowodów (D-240) bez backendu i logowania - WYŁĄCZNIE do zrzutów (plik `.dev.tsx` istnieje tylko z NEXT_PUBLIC_DEV_HARNESS=1,
// notFound() to druga linia obrony). `?data=empty` - organizacja bez danych (puste stany), domyślnie przykładowe dane (fikcyjne osoby).

const PEOPLE = ['Anna Kowalska', 'Piotr Nowak', 'Ewa Wiśniewska', 'Tomasz Wójcik', 'Katarzyna Kamińska', 'Marek Lewandowski', 'Agnieszka Zielińska', 'Paweł Szymański'];
const DEPARTMENTS = ['Finanse', 'Sprzedaż', 'IT', 'HR', null];
const COURSES = ['Wyłudzone hasło', 'Głos z helpdesku', 'Łańcuszek', 'Na skróty'];

const DEMO: DashboardEvidence = {
  organizationName: 'Przykładowa Firma Sp. z o.o.',
  timezone: 'Europe/Warsaw',
  generatedAt: '2026-12-01T09:30:00.000Z',
  periodDays: 365,
  from: '2025-12-01T09:30:00.000Z',
  visibilityDelayMinutes: 60,
  coverage: { scopePeople: 48, covered: 37, rate: 77 },
  completions: {
    rows: Array.from({ length: 14 }, (_, index) => ({
      name: index === 13 ? 'j.kowalczyk@firma-demo.test' : PEOPLE[index % PEOPLE.length],
      departmentName: DEPARTMENTS[index % DEPARTMENTS.length],
      courseTitle: COURSES[index % COURSES.length],
      completedAt: new Date(Date.UTC(2026, 10, 28 - index * 3, 10)).toISOString(),
    })),
    total: 14,
    truncated: false,
    limit: 5000,
  },
  campaigns: {
    minDelivered: 3,
    rows: [
      { campaignId: 'c3', name: 'Faktura od kuriera', windowStart: '2026-11-18T07:00:00.000Z', windowEnd: '2026-11-20T15:00:00.000Z', delivered: 46, clickRate: 10.9, submitRate: 4.3, reportRate: 41.3 },
      { campaignId: 'c2', name: 'Reset hasła do poczty', windowStart: '2026-09-08T07:00:00.000Z', windowEnd: '2026-09-09T15:00:00.000Z', delivered: 44, clickRate: 18.2, submitRate: 6.8, reportRate: 29.5 },
      { campaignId: 'c1', name: 'Test zarządu', windowStart: '2026-06-02T07:00:00.000Z', windowEnd: '2026-06-02T15:00:00.000Z', delivered: null, clickRate: null, submitRate: null, reportRate: null },
    ],
  },
  paths: [
    { pathId: 'p1', name: 'Start w firmie', enrolled: 12, certificatesValid: 9 },
    { pathId: 'p2', name: 'Podstawy cyberbezpieczeństwa', enrolled: 48, certificatesValid: 31 },
    { pathId: 'p3', name: 'NIS2 dla zarządu', enrolled: 5, certificatesValid: 3 },
  ],
  // Kierownictwo (D-241): ważny certyfikat, ukończona bez pobranego certyfikatu, brak ukończenia; e-mail zamiast brakującego imienia.
  management: {
    boardPath: { id: 'p3', name: 'NIS2 dla zarządu' },
    rows: [
      { name: 'Anna Kowalska', departmentName: 'Zarząd', certificateNumber: 'UNF-2026-7K3M9Q2X', completedAt: '2026-10-14T10:00:00.000Z' },
      { name: 'Ewa Wiśniewska', departmentName: 'Zarząd', certificateNumber: 'UNF-2026-B6NC4X9Z', completedAt: '2026-09-22T08:00:00.000Z' },
      { name: 'Marek Lewandowski', departmentName: 'Zarząd', certificateNumber: 'UNF-2026-H4PR8T2W', completedAt: '2026-11-03T12:00:00.000Z' },
      { name: 'Piotr Nowak', departmentName: 'Finanse', certificateNumber: null, completedAt: '2026-11-25T09:00:00.000Z' },
      { name: 'prezes@firma-demo.test', departmentName: null, certificateNumber: null, completedAt: null },
    ],
  },
};

const EMPTY: DashboardEvidence = {
  ...DEMO,
  visibilityDelayMinutes: 60,
  coverage: { scopePeople: 4, covered: 0, rate: 0 },
  completions: { rows: [], total: 0, truncated: false, limit: 5000 },
  campaigns: { minDelivered: 3, rows: [] },
  paths: [],
  management: { boardPath: null, rows: [] },
};

export default function EvidenceHarnessPage({ searchParams = {} }: { searchParams?: { data?: string; days?: string } }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const days = parsePeriod(searchParams.days, 365);
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={HARNESS_ADMIN.nav} currentPath="/dashboard/evidence">
      <PageContainer size={1280}>
        <EvidenceView evidence={{ ...(searchParams.data === 'empty' ? EMPTY : DEMO), periodDays: days }} />
      </PageContainer>
    </AppShell>
  );
}
