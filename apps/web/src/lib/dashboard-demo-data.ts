import type { RiskOverview } from './dashboard-types';
import type { DashboardSummary, KpiSeries } from './dashboard-summary-types';
import type { SimulationDifficulty } from './simulation-difficulty';
import type { TeamReports } from './dashboard-insights-types';
import type { DepartmentLeague } from './dashboard-standing-types';

// Przykładowe dane dashboardu „organizacji demo” (48 osób, 6 działów) - WYŁĄCZNIE do podglądów: /dev/dashboard-harness (zrzuty bez
// backendu) i podgląd dashboardu na stronie głównej (D-257, PR 2). Liczby są zmyślone, ale spójne z regułami API (progi, zaokrąglenia).
export const DEMO_TODAY = '2026-12-01';
export const DEMO_MONTHS = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
export const demoSeries = (values: (number | null)[], previous: number | null): KpiSeries => ({ value: values[values.length - 1], previous, series: values });

export const DEMO_SUMMARY: DashboardSummary = {
  periodDays: 90,
  people: 48,
  departmentsCount: 6,
  kpis: {
    mandatoryCompletion: demoSeries([61, 63, 64, 66, 68, 69, 71, 72, 74, 75, 76, 77, 78], 69),
    activeUsers: { ...demoSeries([33, 34, 35, 35, 36, 37, 38, 38, 39, 40, 40, 41, 41], 37), total: 48 },
    overdue: { ...demoSeries([9, 9, 8, 8, 8, 7, 7, 6, 6, 6, 5, 5, 5], 8), oldestDays: 12, mandatory: { count: 5, people: 4, oldestDays: 12 } },
    clickRate: { ...demoSeries([19.1, 18.4, null, 17.2, 16.1, 15.5, 15.0, 14.1, 13.8, 13.2, 12.9, 12.6, 12.4], 18.6), submitRate: 4.1 },
    reportRate: { ...demoSeries([24, 25, null, 27, 29, 30, 31, 33, 34, 35, 36, 37, 38], 27), target: 50 },
    medianReportMinutes: demoSeries([15, 14, null, 12, 11, 10, 10, 9, 8, 8, 7, 7, 6], 15),
  },
  trainingTrend: DEMO_MONTHS.map((month, index) => ({ month, completionRate: [41, 44, 47, 50, 52, 55, 58, 61, 66, 70, 74, 78][index] })),
  phishingTrend: DEMO_MONTHS.map((month, index) => ({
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

// Trudność symulacji działów (D-242) jak na makiecie.
export const DEMO_DIFFICULTY: Record<string, SimulationDifficulty> = { f: 'HARD', s: 'HARD', l: 'MEDIUM', z: 'VERY_HARD', h: 'MEDIUM', i: 'VERY_HARD', m: 'EASY' };

const dept = (id: string, name: string, people: number, score: number, level: 'LOW' | 'MEDIUM' | 'HIGH', completionRate: number, clickRate: number | null, reportRate: number | null) => ({
  kind: 'DEPARTMENT' as const,
  departmentId: id,
  name,
  people,
  simulationDifficulty: DEMO_DIFFICULTY[id],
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

export const DEMO_RISK: RiskOverview = {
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

/** Liga działów organizacji demo (D-240): Q4 2026; punkty na osobę (mniejszy dział może prowadzić), Marketing (3 osoby) poza ligą. */
export const DEMO_LEAGUE: DepartmentLeague = {
  quarter: { label: 'Q4', year: 2026, from: '2026-09-30T22:00:00.000Z', to: '2026-12-31T23:00:00.000Z' },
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
};

/** Zgłoszenia od zespołu organizacji demo (karta Zgłoszenia, „Czeka na Ciebie”, licznik zakładki). */
export const DEMO_REPORTS: TeamReports = {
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
};
