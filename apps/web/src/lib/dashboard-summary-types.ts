// Kontrakt GET /dashboard/summary?days=30|90|365 (D-238, dashboard etap A2) - ręczne odwzorowanie
// apps/api/src/dashboard/dto/dashboard-summary.dto.ts (ten sam dług co reszta typów dashboardu).
// Wszystkie liczby phishingu po progu prywatności (MIN_GROUP_SIZE = 3 dostarczone wiadomości w danym oknie): poniżej - null.

export type SummaryPeriodDays = 30 | 90 | 365;

/** Wartość KPI w wybranym okresie, wartość w poprzednim okresie tej samej długości i punkty mini wykresu (rosnąco w czasie, ostatni = bieżący). */
export interface KpiSeries {
  value: number | null;
  /** Stan na początek okresu; null = brak danych do porównania („brak porównania”, nie zmiana od zera - D-305). */
  previous: number | null;
  series: (number | null)[];
}

export interface DashboardSummary {
  periodDays: SummaryPeriodDays;
  /** Liczba kont w organizacji (bez operatorów platformy) i działów. */
  people: number;
  departmentsCount: number;
  kpis: {
    /** % ukończonych przypisań obowiązkowych (stan na koniec okresu / punktu). */
    mandatoryCompletion: KpiSeries;
    /** Osoby, które rozpoczęły albo ukończyły jakiekolwiek szkolenie; `total` = wszystkie konta. */
    activeUsers: KpiSeries & { total: number };
    /**
     * Nieukończone przypisania po terminie (wszystkie); `oldestDays` = ile dni po terminie jest najstarsze. `mandatory` - tylko
     * obowiązkowe: przypisania, osoby i najstarsze (to samo źródło co rekomendacja OVERDUE; kafelek pokazuje osoby, D-305).
     */
    overdue: KpiSeries & { oldestDays: number | null; mandatory: { count: number; people: number; oldestDays: number | null } };
    /** % dostarczonych symulacji z kliknięciem w okresie; `submitRate` - % z wpisanymi danymi. */
    clickRate: KpiSeries & { submitRate: number | null };
    /** % dostarczonych symulacji zgłoszonych; `target` - cel organizacji. */
    reportRate: KpiSeries & { target: number };
    /** Mediana minut od dostarczenia do zgłoszenia (null: mniej niż 3 zgłoszenia w okresie). */
    medianReportMinutes: KpiSeries;
  };
  /** 12 miesięcy kalendarzowych (UTC), ostatni = bieżący. */
  trainingTrend: { month: string; completionRate: number | null }[];
  phishingTrend: { month: string; clickRate: number | null; reportRate: number | null }[];
  /** Kursy z przypisaniami w organizacji (malejąco wg liczby przypisań). */
  modules: {
    courseId: string;
    title: string;
    category: string;
    assigned: number;
    completed: number;
    completionRate: number | null;
    /** Mediana minut od rozpoczęcia do ukończenia - null poniżej 3 ukończeń. Wyników quizów nie ma (D-238, ryzyko różnicowe). */
    medianMinutes: number | null;
  }[];
  /** Pytanie z najniższym % poprawnych odpowiedzi (min. 5 odpowiedzi; procent zaokrąglony do pełnych 10) albo null. */
  hardestQuestion: { courseTitle: string; prompt: string; correctRate: number } | null;
  /** Do 4, posortowane wg priorytetu (1 = najpilniejsze). Gdy nic do zrobienia - jedna pozycja ALL_GOOD. */
  recommendations: DashboardRecommendation[];
}

export type RecommendationKind =
  | 'REPEAT_CLICKERS'
  | 'OVERDUE'
  | 'NO_RECENT_SIMULATION'
  | 'LOW_REPORTING'
  | 'NO_MANDATORY_TRAINING'
  | 'LOW_COMPLETION'
  | 'ALL_GOOD';

export interface DashboardRecommendation {
  kind: RecommendationKind;
  priority: 1 | 2 | 3;
  /** Liczba, której dotyczy pozycja (osoby, przypisania, dni, procent) - do tekstu w UI. REPEAT_CLICKERS: null poniżej 3 osób. */
  value: number | null;
  /** Dodatkowa liczba do opisu (np. dni najstarszej zaległości). */
  detailValue: number | null;
}
