import { notFound } from 'next/navigation';
import Topbar from '@/components/Topbar';
import PageContainer from '@/components/ui/PageContainer';
import { parsePeriod } from '@/lib/dashboard-format';
import type { RiskOverview } from '@/lib/dashboard-types';
import type { DashboardSummary, KpiSeries } from '@/lib/dashboard-summary-types';
import type { DashboardInsights } from '@/lib/dashboard-insights-types';
import type { DashboardStanding } from '@/lib/dashboard-standing-types';
import type { DepartmentWithDifficulty, SimulationDifficulty } from '@/lib/simulation-difficulty';
import type { ReactionHistoryEntry, RiskGroupReactions } from '@/lib/risk-group-reactions';
import DashboardView from '../../dashboard/_components/DashboardView';

// Podgląd dashboardu administratora (D-238) bez backendu i logowania - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje
// tylko z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). `?data=small` - organizacja testowa (4 osoby, 1 kampania: prawie
// wszystko pod progami), domyślnie `demo` - dużo danych. Liczby są przykładowe. Tabela statusu pracowników pobiera dane sama - tu pokaże błąd.
const TODAY = '2026-12-01';
const MONTHS = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
const series = (values: (number | null)[], previous: number | null): KpiSeries => ({ value: values[values.length - 1], previous, series: values });

const DEMO: DashboardSummary = {
  periodDays: 90,
  people: 48,
  departmentsCount: 6,
  kpis: {
    mandatoryCompletion: series([61, 63, 64, 66, 68, 69, 71, 72, 74, 75, 76, 77, 78], 69),
    activeUsers: { ...series([33, 34, 35, 35, 36, 37, 38, 38, 39, 40, 40, 41, 41], 37), total: 48 },
    overdue: { ...series([9, 9, 8, 8, 8, 7, 7, 6, 6, 6, 5, 5, 5], 8), oldestDays: 12 },
    clickRate: { ...series([19.1, 18.4, null, 17.2, 16.1, 15.5, 15.0, 14.1, 13.8, 13.2, 12.9, 12.6, 12.4], 18.6), submitRate: 4.1 },
    reportRate: { ...series([24, 25, null, 27, 29, 30, 31, 33, 34, 35, 36, 37, 38], 27), target: 50 },
    medianReportMinutes: series([15, 14, null, 12, 11, 10, 10, 9, 8, 8, 7, 7, 6], 15),
  },
  trainingTrend: MONTHS.map((month, index) => ({ month, completionRate: [41, 44, 47, 50, 52, 55, 58, 61, 66, 70, 74, 78][index] })),
  phishingTrend: MONTHS.map((month, index) => ({
    month,
    clickRate: index < 2 ? null : [24, 23.1, 21.5, 20.2, 19.8, 18.1, 16.6, 15.2, 13.9, 12.4][index - 2],
    reportRate: index < 2 ? null : [14, 15.3, 17.8, 19, 20.5, 23.1, 26.4, 30.2, 34.8, 38][index - 2],
  })),
  modules: [
    // Jak w API: completionRate to liczby całkowite (Math.round), bez wyników quizów, czas od 3 ukończeń.
    { courseId: 'm1', title: 'Wyłudzone hasło', category: 'PHISHING', assigned: 48, completed: 44, completionRate: Math.round((44 / 48) * 100), medianMinutes: 7 },
    { courseId: 'm2', title: 'Fałszywy szef', category: 'SOCIAL_ENGINEERING', assigned: 48, completed: 40, completionRate: Math.round((40 / 48) * 100), medianMinutes: 8 },
    { courseId: 'm3', title: 'Łańcuszek', category: 'SOCIAL_ENGINEERING', assigned: 44, completed: 28, completionRate: Math.round((28 / 44) * 100), medianMinutes: 6 },
    { courseId: 'm4', title: 'Na skróty', category: 'GENERAL_AWARENESS', assigned: 38, completed: 14, completionRate: Math.round((14 / 38) * 100), medianMinutes: 9 },
  ],
  // Procent zaokrąglony do 10, bez liczby odpowiedzi (jak w API).
  hardestQuestion: { courseTitle: 'Na skróty', prompt: 'Dane klientów trafiły już do darmowego czatu AI. Co teraz?', correctRate: 40 },
  // Zgodnie z regułami API: liczba klikających wielokrotnie od 3; zaległe = osoby (4 osoby z 5 zaległymi przypisaniami, najstarsze
  // 12 dni => priorytet 2); LOW_REPORTING tylko poniżej 30% (tu 38% - brak); NO_RECENT_SIMULATION nie, bo wysyłki są w bieżącym miesiącu.
  recommendations: [
    { kind: 'REPEAT_CLICKERS', priority: 1, value: 3, detailValue: null },
    { kind: 'OVERDUE', priority: 2, value: 4, detailValue: 12 },
  ],
};

