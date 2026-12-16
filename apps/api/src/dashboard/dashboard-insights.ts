// Czysta logika kart dashboardu etapu B1 (GET /dashboard/insights, D-239) - bez bazy, z zamrożonym `now` w testach.
// InsightsService tylko pobiera dane organizacji (runInOrgContext + filtr organizationId) i woła funkcje stąd.
//
// Karty:
//  - „Grupy ryzyka”: liczba osób w grupie (agregat organizacji) - 0 albo od MIN_GROUP_COUNT, 1-2 => null („mniej niż 3 osoby”). Listy
//    osób tylko przez bramkę wyników osobowych (GET /dashboard/risk-groups/people, dziennik wglądów RISK_GROUPS) - ta sama funkcja
//    `riskGroupMembers` liczy członków grup w obu miejscach, a kliknięcia - ta sama podstawa co rekomendacja REPEAT_CLICKERS.
//    „Kierownictwo bez ścieżki NIS2” (D-241): konta ACTIVE z `isManagement` bez ukończonej ścieżki oznaczonej jako NIS2 dla zarządu -
//    `managementStatus` (fakty z `loadBoardPathStatus`, board-path.ts); bez ścieżki albo bez kierownictwa - wskazówka zamiast liczby.
//  - „Symulacje · <miesiąc>”: dni bieżącego miesiąca w strefie organizacji; kliknięcia danego dnia tylko od MIN_GROUP_SIZE wiadomości
//    wysłanych tego dnia (poniżej - „wysłana” bez informacji o kliknięciach); zaplanowane = niewysłane wiadomości aktywnych kampanii od dziś.
//  - „Zgłoszenia od zespołu”: liczby z okresu (wszystkie rodzaje) i 4 najnowsze PRAWDZIWE zgłoszenia: temat, czas, status - bez działu,
//    imion i e-maili; zgłoszenia symulacji tylko w liczbie wszystkich (temat i czas wskazałyby odbiorcę małej kampanii).
//
// Opóźnienie widoczności (jak wyniki kampanii i widok kierownika, RESULTS_CACHE_TTL_SECONDS, domyślnie 1 h): kliknięcia (grupy, kalendarz)
// i zgłoszenia liczą się dopiero `visibleUntil` = now − opóźnienie - administrator nie zobaczy zmiany tuż po czyimś kliknięciu/zgłoszeniu.

import { MIN_GROUP_SIZE } from '../phishing/results/results-aggregation';
import { zonedDateKey, zonedDayStart, zonedMonthStart } from '../common/zoned-day';
import { ClickFacts, clickedCampaignsByUser, DAY_MS, REPEAT_CLICKERS_WINDOW_DAYS } from './dashboard-summary';
import {
  CalendarDay,
  ManagementUnavailableReason,
  NextCampaign,
  RecentReport,
  ReportCardStatus,
  RiskGroupKind,
  RiskGroupsDto,
  SimulationCalendarDto,
} from './dto/dashboard-insights.dto';

/** Pierwsze kliknięcie: jedyna kliknięta kampania z 6 miesięcy została wysłana w ostatnich tylu dniach. */
export const FIRST_CLICK_WINDOW_DAYS = 90;
/** Okno historii kliknięć (to samo co rekomendacja REPEAT_CLICKERS w podsumowaniu). */
export const CLICK_HISTORY_DAYS = REPEAT_CLICKERS_WINDOW_DAYS;
/** Nowi pracownicy: aktywacja konta (potwierdzenie e-maila) w ostatnich tylu dniach. */
export const NEW_EMPLOYEE_DAYS = 30;
/** Liczba osób w grupie widoczna od tylu osób (0 też widoczne - „nikt” nikogo nie wskazuje); ten sam próg dla kliknięć dnia w kalendarzu. */
export const MIN_GROUP_COUNT = MIN_GROUP_SIZE;
/** Ile osób na grupę zwraca lista osób (wyniki osobowe). */
export const RISK_GROUP_PEOPLE_LIMIT = 50;
export const RISK_GROUPS_AUDIT_SCOPE = 'RISK_GROUPS' as const;
export const RECENT_REPORTS = 4;
/** Zgłoszenia do oceny w „Czeka na Ciebie” (D-280) - najdłużej czekające. */
export const WAITING_REPORTS = 2;
export const REPORT_SUBJECT_MAX_LENGTH = 120;
export const NEXT_CAMPAIGN_DEPARTMENTS = 3;

