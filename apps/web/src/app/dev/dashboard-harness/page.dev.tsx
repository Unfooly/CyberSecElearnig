import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { parsePeriod } from '@/lib/dashboard-format';
import { parseTab } from '@/lib/dashboard-tabs';
import type { RiskOverview } from '@/lib/dashboard-types';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import { DEMO_DIFFICULTY, DEMO_MONTHS, DEMO_RISK, DEMO_SUMMARY, DEMO_TODAY, demoSeries } from '@/lib/dashboard-demo-data';
import type { DashboardInsights } from '@/lib/dashboard-insights-types';
import type { DashboardStanding } from '@/lib/dashboard-standing-types';
import type { Campaign } from '@/lib/phishing-types';
import type { DepartmentWithDifficulty } from '@/lib/simulation-difficulty';
import type { ReactionHistoryEntry, RiskGroupReactions } from '@/lib/risk-group-reactions';
import DashboardView from '../../dashboard/_components/DashboardView';

// Podgląd dashboardu administratora (D-238) bez backendu i logowania - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje
// tylko z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). `?data=small` - organizacja testowa (4 osoby, 1 kampania: prawie
// wszystko pod progami), domyślnie `demo` - dużo danych. Liczby są przykładowe. Tabela statusu pracowników pobiera dane sama - tu pokaże błąd.
// Organizacja demo - wspólne dane z podglądem na stronie głównej (lib/dashboard-demo-data.ts, D-257).
const TODAY = DEMO_TODAY;
const MONTHS = DEMO_MONTHS;
const series = demoSeries;
const DEMO = DEMO_SUMMARY;

