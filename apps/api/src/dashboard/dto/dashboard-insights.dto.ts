import { Matches } from 'class-validator';
import type { SummaryPeriodDays } from './dashboard-summary.dto';

// Kontrakt GET /dashboard/insights?days=30|90|365 (dashboard etap B1, D-239) i GET /dashboard/risk-groups/people. Ręcznie odwzorowany
// w apps/web/src/lib/dashboard-insights-types.ts - zmiana tutaj wymaga zmiany tam (ten sam dług co reszta typów dashboardu).
// Walidacja `days` - ta sama klasa co podsumowanie (DashboardSummaryQueryDto, biała lista 30/90/365).

export type RiskGroupKind = 'FIRST_CLICK' | 'REPEAT_CLICK' | 'OVERDUE_TRAINING' | 'NEW_EMPLOYEES' | 'MANAGEMENT_NIS2';

/**
 * Dlaczego grupy „Kierownictwo bez ścieżki NIS2” nie da się policzyć (D-241): NO_BOARD_PATH - organizacja nie wskazała ścieżki NIS2 dla
 * zarządu (Przypisania); NO_MANAGEMENT - nikt (aktywny) nie jest oznaczony jako kierownictwo (Zespół). Najpierw ścieżka, potem kierownictwo.
 */
export type ManagementUnavailableReason = 'NO_BOARD_PATH' | 'NO_MANAGEMENT';

export interface RiskGroupRow {
  kind: RiskGroupKind;
  /** false = grupy nie da się policzyć (kierownictwo: brak ścieżki zarządu albo oznaczonego kierownictwa) - bez liczby. */
  available: boolean;
  /** Powód niedostępności (tylko MANAGEMENT_NIS2); null, gdy grupa jest dostępna. */
  unavailableReason: ManagementUnavailableReason | null;
  /** Liczba osób: 0 albo od MIN_GROUP_COUNT; 1-2 => null („mniej niż 3”); null także, gdy `available` = false. */
  count: number | null;
}

export interface RiskGroupsDto {
  /** Mianownik pasków: konta organizacji bez operatorów platformy (jak `people` w podsumowaniu). */
  people: number;
  /** Próg pokazania liczby (poniżej - null). */
  minCount: number;
  groups: RiskGroupRow[];
}

/**
 * Dzień miesiąca w kalendarzu symulacji (strefa organizacji). `sent`: null = nic nie wysłano; NEUTRAL = wysłano do mniej niż 3 osób (bez
 * informacji o kliknięciach - jedna osoba byłaby rozpoznawalna); NO_CLICKS / CLICKS = od 3 dostarczonych tego dnia.
 */
export interface CalendarDay {
  /** 'YYYY-MM-DD' w strefie organizacji. */
  date: string;
  sent: 'NEUTRAL' | 'NO_CLICKS' | 'CLICKS' | null;
  /** Są zaplanowane (jeszcze niewysłane) wiadomości aktywnej kampanii na ten dzień. */
  scheduled: boolean;
}

export interface NextCampaign {
  campaignId: string;
  name: string;
  /** Najbliższa zaplanowana wysyłka w przyszłości (ISO). */
  sendAt: string;
  /** Do 3 nazw działów z migawek odbiorców (alfabetycznie); `moreDepartments` - ile jeszcze. „Bez działu” = null w danych -> `withoutDepartment`. */
  departments: string[];
  moreDepartments: number;
  withoutDepartment: boolean;
  /** Liczba odbiorców kampanii. */
  people: number;
}

export interface SimulationCalendarDto {
  /** 'YYYY-MM' w strefie organizacji - w insights bieżący, w GET /dashboard/calendar wskazany. */
  month: string;
  /** 'YYYY-MM-DD' - dziś w strefie organizacji. */
  today: string;
  /** Kliknięcia dnia widoczne od tylu wiadomości wysłanych tego dnia (poniżej - NEUTRAL). */
  minCount: number;
  /** Wszystkie dni miesiąca, rosnąco. */
  days: CalendarDay[];
  nextCampaign: NextCampaign | null;
}

