import type { RiskOverview } from './dashboard-types';
import type { DashboardSummary, KpiSeries } from './dashboard-summary-types';
import type { SimulationDifficulty } from './simulation-difficulty';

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

/** Liczby zgłoszeń organizacji demo (kafelek „Zgłoszenia zespołu”, D-314) - te same co w podglądzie /dev/dashboard-harness. */
export const DEMO_REPORT_COUNTS = { total: 64, realThreats: 3, awaitingReview: 2 };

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
  // Jak w API (risk.service): na końcu dzisiejszy punkt z bieżącego wyniku - trend kończy się wynikiem z zegara (D-305).
  history: [...history(63, 47), { day: DEMO_TODAY, score: 46, trainingScore: 32, phishingScore: 54 }],
  minDepartmentSize: 5,
  phishingWindowDays: 90,
};
