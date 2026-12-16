import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import { HARNESS_ADMIN } from '../harness-org';
import PageContainer from '@/components/ui/PageContainer';
import { parsePeriod } from '@/lib/dashboard-format';
import type { RiskOverview } from '@/lib/dashboard-types';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import { DEMO_DIFFICULTY, DEMO_MONTHS, DEMO_RISK, DEMO_SUMMARY, DEMO_TODAY, demoSeries } from '@/lib/dashboard-demo-data';
import type { DashboardInsights } from '@/lib/dashboard-insights-types';
import type { DashboardStanding } from '@/lib/dashboard-standing-types';
import type { DepartmentWithDifficulty } from '@/lib/simulation-difficulty';
import type { ReactionHistoryEntry, RiskGroupReactions } from '@/lib/risk-group-reactions';
import DashboardView, { parseDashboardTab } from '../../dashboard/_components/DashboardView';

// Podgląd dashboardu administratora (D-238) bez backendu i logowania - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje
// tylko z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). `?data=small` - organizacja testowa (4 osoby, 1 kampania: prawie
// wszystko pod progami), domyślnie `demo` - dużo danych. Liczby są przykładowe. Tabela statusu pracowników pobiera dane sama - tu pokaże błąd.
// Organizacja demo - wspólne dane z podglądem na stronie głównej (lib/dashboard-demo-data.ts, D-257).
const TODAY = DEMO_TODAY;
const MONTHS = DEMO_MONTHS;
const series = demoSeries;
const DEMO = DEMO_SUMMARY;

const PHISHING_GAPS: DashboardSummary['phishingTrend'] = MONTHS.map((month, index) => ({
  month,
  clickRate: index === 8 ? 32.6 : index === 10 ? 17.5 : null,
  reportRate: index === 8 ? 14 : index === 10 ? 35 : null,
}));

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
    // Filtry listy (D-350): zagrożenia także spoza czterech najnowszych.
    recentToReview: [
      { id: 'r1', subject: 'Zmiana numeru konta - pilne', contentPurged: false, createdAt: '2026-12-01T08:42:00.000Z', status: 'TO_REVIEW' },
      { id: 'r4', subject: null, contentPurged: false, createdAt: '2026-11-20T07:30:00.000Z', status: 'TO_REVIEW' },
    ],
    recentThreats: [
      { id: 'r2', subject: 'Faktura VAT 11/2026 - korekta', contentPurged: false, createdAt: '2026-11-28T13:05:00.000Z', status: 'THREAT' },
      { id: 'r5', subject: 'Twoja paczka czeka na dopłatę', contentPurged: false, createdAt: '2026-10-19T09:20:00.000Z', status: 'THREAT' },
      { id: 'r6', subject: 'Aktywuj nowe hasło do poczty', contentPurged: false, createdAt: '2026-10-02T06:55:00.000Z', status: 'THREAT' },
    ],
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
  reports: { total: 0, realThreats: 0, awaitingReview: 0, recent: [] },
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
  },
  compliance: {
    scopePeople: 48,
    covered: 37,
    rate: 77,
    progress: { completed: 37, inProgress: 6, notStarted: 3, withoutMandatory: 2 },
    norms: (['NIS2', 'RODO', 'ISO27001', 'DORA', 'INTERNAL'] as const).map((code) => ({ code, rate: 77 })),
    management: { boardPath: { id: 'p3', name: 'NIS2 dla zarządu' }, people: 7, completed: 4 },
  },
};

const SMALL_STANDING: DashboardStanding = {
  timezone: 'Europe/Warsaw',
  league: { quarter: QUARTER, enabled: true, minDepartmentSize: 5, minDepartments: 2, departments: [] },
  compliance: {
    scopePeople: 4,
    covered: 2,
    rate: 50,
    progress: { completed: 2, inProgress: 1, notStarted: 1, withoutMandatory: 0 },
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
      actorEmail: HARNESS_ADMIN.email,
      group: 'OVERDUE_TRAINING',
      oldValue: null,
      newValue: { enabled: true, courseId: null, pathId: null },
      createdAt: '2026-11-30T09:12:00.000Z',
    },
    {
      id: 'h1',
      actorEmail: HARNESS_ADMIN.email,
      group: 'FIRST_CLICK',
      oldValue: null,
      newValue: { enabled: true, courseId: 'c-links', pathId: null },
      createdAt: '2026-11-30T09:11:00.000Z',
    },
  ],
};

// `?difficulty=open` - okno „Ustaw trudność symulacji” otwarte na starcie (D-242; zapis w podglądzie nie działa - brak backendu).
// `?reactions=open` - okno „Reakcje automatyczne” otwarte na starcie (D-244; zapis w podglądzie nie działa).
export default function DashboardHarnessPage({
  searchParams = {},
}: {
  searchParams?: { data?: string; days?: string; league?: string; difficulty?: string; reactions?: string; tab?: string; phishing?: string };
}) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const small = searchParams.data === 'small';
  const days = parsePeriod(searchParams.days);
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={HARNESS_ADMIN.nav} currentPath="/dashboard">
      <PageContainer size="full">
        <DashboardView
          // `?phishing=gaps` - wykres phishingu z miesiącami bez symulacji (4 miesiące, dwa puste - jak u młodej organizacji).
          summary={{ ...(small ? SMALL : DEMO), periodDays: days, ...(searchParams.phishing === 'gaps' ? { phishingTrend: PHISHING_GAPS } : {}) }}
          risk={small ? SMALL_RISK : DEMO_RISK}
          insights={{ ...(small ? SMALL_INSIGHTS : DEMO_INSIGHTS), periodDays: days }}
          // `?league=off` - ranking wyłączony w Ustawieniach (leaderboardEnabled = false).
          standing={
            searchParams.league === 'off'
              ? { ...DEMO_STANDING, league: { ...DEMO_STANDING.league, enabled: false, departments: [] } }
              : small
                ? SMALL_STANDING
                : DEMO_STANDING
          }
          days={days}
          // `?tab=aktywnosc|zgodnosc` - zakładka dashboardu (D-314); linki zakładek prowadzą do /dashboard, w podglądzie zmieniaj parametr.
          tab={parseDashboardTab(searchParams.tab)}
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
