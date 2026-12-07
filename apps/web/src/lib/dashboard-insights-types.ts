// Kontrakt GET /dashboard/insights?days=30|90|365 i GET /dashboard/risk-groups/people (D-239, dashboard etap B1) - ręczne odwzorowanie
// apps/api/src/dashboard/dto/dashboard-insights.dto.ts (ten sam dług co reszta typów dashboardu).
import type { SummaryPeriodDays } from './dashboard-summary-types';
import type { ReactionGroup } from './risk-group-reactions';

export type RiskGroupKind = 'FIRST_CLICK' | 'REPEAT_CLICK' | 'OVERDUE_TRAINING' | 'NEW_EMPLOYEES' | 'MANAGEMENT_NIS2';

/** Dlaczego grupy kierownictwa nie da się policzyć (D-241): brak ścieżki NIS2 dla zarządu albo brak oznaczonego kierownictwa. */
export type ManagementUnavailableReason = 'NO_BOARD_PATH' | 'NO_MANAGEMENT';

export interface RiskGroupRow {
  kind: RiskGroupKind;
  /** false = grupy nie da się policzyć (kierownictwo: brak ścieżki zarządu albo oznaczonego kierownictwa) - bez liczby. */
  available: boolean;
  /** Powód niedostępności (tylko MANAGEMENT_NIS2); null, gdy dostępna. */
  unavailableReason: ManagementUnavailableReason | null;
  /** 0 albo od `minCount`; 1-2 => null („mniej niż 3”); null także, gdy `available` = false. */
  count: number | null;
}

export interface RiskGroups {
  /** Mianownik pasków: konta organizacji bez operatorów platformy. */
  people: number;
  minCount: number;
  groups: RiskGroupRow[];
}

export interface CalendarDay {
  /** 'YYYY-MM-DD' w strefie organizacji. */
  date: string;
  /** NEUTRAL = wysłano do mniej niż `minCount` osób (bez informacji o kliknięciach). */
  sent: 'NEUTRAL' | 'NO_CLICKS' | 'CLICKS' | null;
  scheduled: boolean;
}

export interface NextCampaign {
  campaignId: string;
  name: string;
  sendAt: string;
  /** Do 3 nazw działów; `moreDepartments` - ile jeszcze; `withoutDepartment` - są odbiorcy bez działu. */
  departments: string[];
  moreDepartments: number;
  withoutDepartment: boolean;
  people: number;
}

export interface SimulationCalendar {
  /** 'YYYY-MM' w strefie organizacji. */
  month: string;
  /** 'YYYY-MM-DD' w strefie organizacji. */
  today: string;
  /** Kliknięcia dnia widoczne od tylu wiadomości wysłanych tego dnia. */
  minCount: number;
  days: CalendarDay[];
  nextCampaign: NextCampaign | null;
}

export type ReportCardStatus = 'TO_REVIEW' | 'THREAT' | 'SAFE';

/** Prawdziwe zgłoszenie (symulacje tylko w `total`) - bez działu, imion i e-maili. */
export interface RecentReport {
  id: string;
  /** null po retencji albo gdy pracownik nie podał tematu. */
  subject: string | null;
  contentPurged: boolean;
  createdAt: string;
  status: ReportCardStatus;
}

export interface TeamReports {
  /** Wszystkie zgłoszenia z okresu (prawdziwe i symulacje). */
  total: number;
  realThreats: number;
  awaitingReview: number;
  /** Do 4 najnowszych PRAWDZIWYCH zgłoszeń. */
  recent: RecentReport[];
  /**
   * Stan teraz, NIEZALEŻNY od okresu (D-280): nieocenione prawdziwe zgłoszenia i do 2 najdłużej czekających. Opcjonalne - starsze API
   * go nie zwraca (wtedy liczby z okresu).
   */
  toReviewNow?: { count: number; oldest: RecentReport[] };
}

/** Ile zgłoszeń czeka teraz na ocenę (licznik zakładki, „Czeka na Ciebie”). */
export const toReviewCount = (reports: TeamReports) => reports.toReviewNow?.count ?? reports.awaitingReview;

export interface DashboardInsights {
  periodDays: SummaryPeriodDays;
  /** Strefa organizacji (IANA). */
  timezone: string;
  /** Opóźnienie widoczności kliknięć i zgłoszeń w minutach (0 = bez opóźnienia). */
  visibilityDelayMinutes: number;
  riskGroups: RiskGroups;
  /** Grupy z włączoną i kompletną reakcją automatyczną (D-244) - znacznik „auto”. Opcjonalne: starsze API go nie zwraca. */
  riskGroupReactions?: ReactionGroup[];
  calendar: SimulationCalendar;
  reports: TeamReports;
}

export interface RiskGroupPerson {
  userId: string;
  name: string | null;
  /** Tylko gdy brak imienia i nazwiska. */
  email: string | null;
  departmentName: string | null;
}

export interface RiskGroupsPeople {
  /** MANAGEMENT_NIS2 tylko, gdy grupę da się policzyć. */
  groups: { kind: RiskGroupKind; total: number; people: RiskGroupPerson[] }[];
  limit: number;
}