/** Kolejność grup na karcie. */
export const RISK_GROUP_ORDER: RiskGroupKind[] = ['FIRST_CLICK', 'REPEAT_CLICK', 'OVERDUE_TRAINING', 'NEW_EMPLOYEES', 'MANAGEMENT_NIS2'];
export type CountableGroup = Exclude<RiskGroupKind, 'MANAGEMENT_NIS2'>;
export const COUNTABLE_GROUPS: CountableGroup[] = ['FIRST_CLICK', 'REPEAT_CLICK', 'OVERDUE_TRAINING', 'NEW_EMPLOYEES'];

// --- Grupy ryzyka -------------------------------------------------------------------------------------------------------------

export interface GroupUser {
  id: string;
  status: 'ACTIVE' | 'INVITED';
  emailVerifiedAt: Date | null;
  createdAt: Date;
}

export interface GroupAssignment {
  userId: string;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE';
  dueDate: Date | null;
}

export interface GroupFacts {
  /** Konta organizacji bez operatorów platformy. */
  users: readonly GroupUser[];
  /** Odbiorcy symulacji z kliknięciem (okno po dacie wysyłki i opóźnienie liczy riskGroupMembers). */
  clicks: readonly ClickFacts[];
  /** AKTYWNE przypisania obowiązkowe (archivedAt = null). */
  assignments: readonly GroupAssignment[];
}

/**
 * Członkowie grup (identyfikatory osób z organizacji). Definicje (D-239):
 *  - REPEAT_CLICK: kliknięcie w co najmniej dwóch RÓŻNYCH kampaniach wysłanych w ostatnich 180 dniach - ta sama funkcja co rekomendacja
 *    REPEAT_CLICKERS (`clickedCampaignsByUser`);
 *  - FIRST_CLICK: dokładnie jedna kliknięta kampania w tych 180 dniach i została wysłana w ostatnich 90 dniach (grupy rozłączne);
 *  - OVERDUE_TRAINING: co najmniej jedno aktywne obowiązkowe przypisanie nieukończone po terminie (albo ze starym statusem OVERDUE);
 *  - NEW_EMPLOYEES: konto ACTIVE, aktywowane (emailVerifiedAt; bez niego createdAt) w ostatnich 30 dniach.
 * Kliknięcia po `visibleUntil` (opóźnienie widoczności) się nie liczą. Liczą się tylko osoby nadal w organizacji (`users`).
 */
export function riskGroupMembers(facts: GroupFacts, now: Date, visibleUntil: Date = now): Record<CountableGroup, Set<string>> {
  const known = new Set(facts.users.map((user) => user.id));
  const nowMs = now.getTime();
  const firstClickFrom = nowMs - FIRST_CLICK_WINDOW_DAYS * DAY_MS;

  const firstClick = new Set<string>();
  const repeatClick = new Set<string>();
  for (const [userId, campaigns] of clickedCampaignsByUser(facts.clicks, now, visibleUntil).byUser) {
    if (!known.has(userId)) continue;
    if (campaigns.size >= 2) repeatClick.add(userId);
    else if ([...campaigns.values()][0] > firstClickFrom) firstClick.add(userId);
  }

  const overdue = new Set<string>();
  for (const assignment of facts.assignments) {
    if (!known.has(assignment.userId) || assignment.status === 'COMPLETED') continue;
    if (assignment.status === 'OVERDUE' || (assignment.dueDate !== null && assignment.dueDate.getTime() < nowMs)) overdue.add(assignment.userId);
  }

  const newFrom = nowMs - NEW_EMPLOYEE_DAYS * DAY_MS;
  const newEmployees = new Set<string>();
  for (const user of facts.users) {
    if (user.status !== 'ACTIVE') continue;
    const activatedAt = (user.emailVerifiedAt ?? user.createdAt).getTime();
    if (activatedAt > newFrom && activatedAt <= nowMs) newEmployees.add(user.id);
  }

  return { FIRST_CLICK: firstClick, REPEAT_CLICK: repeatClick, OVERDUE_TRAINING: overdue, NEW_EMPLOYEES: newEmployees };
}