/** GET /dashboard/calendar?month=YYYY-MM (D-350) - strzałki miesięcy; zakres (12 miesięcy wstecz i w przód) sprawdza serwis. */
export class CalendarQueryDto {
  @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/, { message: 'Nieprawidłowy miesiąc (YYYY-MM).' })
  month!: string;
}

export type ReportCardStatus = 'TO_REVIEW' | 'THREAT' | 'SAFE';

/** Prawdziwe zgłoszenie (symulacje tylko w `total`) - bez działu, imion i e-maili. */
export interface RecentReport {
  id: string;
  /** Temat wpisany przez pracownika; null po retencji albo gdy go nie podał. */
  subject: string | null;
  /** Treść usunięta retencją (90 dni). */
  contentPurged: boolean;
  createdAt: string;
  status: ReportCardStatus;
}

export interface TeamReportsDto {
  /** Zgłoszenia (prawdziwe i symulacje) z wybranego okresu. */
  total: number;
  /** Prawdziwe zgłoszenia ocenione jako zagrożenie (w okresie). */
  realThreats: number;
  /** Prawdziwe zgłoszenia nowe albo w trakcie oceny (w okresie). */
  awaitingReview: number;
  /** Do 4 najnowszych PRAWDZIWYCH zgłoszeń z okresu. */
  recent: RecentReport[];
  /** Filtry listy (D-350): do 4 najnowszych nieocenionych i do 4 najnowszych zagrożeń z okresu - osobno, bo `recent` mogłoby ich nie mieć. */
  recentToReview: RecentReport[];
  recentThreats: RecentReport[];
  /**
   * Stan „teraz”, NIEZALEŻNY od okresu (D-280, „Czeka na Ciebie” i licznik przy zakładce): prawdziwe zgłoszenia nowe albo w trakcie
   * oceny, sprzed opóźnienia widoczności; `oldest` - do 2 najdłużej czekających (najstarsze pierwsze).
   */
  toReviewNow: { count: number; oldest: RecentReport[] };
}

export class DashboardInsightsDto {
  periodDays!: SummaryPeriodDays;
  /** Strefa organizacji (IANA) - web formatuje w niej daty zgłoszeń. */
  timezone!: string;
  /** Opóźnienie widoczności kliknięć i zgłoszeń w minutach (RESULTS_CACHE_TTL_SECONDS; 0 = bez opóźnienia). */
  visibilityDelayMinutes!: number;
  riskGroups!: RiskGroupsDto;
  /** Grupy z WŁĄCZONĄ i kompletną reakcją automatyczną (D-244) - znacznik „auto” na karcie; ustawienia: GET /dashboard/risk-groups/reactions. */
  riskGroupReactions!: ('FIRST_CLICK' | 'REPEAT_CLICK' | 'OVERDUE_TRAINING' | 'NEW_EMPLOYEES')[];
  calendar!: SimulationCalendarDto;
  reports!: TeamReportsDto;
}

/** Osoba w grupie ryzyka - WYŁĄCZNIE przy włączonych wynikach osobowych, każdy odczyt w dzienniku (zakres RISK_GROUPS). */
export interface RiskGroupPerson {
  userId: string;
  name: string | null;
  /** Tylko gdy brak imienia i nazwiska (minimalizacja danych). */
  email: string | null;
  departmentName: string | null;
}

export class RiskGroupsPeopleDto {
  /** Grupy w kolejności karty; MANAGEMENT_NIS2 tylko, gdy da się ją policzyć (ścieżka zarządu wskazana i kierownictwo oznaczone). */
  groups!: { kind: RiskGroupKind; total: number; people: RiskGroupPerson[] }[];
  /** Najwyżej tyle osób na grupę. */
  limit!: number;
}
