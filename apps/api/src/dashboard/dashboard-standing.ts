// Czysta logika kart dashboardu etapu B2 (D-240): „Liga działów”, „Zgodność i audyt” i wiersze kampanii w pakiecie dowodów - bez bazy,
// z zamrożonym `now` w testach. StandingService tylko pobiera dane organizacji (runInOrgContext + filtr organizationId) i woła funkcje stąd.
//
// Liga działów (decyzja właściciela po security review): 100 punktów za każde szkolenie ukończone w kwartale, na osobę - BEZ premii za
// wynik 100% i BEZ punktów osiągnięć. Premia za wynik (albo osiągnięcie przyznawane za wynik) zmieniałaby średnią działu inaczej przy
// 100% niż przy słabszym wyniku, więc z różnicy przed i po czyimś ukończeniu dałoby się odczytać wynik tej osoby (ryzyko różnicowe, D-238).
// Działy mają różną liczebność, więc ranking jest po punktach NA OSOBĘ, a dział liczy się od 5 aktywnych osób (jak tabela działów, D-228).
// Kafelki organizacji („Osiągnięcia”, „Easter eggi”) też pomijają osiągnięcia zależne od wyniku (SCORE_BASED_ACHIEVEMENTS). Bez imion.
//
// Zgodność - zakres: konta ACTIVE bez operatorów platformy; „ma wymagane szkolenia” = co najmniej jedno aktywne obowiązkowe przypisanie
// i wszystkie aktywne obowiązkowe ukończone. Ten sam zakres dla każdej normy (wybór zakresu per norma - wkrótce).

import { ACHIEVEMENT_CODES } from '../gamification/gamification.constants';
import { MIN_GROUP_SIZE, rate } from '../phishing/results/results-aggregation';
import { zonedDateKey, zonedMonthStart } from '../common/zoned-day';
import type { BoardPathMember } from './board-path';
import { ManagementFacts, managementStatus } from './dashboard-insights';
import {
  ComplianceCoverage,
  ComplianceNormCode,
  DashboardComplianceDto,
  DepartmentLeagueDto,
  EvidenceCampaign,
  EvidenceManagementRow,
  LeagueDepartment,
  ManagementCoverage,
} from './dto/dashboard-standing.dto';

/** Dział w lidze od tylu AKTYWNYCH osób (jak tabela działów, D-228). */
export const LEAGUE_MIN_DEPARTMENT_SIZE = 5;
/** Ligę pokazujemy od tylu działów (jeden dział to nie ranking). */
export const LEAGUE_MIN_DEPARTMENTS = 2;
/** Punkty za jedno ukończone szkolenie (bez premii za wynik - decyzja właściciela, D-240). */
export const LEAGUE_POINTS_PER_COMPLETION = 100;
/**
 * Osiągnięcia zależne od wyniku albo jakości rozwiązania (warunki w gamification/achievements.ts) - poza kafelkami ligi (D-240):
 *  - FLAWLESS_CASE, FULL_TRANSCRIPT, ASK_IT_FIRST: wynik 100% w module 1 / 2 / 4 (`completionAchievements`, `score === 100`);
 *  - PERFECT_PITCH: wszystkie sygnały nagrania trafione bez fałszywych tapnięć (`module2Facts`);
 *  - DEAD_AIR: rozmowa na żywo zakończona dobrze, bez oddania informacji, w najwyżej 3 krokach (`module2Facts`) - też ocena przebiegu;
 *  - PERFECT_SCORE: stara, wycofana odznaka za 100% (sprzed D-111) - na wypadek starych wierszy.
 * Zostają: za ukończenie i postęp (FIRST_CASE_CLOSED, THREE_CASES, ALL_CASES) i easter eggi (CURIOUS_DETECTIVE, OFF_THE_RECORD).
 * Nowe osiągnięcie zależne od wyniku MUSI trafić na tę listę.
 */