const SMALL: DashboardSummary = {
  periodDays: 90,
  people: 4,
  departmentsCount: 1,
  kpis: {
    mandatoryCompletion: series([null, null, null, null, null, null, null, null, null, null, 0, 25, 50], null),
    activeUsers: { ...series([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 2], 0), total: 4 },
    overdue: { ...series([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0), oldestDays: null, mandatory: { count: 0, people: 0, oldestDays: null } },
    clickRate: { ...series(Array(13).fill(null), null), submitRate: null },
    reportRate: { ...series(Array(13).fill(null), null), target: 50 },
    medianReportMinutes: series(Array(13).fill(null), null),
  },
  trainingTrend: MONTHS.map((month, index) => ({ month, completionRate: index === 11 ? 50 : index === 10 ? 25 : null })),
  phishingTrend: MONTHS.map((month) => ({ month, clickRate: null, reportRate: null })),
  // 2 ukończenia - poniżej progu 3, więc bez czasu (jak w API).
  modules: [{ courseId: 'm1', title: 'Wyłudzone hasło', category: 'PHISHING', assigned: 4, completed: 2, completionRate: 50, medianMinutes: null }],
  hardestQuestion: null,
  recommendations: [
    { kind: 'NO_RECENT_SIMULATION', priority: 2, value: null, detailValue: null },
    { kind: 'LOW_COMPLETION', priority: 3, value: 50, detailValue: null },
  ],
};

// Trudność symulacji działów (D-242) jak na makiecie; Magazyn (2 osoby) jest poniżej progu tabeli, ale w oknie trudności - tak.
const DIFFICULTY = DEMO_DIFFICULTY;
const DIFFICULTY_DEPARTMENTS: DepartmentWithDifficulty[] = [
  ['f', 'Finanse'],
  ['h', 'HR'],
  ['i', 'IT'],
  ['l', 'Logistyka'],
  ['m', 'Magazyn'],
  ['s', 'Sprzedaż'],
  ['z', 'Zarząd'],
].map(([id, name]) => ({ id, name, simulationDifficulty: DIFFICULTY[id] }));

const SMALL_RISK: RiskOverview = {
  organization: { people: 4, score: 38, level: 'MEDIUM', trainingScore: 38, phishingScore: null, drivers: [], completionRate: 50, clickRate: null, reportRate: null },
  departments: [],
  recommendations: [],
  history: [{ day: '2026-11-30', score: 44, trainingScore: 44, phishingScore: null }],
  minDepartmentSize: 5,
  phishingWindowDays: 90,
};

// Karty B1 (D-239): grudzień 2026 w strefie organizacji; dziś 1 grudnia - wysyłka z kliknięciami dziś i kolejne zaplanowane dni.
const decemberDays = (marks: Record<number, { sent?: 'NEUTRAL' | 'NO_CLICKS' | 'CLICKS'; scheduled?: boolean }>) =>
  Array.from({ length: 31 }, (_, index) => ({
    date: `2026-12-${String(index + 1).padStart(2, '0')}`,
    sent: marks[index + 1]?.sent ?? null,
    scheduled: marks[index + 1]?.scheduled ?? false,
  }));

const DEMO_INSIGHTS: DashboardInsights = {
  periodDays: 90,
  timezone: 'Europe/Warsaw',
  visibilityDelayMinutes: 60,
  riskGroups: {
    people: 48,
    minCount: 3,
    groups: [
      { kind: 'FIRST_CLICK', available: true, unavailableReason: null, count: 6 },
      // 1-2 osoby - API zwraca null („mniej niż 3”).
      { kind: 'REPEAT_CLICK', available: true, unavailableReason: null, count: null },
      { kind: 'OVERDUE_TRAINING', available: true, unavailableReason: null, count: 5 },
      { kind: 'NEW_EMPLOYEES', available: true, unavailableReason: null, count: 4 },
      // Kierownictwo (D-241): 3 z 7 osób bez ukończonej ścieżki NIS2 dla zarządu (zgodnie z kartą zgodności).
      { kind: 'MANAGEMENT_NIS2', available: true, unavailableReason: null, count: 3 },
    ],
  },
  // Reakcje automatyczne (D-244): włączone i kompletne - znacznik „auto” (nowi pracownicy bez ścieżki - bez znacznika).
  riskGroupReactions: ['FIRST_CLICK', 'OVERDUE_TRAINING'],
  calendar: {
    month: '2026-12',
    today: TODAY,
    minCount: 3,
    // Dziś wysyłka już poszła (z kliknięciami); najbliższa zaplanowana - 4 grudnia (zgodnie z nextCampaign).
    days: decemberDays({ 1: { sent: 'CLICKS' }, 4: { scheduled: true }, 9: { scheduled: true }, 15: { scheduled: true }, 22: { scheduled: true } }),
    nextCampaign: {
      campaignId: 'c1',
      name: 'Faktura od kuriera',
      sendAt: '2026-12-04T08:00:00.000Z',
      departments: ['Finanse', 'Logistyka', 'Sprzedaż'],
      moreDepartments: 1,
      withoutDepartment: false,
      people: 19,
    },
  },
  reports: {
    total: 64,
    realThreats: 3,
    awaitingReview: 2,
    // Tylko prawdziwe zgłoszenia (symulacje są w liczbie „Wszystkie”); zgłoszenie po retencji (starsze niż 90 dni) nie mieści się w okresie 90 dni.
    recent: [
      { id: 'r1', subject: 'Zmiana numeru konta - pilne', contentPurged: false, createdAt: '2026-12-01T08:42:00.000Z', status: 'TO_REVIEW' },
      { id: 'r2', subject: 'Faktura VAT 11/2026 - korekta', contentPurged: false, createdAt: '2026-11-28T13:05:00.000Z', status: 'THREAT' },
      { id: 'r3', subject: 'Newsletter: zimowa promocja', contentPurged: false, createdAt: '2026-11-27T10:00:00.000Z', status: 'SAFE' },
      { id: 'r4', subject: null, contentPurged: false, createdAt: '2026-11-20T07:30:00.000Z', status: 'TO_REVIEW' },
    ],
    // Niezależnie od okresu (D-280): najdłużej czekające pierwsze.
    toReviewNow: {
      count: 2,
      oldest: [
        { id: 'r4', subject: null, contentPurged: false, createdAt: '2026-11-20T07:30:00.000Z', status: 'TO_REVIEW' },
        { id: 'r1', subject: 'Zmiana numeru konta - pilne', contentPurged: false, createdAt: '2026-12-01T08:42:00.000Z', status: 'TO_REVIEW' },
      ],
    },
  },
};

const SMALL_INSIGHTS: DashboardInsights = {
  periodDays: 90,
  timezone: 'Europe/Warsaw',
  visibilityDelayMinutes: 60,
  riskGroups: {
    people: 4,
    minCount: 3,
    groups: [
      { kind: 'FIRST_CLICK', available: true, unavailableReason: null, count: 0 },
      { kind: 'REPEAT_CLICK', available: true, unavailableReason: null, count: 0 },
      { kind: 'OVERDUE_TRAINING', available: true, unavailableReason: null, count: 0 },
      { kind: 'NEW_EMPLOYEES', available: true, unavailableReason: null, count: 4 },
      // Nowa organizacja: ścieżki NIS2 dla zarządu jeszcze nie wskazano (D-241) - wskazówka z odnośnikiem.
      { kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_BOARD_PATH', count: null },
    ],
  },
  riskGroupReactions: [],
  calendar: { month: '2026-12', today: TODAY, minCount: 3, days: decemberDays({}), nextCampaign: null },
  reports: { total: 0, realThreats: 0, awaitingReview: 0, recent: [], toReviewNow: { count: 0, oldest: [] } },
};

// Karty B2 (D-240): Q4 2026; liga po punktach na osobę (mniejszy dział może prowadzić), Zarząd i HR mają 5+ osób, Marketing (3) poza ligą.
const QUARTER = { label: 'Q4', year: 2026, from: '2026-09-30T22:00:00.000Z', to: '2026-12-31T23:00:00.000Z' };
const DEMO_STANDING: DashboardStanding = {
  timezone: 'Europe/Warsaw',
  league: {
    quarter: QUARTER,
    enabled: true,
    minDepartmentSize: 5,
    minDepartments: 2,
    departments: [
      { departmentId: 'i', name: 'IT', people: 8, pointsPerPerson: 142 },
      { departmentId: 'h', name: 'HR', people: 6, pointsPerPerson: 128 },
      { departmentId: 'z', name: 'Zarząd', people: 5, pointsPerPerson: 117 },
      { departmentId: 'l', name: 'Logistyka', people: 8, pointsPerPerson: 96 },
      { departmentId: 's', name: 'Sprzedaż', people: 12, pointsPerPerson: 71 },
      { departmentId: 'f', name: 'Finanse', people: 9, pointsPerPerson: 64 },
    ],
    totals: { achievements: 186, easterEggs: 23, streaks: null },
  },
  compliance: {
    scopePeople: 48,
    covered: 37,
    rate: 77,
    norms: (['NIS2', 'RODO', 'ISO27001', 'DORA', 'INTERNAL'] as const).map((code) => ({ code, rate: 77 })),
    management: { boardPath: { id: 'p3', name: 'NIS2 dla zarządu' }, people: 7, completed: 4 },
  },
};

const SMALL_STANDING: DashboardStanding = {
  timezone: 'Europe/Warsaw',
  league: { quarter: QUARTER, enabled: true, minDepartmentSize: 5, minDepartments: 2, departments: [], totals: { achievements: 2, easterEggs: 0, streaks: null } },
  compliance: {
    scopePeople: 4,
    covered: 2,
    rate: 50,
    norms: (['NIS2', 'RODO', 'ISO27001', 'DORA', 'INTERNAL'] as const).map((code) => ({ code, rate: 50 })),
    management: { boardPath: null, people: 0, completed: 0 },
  },
};

// Okno „Reakcje automatyczne” (D-244): pierwsze kliknięcie i zaległe włączone, nowi pracownicy - włączona, ale ścieżkę usunięto (wybierz ponownie).
const REACTIONS_PREVIEW: { data: RiskGroupReactions; history: ReactionHistoryEntry[] } = {
  data: {
    groups: [
      { group: 'FIRST_CLICK', enabled: true, courseId: 'c-links', pathId: null, needsTarget: false, updatedAt: '2026-11-30T09:12:00.000Z' },
      { group: 'REPEAT_CLICK', enabled: false, courseId: null, pathId: null, needsTarget: false, updatedAt: null },
      { group: 'OVERDUE_TRAINING', enabled: true, courseId: null, pathId: null, needsTarget: false, updatedAt: '2026-11-30T09:12:00.000Z' },
      { group: 'NEW_EMPLOYEES', enabled: true, courseId: null, pathId: null, needsTarget: true, updatedAt: '2026-11-28T14:40:00.000Z' },
    ],
    courses: [
      { id: 'c-links', title: 'Niebezpieczne linki', durationMinutes: 6 },
      { id: 'c-mail', title: 'Bezpieczna poczta', durationMinutes: 9 },
    ],
    paths: [
      { id: 'p-start', name: 'Start w firmie', courses: 3 },
      { id: 'p-empty', name: 'Szkic ścieżki', courses: 0 },
    ],
    courseDueDays: 14,
    personalResultsEnabled: true,
    remindersEnabled: true,
  },
  history: [
    {
      id: 'h2',
      actorEmail: 'anna.kowalska@firma.pl',
      group: 'OVERDUE_TRAINING',
      oldValue: null,
      newValue: { enabled: true, courseId: null, pathId: null },
      createdAt: '2026-11-30T09:12:00.000Z',
    },
    {
      id: 'h1',
      actorEmail: 'anna.kowalska@firma.pl',
      group: 'FIRST_CLICK',
      oldValue: null,
      newValue: { enabled: true, courseId: 'c-links', pathId: null },
      createdAt: '2026-11-30T09:11:00.000Z',
    },
  ],
};

// `?data=max` (B-215): najgorszy przypadek mieszczenia Przeglądu na jednym ekranie - wszystkie rodzaje rekomendacji, dwa zgłoszenia z długimi
// tematami i brak ścieżki zarządu w „Czeka na Ciebie”, długie nazwy działów i modułów, duże liczby w kafelkach.
const LONG = 'Pilne: zaktualizuj dane do przelewu dla kontrahenta przed końcem kwartału, inaczej płatność zostanie wstrzymana';
const MAX_SUMMARY: DashboardSummary = {
  ...DEMO,
  people: 4812,
  departmentsCount: 37,
  kpis: {
    ...DEMO.kpis,
    overdue: { ...DEMO.kpis.overdue, oldestDays: 412, mandatory: { count: 1287, people: 964, oldestDays: 412 } },
    medianReportMinutes: { ...DEMO.kpis.medianReportMinutes, value: 1438, previous: 95 },
  },
  modules: DEMO.modules.map((module, index) => ({ ...module, title: `${module.title}: wersja rozszerzona dla działów operacyjnych ${index + 1}` })),
  // API zwraca najwyżej 4 rekomendacje (MAX_RECOMMENDATIONS) - tu 4 z najdłuższymi opisami.
  recommendations: [
    { kind: 'REPEAT_CLICKERS', priority: 1, value: 38, detailValue: null },
    { kind: 'OVERDUE', priority: 2, value: 964, detailValue: 1287 },
    { kind: 'LOW_REPORTING', priority: 3, value: 12, detailValue: null },
    { kind: 'NO_MANDATORY_TRAINING', priority: 3, value: null, detailValue: null },
  ],
};
const MAX_RISK: RiskOverview = {
  ...DEMO_RISK,
  departments: DEMO_RISK.departments.map((row) => (row.kind === 'DEPARTMENT' ? { ...row, name: `${row.name}, obsługa klienta i rozliczenia regionu zachodniego` } : row)),
};
const MAX_INSIGHTS: DashboardInsights = {
  ...DEMO_INSIGHTS,
  reports: {
    ...DEMO_INSIGHTS.reports,
    toReviewNow: {
      count: 128,
      oldest: [
        { id: 'r9', subject: LONG, contentPurged: false, createdAt: '2026-09-02T07:30:00.000Z', status: 'TO_REVIEW' },
        { id: 'r8', subject: `${LONG} (przypomnienie)`, contentPurged: false, createdAt: '2026-09-03T07:30:00.000Z', status: 'TO_REVIEW' },
      ],
    },
  },
};

// Ostatnie kampanie (zakładka Symulacje, D-281): demo - trzy, mała organizacja - żadnej.
const demoCampaign = (id: string, name: string, status: Campaign['status'], windowStart: string, sent: number, total: number): Campaign => ({
  id,
  name,
  status,
  audienceType: 'ALL',
  templateName: 'Faktura do zapłaty',
  subject: 'Faktura',
  senderName: 'Księgowość',
  senderAddress: null,
  windowStart,
  windowEnd: windowStart,
  createdAt: windowStart,
  cancelledAt: null,
  completedAt: status === 'COMPLETED' ? windowStart : null,
  createdByEmail: 'anna.kowalska@firma.pl',
  counts: { total, pending: total - sent, sent, failed: 0, uncertain: 0 },
  failures: [],
});
const DEMO_CAMPAIGNS: Campaign[] = [
  demoCampaign('c3', 'Grudzień: paczka do odbioru', 'SCHEDULED', '2026-12-04T08:00:00.000Z', 0, 19),
  demoCampaign('c2', 'Grudzień: faktura od dostawcy', 'RUNNING', '2026-12-01T08:00:00.000Z', 31, 48),
  demoCampaign('c1', 'Listopad: reset hasła Microsoft 365', 'COMPLETED', '2026-11-12T09:00:00.000Z', 48, 48),
];

// `?difficulty=open` - okno „Ustaw trudność symulacji” otwarte na starcie (D-242; zapis w podglądzie nie działa - brak backendu).
// `?reactions=open` - okno „Reakcje automatyczne” otwarte na starcie (D-244; zapis w podglądzie nie działa).
export default function DashboardHarnessPage({
  searchParams = {},
}: {
  searchParams?: { data?: string; days?: string; widok?: string; league?: string; difficulty?: string; reactions?: string };
}) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const small = searchParams.data === 'small';
  const max = searchParams.data === 'max';
  const days = parsePeriod(searchParams.days);
  const tab = parseTab(searchParams.widok);
  return (
    <AppShell userEmail="anna.kowalska@firma.pl">
      <PageContainer size="full" tightBottom>
        <DashboardView
          summary={{ ...(small ? SMALL : max ? MAX_SUMMARY : DEMO), periodDays: days }}
          risk={small ? SMALL_RISK : max ? MAX_RISK : DEMO_RISK}
          insights={{ ...(small ? SMALL_INSIGHTS : max ? MAX_INSIGHTS : DEMO_INSIGHTS), periodDays: days }}
          // `?league=off` - ranking wyłączony w Ustawieniach (leaderboardEnabled = false). `max` - bez ścieżki zarządu (dodatkowa pozycja „Czeka”).
          standing={
            searchParams.league === 'off'
              ? { ...DEMO_STANDING, league: { ...DEMO_STANDING.league, enabled: false, departments: [] } }
              : small
                ? SMALL_STANDING
                : max
                  ? { ...DEMO_STANDING, compliance: { ...DEMO_STANDING.compliance, management: { boardPath: null, people: 0, completed: 0 } } }
                  : DEMO_STANDING
          }
          campaigns={small ? [] : DEMO_CAMPAIGNS}
          days={days}
          tab={tab}
          // Zakładki i okres w podglądzie gubią `?data=small` - do zrzutów wchodzi się wprost adresem.
          basePath="/dev/dashboard-harness"
          today={TODAY}
          todayLabel="1 grudnia 2026"
          departmentOptions={[]}
          difficultyPreview={{ departments: small ? [] : DIFFICULTY_DEPARTMENTS, open: searchParams.difficulty === 'open' }}
          reactionsPreview={{ ...REACTIONS_PREVIEW, open: searchParams.reactions === 'open' }}
        />
      </PageContainer>
    </AppShell>
  );
}
