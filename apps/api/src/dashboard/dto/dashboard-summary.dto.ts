import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';

// Kontrakt GET /dashboard/summary?days=30|90|365 (dashboard etap A2). Ręcznie odwzorowany w
// apps/web/src/lib/dashboard-summary-types.ts - zmiana tutaj wymaga zmiany tam (ten sam dług co reszta typów dashboardu).
// Wszystkie liczby phishingu po progu prywatności (MIN_GROUP_SIZE = 3 dostarczone wiadomości w danym oknie): poniżej - null.

export const SUMMARY_PERIODS = [30, 90, 365] as const;
export type SummaryPeriodDays = (typeof SUMMARY_PERIODS)[number];
export const DEFAULT_SUMMARY_PERIOD: SummaryPeriodDays = 90;

export class DashboardSummaryQueryDto {
  // Biała lista okresów - każda inna wartość (np. 7) to 400 z ValidationPipe.
  @IsOptional()
  @Type(() => Number)
  @IsIn(SUMMARY_PERIODS)
  days?: SummaryPeriodDays;
}

/** Wartość KPI w wybranym okresie, wartość w poprzednim okresie tej samej długości i punkty mini wykresu (rosnąco w czasie, ostatni = bieżący). */
export interface KpiSeries {
  value: number | null;
  previous: number | null;
  series: (number | null)[];
}

export type RecommendationKind =
  | 'REPEAT_CLICKERS'
  | 'OVERDUE'
  | 'NO_RECENT_SIMULATION'
  | 'LOW_REPORTING'
  /** Od 3 osób, a nikt nie ma aktywnego obowiązkowego przypisania (ukończenie obowiązkowych = null). */
  | 'NO_MANDATORY_TRAINING'
  | 'LOW_COMPLETION'
  | 'ALL_GOOD';

export interface DashboardRecommendation {
  kind: RecommendationKind;
  priority: 1 | 2 | 3;
  /** Liczba, której dotyczy pozycja (osoby, przypisania, dni, procent) - do tekstu w UI. */
  value: number | null;
  /** Dodatkowa liczba do opisu (np. dni najstarszej zaległości). */
  detailValue: number | null;
}

export interface SummaryModuleRow {
  courseId: string;
  title: string;
  category: string;
  assigned: number;
  completed: number;
  completionRate: number | null;
  /**
   * Mediana minut od rozpoczęcia do ukończenia (od 3 ukończeń). Celowo BEZ średniego wyniku quizów (decyzja właściciela „Bez wyników
   * w modułach”, D-238): admin widzi imiennie, kto ukończył, więc ze zmiany średniej przed i po czyimś ukończeniu wyliczyłby jego wynik.
   */
  medianMinutes: number | null;
}

/** Najtrudniejsze pytanie: bez liczby odpowiedzi, procent poprawnych zaokrąglony do pełnych 10 (ryzyko różnicowe, D-238). */
export interface HardestQuestion {
  courseTitle: string;
  prompt: string;
  correctRate: number;
}

export class DashboardSummaryDto {
  periodDays!: SummaryPeriodDays;
  /** Liczba kont w organizacji (bez operatorów platformy) i działów. */
  people!: number;
  departmentsCount!: number;
  kpis!: {
    /** % ukończonych przypisań obowiązkowych (stan na koniec okresu / punktu). */
    mandatoryCompletion: KpiSeries;
    /** Osoby, które rozpoczęły albo ukończyły jakiekolwiek szkolenie; `total` = wszystkie konta. */
    activeUsers: KpiSeries & { total: number };
    /**
     * Nieukończone przypisania po terminie; `oldestDays` = ile dni po terminie jest najstarsze. `mandatory` - stan teraz tylko dla
     * OBOWIĄZKOWYCH (kafelek „Osoby z zaległym szkoleniem obowiązkowym”, D-280): liczba przypisań, osób (każda raz) i najstarsze - liczby
     * dla całej organizacji, jak `value`, ta sama populacja co rekomendacja OVERDUE.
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
  trainingTrend!: { month: string; completionRate: number | null }[];
  phishingTrend!: { month: string; clickRate: number | null; reportRate: number | null }[];
  /** Kursy z przypisaniami w organizacji (malejąco wg liczby przypisań). */
  modules!: SummaryModuleRow[];
  /** Pytanie z najniższym % poprawnych odpowiedzi (min. 5 odpowiedzi) albo null. */
  hardestQuestion!: HardestQuestion | null;
  /** Do 4, posortowane wg priorytetu (1 = najpilniejsze). Gdy nic do zrobienia - jedna pozycja ALL_GOOD. */
  recommendations!: DashboardRecommendation[];
}