export const SCORE_BASED_ACHIEVEMENTS: readonly string[] = [
  ACHIEVEMENT_CODES.FLAWLESS_CASE,
  ACHIEVEMENT_CODES.FULL_TRANSCRIPT,
  ACHIEVEMENT_CODES.ASK_IT_FIRST,
  ACHIEVEMENT_CODES.PERFECT_PITCH,
  ACHIEVEMENT_CODES.DEAD_AIR,
  'PERFECT_SCORE',
];
/** Kolejność kafelków norm na karcie. */
export const COMPLIANCE_NORMS: ComplianceNormCode[] = ['NIS2', 'RODO', 'ISO27001', 'DORA', 'INTERNAL'];
/** Najwyżej tyle wierszy ukończeń w pakiecie dowodów (dalej - „lista skrócona”). */
export const EVIDENCE_COMPLETIONS_LIMIT = 5000;
/** Wskaźniki kampanii w pakiecie od tylu dostarczonych wiadomości (próg wyników symulacji). */
export const EVIDENCE_MIN_DELIVERED = MIN_GROUP_SIZE;

// --- Kwartał w strefie organizacji -----------------------------------------------------------------------------------------------

/** Bieżący kwartał kalendarzowy chwili `now` w strefie: [from, to) jako momenty UTC, etykieta „Q1”-„Q4” i rok. */
export function quarterRange(now: Date, timeZone: string): { from: Date; to: Date; label: string; year: number } {
  const [year, month] = zonedDateKey(now, timeZone).split('-').map(Number);
  const offset = (month - 1) % 3;
  return {
    from: zonedMonthStart(now, timeZone, -offset),
    to: zonedMonthStart(now, timeZone, 3 - offset),
    label: `Q${Math.floor((month - 1) / 3) + 1}`,
    year,
  };
}

// --- Liga działów ----------------------------------------------------------------------------------------------------------------

export interface LeagueMember {
  id: string;
  departmentId: string | null;
}

export interface LeagueBadge {
  code: string;
  /** Tajne osiągnięcie (easter egg): `Badge.hidden` albo ranga SECRET. */
  secret: boolean;
}

/** Wynik `courseAssignment.groupBy({ by: ['userId'], _count: { _all: true } })` jako wejście `completions` ligi (B-227) - wspólne dla obu lig. */
export function leagueCompletions(groups: readonly { userId: string; _count: { _all: number } }[]): { userId: string; count: number }[] {
  return groups.map((group) => ({ userId: group.userId, count: group._count._all }));
}

export function buildLeague(input: {
  now: Date;
  timeZone: string;
  enabled: boolean;
  /** Konta ACTIVE bez operatorów platformy. */
  members: readonly LeagueMember[];
  departments: readonly { id: string; name: string }[];
  /**
   * Ukończenia w okresie (także zarchiwizowane po powtórce): wpis na osobę z liczbą ukończeń (`count`, z `groupBy` - B-227) albo jeden
   * wpis = jedno ukończenie (`count` pominięte = 1).
   */
  completions: readonly { userId: string; count?: number }[];
  /** Osiągnięcia zdobyte w kwartale (cała organizacja) - do kafelków, nie do punktów. */
  badges: readonly LeagueBadge[];
}): DepartmentLeagueDto {
  const quarter = quarterRange(input.now, input.timeZone);
  const counted = input.badges.filter((badge) => !SCORE_BASED_ACHIEVEMENTS.includes(badge.code));
  const totals = { achievements: counted.length, easterEggs: counted.filter((badge) => badge.secret).length, streaks: null };
  const base = {
    quarter: { label: quarter.label, year: quarter.year, from: quarter.from.toISOString(), to: quarter.to.toISOString() },
    enabled: input.enabled,
    minDepartmentSize: LEAGUE_MIN_DEPARTMENT_SIZE,
    minDepartments: LEAGUE_MIN_DEPARTMENTS,
    totals,
  };
  if (!input.enabled) return { ...base, departments: [] };

  const departmentOf = new Map<string, string>();
  const people = new Map<string, number>();
  for (const member of input.members) {
    if (!member.departmentId) continue;
    departmentOf.set(member.id, member.departmentId);
    people.set(member.departmentId, (people.get(member.departmentId) ?? 0) + 1);
  }
  const points = new Map<string, number>();
  for (const completion of input.completions) {
    const departmentId = departmentOf.get(completion.userId);
    if (departmentId) points.set(departmentId, (points.get(departmentId) ?? 0) + LEAGUE_POINTS_PER_COMPLETION * (completion.count ?? 1));
  }

  const rows: LeagueDepartment[] = input.departments
    .filter((department) => (people.get(department.id) ?? 0) >= LEAGUE_MIN_DEPARTMENT_SIZE)
    .map((department) => {
      const count = people.get(department.id) ?? 0;
      return { departmentId: department.id, name: department.name, people: count, pointsPerPerson: Math.round((points.get(department.id) ?? 0) / count) };
    })
    .sort((a, b) => b.pointsPerPerson - a.pointsPerPerson || a.name.localeCompare(b.name, 'pl'));
  return { ...base, departments: rows.length >= LEAGUE_MIN_DEPARTMENTS ? rows : [] };
}