/** Liczba po progu: 0 i od MIN_GROUP_COUNT - liczba, 1-2 => null. */
export const thresholdCount = (count: number): number | null => (count === 0 || count >= MIN_GROUP_COUNT ? count : null);

// --- Kierownictwo i ścieżka NIS2 dla zarządu (D-241) ----------------------------------------------------------------------------

/** Kierownictwo (konta ACTIVE z `isManagement`, bez operatorów platformy) i czy ukończyło ścieżkę zarządu - z `loadBoardPathStatus`. */
export interface ManagementFacts {
  /** Organizacja wskazała ścieżkę NIS2 dla zarządu. */
  boardPathSet: boolean;
  members: readonly { userId: string; completed: boolean }[];
}

export interface ManagementStatus {
  /** Dlaczego grupy nie da się policzyć: najpierw brak ścieżki zarządu, potem brak oznaczonego kierownictwa; null = da się. */
  unavailableReason: ManagementUnavailableReason | null;
  /** Osoby z kierownictwa BEZ ukończonej ścieżki zarządu (puste, gdy ścieżki nie wskazano). */
  pending: Set<string>;
  people: number;
  completed: number;
}

export function managementStatus(facts: ManagementFacts): ManagementStatus {
  const people = facts.members.length;
  if (!facts.boardPathSet) return { unavailableReason: 'NO_BOARD_PATH', pending: new Set(), people, completed: 0 };
  const pending = new Set(facts.members.filter((member) => !member.completed).map((member) => member.userId));
  return { unavailableReason: people === 0 ? 'NO_MANAGEMENT' : null, pending, people, completed: people - pending.size };
}

// Fakty kierownictwa obowiązkowe (bez domyślnej wartości): zapomniane przekazanie dałoby po cichu „brak ścieżki zarządu”.
export function buildRiskGroups(people: number, facts: GroupFacts, now: Date, visibleUntil: Date, management: ManagementFacts): RiskGroupsDto {
  const members = riskGroupMembers(facts, now, visibleUntil);
  const board = managementStatus(management);
  return {
    people,
    minCount: MIN_GROUP_COUNT,
    groups: RISK_GROUP_ORDER.map((kind) => {
      if (kind !== 'MANAGEMENT_NIS2') return { kind, available: true, unavailableReason: null, count: thresholdCount(members[kind].size) };
      // Kierownictwo bez ukończonej ścieżki zarządu - ten sam próg co inne grupy; bez ścieżki albo bez kierownictwa - wskazówka, bez liczby.
      return board.unavailableReason
        ? { kind, available: false, unavailableReason: board.unavailableReason, count: null }
        : { kind, available: true, unavailableReason: null, count: thresholdCount(board.pending.size) };
    }),
  };
}

// --- Kalendarz symulacji ------------------------------------------------------------------------------------------------------

export interface CalendarSent {
  sentAt: Date;
  clickedAt: Date | null;
}

/** Odbiorca kampanii SCHEDULED/RUNNING (do dni zaplanowanych i najbliższej kampanii). */
export interface ActiveRecipient {
  campaignId: string;
  scheduledAt: Date;
  sentAt: Date | null;
  failedAt: Date | null;
  departmentName: string | null;
}

export interface ActiveCampaign {
  id: string;
  name: string;
  status: 'SCHEDULED' | 'RUNNING' | 'COMPLETED' | 'CANCELLED';
  windowStart: Date;
}

/** Strzałki kalendarza (D-350): najdalej tyle miesięcy wstecz i w przód od bieżącego miesiąca organizacji. */
export const CALENDAR_MONTHS_SPAN = 12;