const SMALL: DashboardSummary = {
  periodDays: 90,
  people: 4,
  departmentsCount: 1,
  kpis: {
    mandatoryCompletion: series([null, null, null, null, null, null, null, null, null, null, 0, 25, 50], null),
    activeUsers: { ...series([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 2], 0), total: 4 },
    overdue: { ...series([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0), oldestDays: null },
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
const DIFFICULTY: Record<string, SimulationDifficulty> = { f: 'HARD', s: 'HARD', l: 'MEDIUM', z: 'VERY_HARD', h: 'MEDIUM', i: 'VERY_HARD', m: 'EASY' };
const DIFFICULTY_DEPARTMENTS: DepartmentWithDifficulty[] = [
  ['f', 'Finanse'],
  ['h', 'HR'],
  ['i', 'IT'],
  ['l', 'Logistyka'],
  ['m', 'Magazyn'],
  ['s', 'Sprzedaż'],
  ['z', 'Zarząd'],
].map(([id, name]) => ({ id, name, simulationDifficulty: DIFFICULTY[id] }));

const dept = (id: string, name: string, people: number, score: number, level: 'LOW' | 'MEDIUM' | 'HIGH', completionRate: number, clickRate: number | null, reportRate: number | null) => ({
  kind: 'DEPARTMENT' as const,
  departmentId: id,
  name,
  people,
  simulationDifficulty: DIFFICULTY[id],
  score,
  level,
  trainingScore: 100 - completionRate,
  phishingScore: clickRate === null ? null : Math.round(clickRate * 2),
  drivers: [],
  completionRate,
  clickRate,
  reportRate,
});

const history = (from: number, to: number) =>
  Array.from({ length: 330 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 0, 5 + index));
    const score = Math.round(from + ((to - from) * index) / 329 + (index % 9 === 0 ? 2 : 0));
    return { day: date.toISOString().slice(0, 10), score, trainingScore: score, phishingScore: null };
  });

const DEMO_RISK: RiskOverview = {
  organization: { people: 48, score: 46, level: 'MEDIUM', trainingScore: 32, phishingScore: 54, drivers: [], completionRate: 78, clickRate: 12.4, reportRate: 38 },
  departments: [
    dept('f', 'Finanse', 9, 71, 'HIGH', 72, 22.2, 31),
    dept('s', 'Sprzedaż', 12, 55, 'MEDIUM', 64, 16.7, 29),
    dept('l', 'Logistyka', 8, 41, 'MEDIUM', 81, 11, 42),
    dept('z', 'Zarząd', 5, 18, 'LOW', 100, null, null),
    dept('h', 'HR', 6, 16, 'LOW', 92, 6, 50),
    dept('i', 'IT', 8, 8, 'LOW', 95, 0, 75),
    // Wiersz zbiorczy - bez trudności („—”).
    { ...dept('o', 'Pozostałe działy (poniżej 5 osób)', 7, 30, 'MEDIUM', 50, null, null), kind: 'OTHER' as const, departmentId: null, simulationDifficulty: null },
  ],
  recommendations: [],
  history: history(63, 47),
  minDepartmentSize: 5,
  phishingWindowDays: 90,
};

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

// `?difficulty=open` - okno „Ustaw trudność symulacji” otwarte na starcie (D-242; zapis w podglądzie nie działa - brak backendu).
// `?reactions=open` - okno „Reakcje automatyczne” otwarte na starcie (D-244; zapis w podglądzie nie działa).
export default function DashboardHarnessPage({
  searchParams = {},
}: {
  searchParams?: { data?: string; days?: string; league?: string; difficulty?: string; reactions?: string };
}) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const small = searchParams.data === 'small';
  const days = parsePeriod(searchParams.days);
  return (
    <div data-theme="dark" className="min-h-dvh bg-paper text-ink">
      <Topbar userEmail="anna.kowalska@firma.pl" />
      <PageContainer size="full">
        <DashboardView
          summary={{ ...(small ? SMALL : DEMO), periodDays: days }}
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
          today={TODAY}
          todayLabel="1 grudnia 2026"
          departmentOptions={[]}
          difficultyPreview={{ departments: small ? [] : DIFFICULTY_DEPARTMENTS, open: searchParams.difficulty === 'open' }}
          reactionsPreview={{ ...REACTIONS_PREVIEW, open: searchParams.reactions === 'open' }}
        />
      </PageContainer>
    </div>
  );
}