// --- Zgodność ---------------------------------------------------------------------------------------------------------------------

export interface MandatoryAssignment {
  userId: string;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE';
}

/**
 * Pokrycie szkoleniami wymaganymi: `scope` - identyfikatory osób w zakresie, `assignments` - AKTYWNE obowiązkowe przypisania.
 * Procent zaokrąglony W DÓŁ - 100% tylko wtedy, gdy przeszkoleni są naprawdę wszyscy.
 */
export function complianceCoverage(scope: readonly string[], assignments: readonly MandatoryAssignment[]): ComplianceCoverage {
  const inScope = new Set(scope);
  const state = new Map<string, boolean>();
  for (const assignment of assignments) {
    if (!inScope.has(assignment.userId)) continue;
    state.set(assignment.userId, (state.get(assignment.userId) ?? true) && assignment.status === 'COMPLETED');
  }
  const covered = [...state.values()].filter(Boolean).length;
  return { scopePeople: inScope.size, covered, rate: inScope.size === 0 ? null : Math.floor((covered / inScope.size) * 100) };
}

// Linia kierownictwa obowiązkowa (bez domyślnej wartości): zapomniane przekazanie dałoby po cichu „brak ścieżki zarządu”.
export function buildCompliance(coverage: ComplianceCoverage, management: ManagementCoverage): DashboardComplianceDto {
  return { ...coverage, norms: COMPLIANCE_NORMS.map((code) => ({ code, rate: coverage.rate })), management };
}

/** Linia kierownictwa w panelu NIS2 (D-241): X z Y osób z kierownictwa z ukończoną ścieżką zarządu; bez ścieżki - X = 0. */
export function managementCoverage(boardPath: { id: string; name: string } | null, facts: ManagementFacts): ManagementCoverage {
  const status = managementStatus(facts);
  return { boardPath, people: status.people, completed: status.completed };
}

/** Wiersze pakietu dowodów: każda osoba z kierownictwa z numerem ważnego certyfikatu i datą ukończenia (albo brakiem). */
export function managementEvidenceRows(members: readonly BoardPathMember[]): EvidenceManagementRow[] {
  return members.map((member) => ({
    name: personName(member),
    departmentName: member.departmentName,
    certificateNumber: member.certificateNumber,
    completedAt: member.completedAt ? member.completedAt.toISOString() : null,
  }));
}

// --- Pakiet dowodów: kampanie ----------------------------------------------------------------------------------------------------

/** Liczby jednej kampanii policzone w bazie (StandingService, groupBy) - zdarzenia tylko sprzed `visibleUntil`. */
export interface CampaignCounts {
  delivered: number;
  clicked: number;
  submitted: number;
  reported: number;
}

/**
 * Wiersz kampanii: dostarczone i % kliknięć / wpisanych danych / zgłoszeń. Kampania bez żadnej dostarczonej wiadomości - pomijana (null).
 * Poniżej EVIDENCE_MIN_DELIVERED dostarczonych - bez liczby dostarczonych i bez wskaźników (wynik wskazałby osoby).
 */
export function campaignEvidence(campaign: { id: string; name: string; windowStart: Date; windowEnd: Date }, counts: CampaignCounts): EvidenceCampaign | null {
  if (counts.delivered === 0) return null;
  const base = { campaignId: campaign.id, name: campaign.name, windowStart: campaign.windowStart.toISOString(), windowEnd: campaign.windowEnd.toISOString() };
  if (counts.delivered < EVIDENCE_MIN_DELIVERED) return { ...base, delivered: null, clickRate: null, submitRate: null, reportRate: null };
  return {
    ...base,
    delivered: counts.delivered,
    clickRate: rate(counts.clicked, counts.delivered),
    submitRate: rate(counts.submitted, counts.delivered),
    reportRate: rate(counts.reported, counts.delivered),
  };
}

/** Imię i nazwisko; e-mail tylko, gdy ich brak (minimalizacja). */
export function personName(person: { email: string; firstName: string | null; lastName: string | null }): string {
  const name = [person.firstName, person.lastName].filter(Boolean).join(' ').trim();
  return name || person.email;
}