/** Zakres miesiąca chwili `at` (bieżący: `now`) w strefie: [from, to) jako momenty UTC. */
export function calendarRange(at: Date, timeZone: string): { from: Date; to: Date } {
  return { from: zonedMonthStart(at, timeZone), to: zonedMonthStart(at, timeZone, 1) };
}

/** O ile miesięcy `month` ('YYYY-MM', sprawdzone w DTO) różni się od bieżącego miesiąca w strefie (ujemne = wstecz). */
export function calendarMonthOffset(month: string, now: Date, timeZone: string): number {
  const [year, monthNumber] = month.split('-').map(Number);
  const [currentYear, currentMonth] = zonedDateKey(now, timeZone).split('-').map(Number);
  return (year - currentYear) * 12 + (monthNumber - currentMonth);
}

const isPending = (recipient: ActiveRecipient) => recipient.sentAt === null && recipient.failedAt === null;

export function buildCalendar(input: {
  now: Date;
  timeZone: string;
  /** Miesiąc względem bieżącego (D-350): -1 = poprzedni, 1 = następny; domyślnie bieżący. */
  monthOffset?: number;
  /** Kliknięcia późniejsze niż ta chwila nie zmieniają koloru dnia (opóźnienie widoczności). */
  visibleUntil?: Date;
  /** Wiadomości wysłane w pokazywanym miesiącu (sentAt w calendarRange). */
  sent: readonly CalendarSent[];
  /** Aktywne (SCHEDULED/RUNNING) kampanie organizacji i wszyscy ich odbiorcy. */
  campaigns: readonly ActiveCampaign[];
  recipients: readonly ActiveRecipient[];
}): SimulationCalendarDto {
  const { now, timeZone } = input;
  const visibleUntil = input.visibleUntil ?? now;
  const { from, to } = calendarRange(zonedMonthStart(now, timeZone, input.monthOffset ?? 0), timeZone);
  // Zaplanowane pokazujemy od dzisiejszej północy w strefie organizacji (wcześniejsze niewysłane to zaległość kolejki, nie plan).
  const todayStart = zonedDayStart(now, timeZone);
  const scheduledFrom = todayStart > from ? todayStart : from;
  const month = zonedDateKey(from, timeZone).slice(0, 7);

  const [year, monthNumber] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const keys = Array.from({ length: daysInMonth }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`);

  const sentByDay = new Map<string, { delivered: number; clicked: number }>();
  for (const message of input.sent) {
    if (message.sentAt < from || message.sentAt >= to) continue;
    const key = zonedDateKey(message.sentAt, timeZone);
    const stats = sentByDay.get(key) ?? { delivered: 0, clicked: 0 };
    stats.delivered += 1;
    if (message.clickedAt !== null && message.clickedAt <= visibleUntil) stats.clicked += 1;
    sentByDay.set(key, stats);
  }

  const active = new Map(input.campaigns.filter((campaign) => campaign.status === 'SCHEDULED' || campaign.status === 'RUNNING').map((campaign) => [campaign.id, campaign]));
  const scheduledDays = new Set<string>();
  const recipientsByCampaign = new Map<string, ActiveRecipient[]>();
  const plannedInMonth = (at: Date) => at >= scheduledFrom && at < to;
  for (const recipient of input.recipients) {
    if (!active.has(recipient.campaignId)) continue;
    const list = recipientsByCampaign.get(recipient.campaignId) ?? [];
    list.push(recipient);
    recipientsByCampaign.set(recipient.campaignId, list);
    if (isPending(recipient) && plannedInMonth(recipient.scheduledAt)) scheduledDays.add(zonedDateKey(recipient.scheduledAt, timeZone));
  }
  // Kampania zaplanowana bez odbiorców w danych (np. jeszcze nie rozpisana) - dzień początku okna.
  for (const campaign of active.values()) {
    if (campaign.status === 'SCHEDULED' && !recipientsByCampaign.has(campaign.id) && plannedInMonth(campaign.windowStart)) {
      scheduledDays.add(zonedDateKey(campaign.windowStart, timeZone));
    }
  }

  const days: CalendarDay[] = keys.map((date) => {
    const stats = sentByDay.get(date);
    const sent: CalendarDay['sent'] = !stats ? null : stats.delivered < MIN_GROUP_COUNT ? 'NEUTRAL' : stats.clicked > 0 ? 'CLICKS' : 'NO_CLICKS';
    return { date, sent, scheduled: scheduledDays.has(date) };
  });

  return { month, today: zonedDateKey(now, timeZone), minCount: MIN_GROUP_COUNT, days, nextCampaign: nextCampaign(now, active, recipientsByCampaign) };
}

/** Kampania z najbliższą przyszłą wysyłką (niewysłany odbiorca z `scheduledAt` > now; bez odbiorców - początek okna w przyszłości). */
export function nextCampaign(now: Date, active: Map<string, ActiveCampaign>, recipientsByCampaign: Map<string, ActiveRecipient[]>): NextCampaign | null {
  let best: { campaign: ActiveCampaign; at: Date } | null = null;
  for (const campaign of active.values()) {
    const recipients = recipientsByCampaign.get(campaign.id) ?? [];
    const candidates =
      recipients.length > 0
        ? recipients.filter((recipient) => isPending(recipient) && recipient.scheduledAt > now).map((recipient) => recipient.scheduledAt)
        : campaign.status === 'SCHEDULED' && campaign.windowStart > now
          ? [campaign.windowStart]
          : [];
    for (const at of candidates) {
      if (!best || at < best.at || (at.getTime() === best.at.getTime() && campaign.id < best.campaign.id)) best = { campaign, at };
    }
  }
  if (!best) return null;
  const recipients = recipientsByCampaign.get(best.campaign.id) ?? [];
  const names = [...new Set(recipients.map((recipient) => recipient.departmentName).filter((name): name is string => !!name))].sort((a, b) => a.localeCompare(b, 'pl'));
  return {
    campaignId: best.campaign.id,
    name: best.campaign.name,
    sendAt: best.at.toISOString(),
    departments: names.slice(0, NEXT_CAMPAIGN_DEPARTMENTS),
    moreDepartments: Math.max(0, names.length - NEXT_CAMPAIGN_DEPARTMENTS),
    withoutDepartment: recipients.some((recipient) => !recipient.departmentName),
    people: recipients.length,
  };
}

// --- Zgłoszenia od zespołu ----------------------------------------------------------------------------------------------------

/** Prawdziwe zgłoszenie (kind REAL - filtr w zapytaniu). */
export interface ReportRow {
  id: string;
  status: 'NEW' | 'IN_REVIEW' | 'THREAT' | 'SAFE';
  subject: string | null;
  contentPurgedAt: Date | null;
  createdAt: Date;
}

export function reportStatus(status: ReportRow['status']): ReportCardStatus {
  if (status === 'THREAT') return 'THREAT';
  if (status === 'SAFE') return 'SAFE';
  return 'TO_REVIEW';
}

const truncate = (text: string) => (text.length > REPORT_SUBJECT_MAX_LENGTH ? `${text.slice(0, REPORT_SUBJECT_MAX_LENGTH - 1).trimEnd()}…` : text);

/** Zgłoszenie na kartę: temat (null po retencji albo gdy nie podany), czas, status - bez działu i danych zgłaszającego. */
export function toRecentReport(report: ReportRow): RecentReport {
  const subject = report.contentPurgedAt !== null ? null : report.subject;
  return {
    id: report.id,
    subject: subject === null || subject.trim() === '' ? null : truncate(subject.trim()),
    contentPurged: report.contentPurgedAt !== null,
    createdAt: report.createdAt.toISOString(),
    status: reportStatus(report.status),
  };
}

/** Najnowsze prawdziwe zgłoszenia (do RECENT_REPORTS). */
export function recentReports(reports: readonly ReportRow[]): RecentReport[] {
  return [...reports]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id))
    .slice(0, RECENT_REPORTS)
    .map(toRecentReport);
}
