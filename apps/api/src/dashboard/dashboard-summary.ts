// Czysta logika podsumowania dashboardu (GET /dashboard/summary, dashboard etap A2) - bez bazy, z zamrożonym `now` w testach.
// DashboardService.getSummary tylko pobiera dane organizacji (runInOrgContext + filtr organizationId) i woła buildSummary.
//
// Okresy i serie:
//  - okres = (now − days, now], poprzedni okres = ta sama długość tuż przed nim;
//  - mini wykres ma SERIES_POINTS[days] punktów, które dzielą okres na równe pod-okna (30 dni → 6 × 5 dni, 90 → 13 × ~7 dni,
//    365 → 12 × ~30,4 dnia); dla KPI „stanu” (ukończenie, aktywni, zaległe) punkt to stan na koniec pod-okna (ostatni = now = value),
//    dla KPI „wskaźnika” (phishing) punkt to wskaźnik z wiadomości wysłanych w tym pod-oknie (null poniżej progu).
//
// Prywatność: tylko agregaty organizacji. Liczby phishingu pod progiem MIN_GROUP_SIZE dostarczonych wiadomości w danym oknie
// (results-aggregation) są null; rekomendacje nie zawierają nazwisk ani działów; najtrudniejsze pytanie - tylko treść pytania
// (pole `prompt` sklasyfikowane jako `client` w FIELD_CLASSIFICATION), tytuł kursu i procent zaokrąglony do 10, bez liczby odpowiedzi;
// moduły bez wyników quizów (ryzyko różnicowe - decyzja właściciela „Bez wyników w modułach”).

import { FIELD_CLASSIFICATION, FieldClassification, localizeContent, withLegacyIds } from '@cyberszkolo/content';
import { Prisma } from '@prisma/client';
import { readProgress } from '../courses/progress';
import { isDelivered, MIN_GROUP_SIZE, rate } from '../phishing/results/results-aggregation';
import { buildMonthlyTrend } from './dashboard-metrics';
import {
  DashboardRecommendation,
  DashboardSummaryDto,
  HardestQuestion,
  KpiSeries,
  RecommendationKind,
  SummaryModuleRow,
  SummaryPeriodDays,
} from './dto/dashboard-summary.dto';

export const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** Liczba punktów mini wykresu dla okresu. */
export const SERIES_POINTS: Record<SummaryPeriodDays, number> = { 30: 6, 90: 13, 365: 12 };
/** Cel organizacji dla % zgłoszeń (na razie stały). */
export const REPORT_RATE_TARGET = 50;
/** Mediana czasu do zgłoszenia dopiero od tylu zgłoszeń w oknie. */
export const MIN_REPORTS_FOR_MEDIAN = 3;
/** Najtrudniejsze pytanie dopiero od tylu odpowiedzi na blok. */
export const MIN_ANSWERS_FOR_HARDEST = 5;
/** Ile kandydatów na najtrudniejsze pytanie sprawdzamy (treść ładowana tylko dla nich). */
export const HARDEST_CANDIDATES = 5;
export const PROMPT_MAX_LENGTH = 200;
export const TREND_MONTHS = 12;

// Progi rekomendacji.
export const REPEAT_CLICKERS_WINDOW_DAYS = 180;
export const NO_SIMULATION_DAYS = 60;
export const LOW_REPORTING_BELOW = 30;
export const LOW_COMPLETION_BELOW = 70;
export const OVERDUE_URGENT_PEOPLE = 5;
export const OVERDUE_URGENT_DAYS = 14;
export const MAX_RECOMMENDATIONS = 4;
/** Kolejność ważności przy równym priorytecie. */
const KIND_ORDER: RecommendationKind[] = [
  'REPEAT_CLICKERS',
  'OVERDUE',
  'NO_RECENT_SIMULATION',
  'LOW_REPORTING',
  'NO_MANDATORY_TRAINING',
  'LOW_COMPLETION',
  'ALL_GOOD',
];

export interface SummaryAssignment {
  userId: string;
  courseId: string;
  mandatory: boolean;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE';
  createdAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
  dueDate: Date | null;
  archivedAt: Date | null;
}

export interface SummaryRecipient {
  campaignId: string;
  /** Tylko do policzenia osób klikających wielokrotnie (liczba, nigdy identyfikator w odpowiedzi). */
  userId: string | null;
  sentAt: Date | null;
  clickedAt: Date | null;
  submittedAt: Date | null;
  reportedAt: Date | null;
}

export interface SummaryCourse {
  id: string;
  title: string;
  category: string;
}

export interface SummaryInput {
  now: Date;
  days: SummaryPeriodDays;
  people: number;
  departmentsCount: number;
  /** Wszystkie przypisania organizacji (także zarchiwizowane restartem - historia). */
  assignments: SummaryAssignment[];
  /** Odbiorcy z wysyłką albo zgłoszeniem od `summaryDataSince`. */
  recipients: SummaryRecipient[];
  /** Ostatnia wysyłka symulacji w organizacji (cała historia); null = nigdy. */
  lastSentAt: Date | null;
  courses: SummaryCourse[];
  /** Zmierzone czasy nauki per kurs (learningMinutesByCourse); brak = moduły bez typowego czasu. */
  learningMinutes?: ReadonlyMap<string, readonly number[]>;
  hardestQuestion: HardestQuestion | null;
  /**
   * Kliknięcia późniejsze nie liczą się do REPEAT_CLICKERS (opóźnienie widoczności RESULTS_CACHE_TTL_SECONDS, D-239 5a - ta sama liczba
   * co karta grup ryzyka). Pozostałe KPI phishingu bez opóźnienia (D-238). Brak = now.
   */
  clicksVisibleUntil?: Date;
}

interface Window {
  /** Wyłącznie (from, to]. */
  from: number;
  to: number;
}

const inWindow = (date: Date | null, window: Window): date is Date => date !== null && date.getTime() > window.from && date.getTime() <= window.to;

function percentage(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** Mediana (średnia dwóch środkowych przy parzystej liczbie); null dla pustej listy. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Najwcześniejsza chwila, od której potrzebujemy odbiorców symulacji (poprzedni okres, 12 miesięcy trendu, okno klikających). */
export function summaryDataSince(now: Date, days: SummaryPeriodDays): Date {
  const previousStart = now.getTime() - 2 * days * DAY_MS;
  const trendStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (TREND_MONTHS - 1), 1);
  const clickersStart = now.getTime() - REPEAT_CLICKERS_WINDOW_DAYS * DAY_MS;
  return new Date(Math.min(previousStart, trendStart, clickersStart));
}

/** Pod-okna mini wykresu: równe części okresu (now − days, now], rosnąco; ostatnie kończy się dokładnie w `now`. */
export function seriesWindows(now: Date, days: SummaryPeriodDays): Window[] {
  const points = SERIES_POINTS[days];
  const end = now.getTime();
  const start = end - days * DAY_MS;
  const step = (days * DAY_MS) / points;
  return Array.from({ length: points }, (_, index) => ({
    from: Math.round(start + index * step),
    to: index === points - 1 ? end : Math.round(start + (index + 1) * step),
  }));
}

// --- KPI stanu (szkolenia) ---------------------------------------------------------------------------------------------------

/**
 * % ukończonych obowiązkowych na chwilę `t`: przypisania istniejące w `t` (utworzone do `t` i NIE zarchiwizowane do `t`, jak
 * `wasOverdueAt`). Dla `t = now` to te same aktywne przypisania co /dashboard/overview, wskaźniki ryzyka i CSV - restart kursu
 * (archiwizacja ukończonego + nowe przypisanie) liczy się od razu jako nieukończone.
 */
export function mandatoryCompletionAt(assignments: readonly SummaryAssignment[], t: number): number | null {
  let total = 0;
  let completed = 0;
  for (const assignment of assignments) {
    if (!assignment.mandatory || assignment.createdAt.getTime() > t) continue;
    if (assignment.archivedAt !== null && assignment.archivedAt.getTime() <= t) continue;
    total += 1;
    if (assignment.completedAt && assignment.completedAt.getTime() <= t) completed += 1;
  }
  return percentage(completed, total);
}

/** Czy w chwili `t` istniało jakiekolwiek przypisanie (utworzone do `t`, niezarchiwizowane przed `t`) - są dane do porównania. */
export function hasAssignmentsAt(assignments: readonly SummaryAssignment[], t: number): boolean {
  return assignments.some(
    (assignment) => assignment.createdAt.getTime() <= t && (assignment.archivedAt === null || assignment.archivedAt.getTime() > t),
  );
}

/** Osoby, które do chwili `t` rozpoczęły albo ukończyły jakiekolwiek szkolenie. */
export function activeUsersAt(assignments: readonly SummaryAssignment[], t: number): number {
  const users = new Set<string>();
  for (const assignment of assignments) {
    const started = assignment.startedAt !== null && assignment.startedAt.getTime() <= t;
    const completed = assignment.completedAt !== null && assignment.completedAt.getTime() <= t;
    if (started || completed) users.add(assignment.userId);
  }
  return users.size;
}

/**
 * Zaległe TERAZ - dokładnie ta sama definicja co `overdueCount` w GET /dashboard/overview: aktywne (niezarchiwizowane),
 * status OVERDUE albo nieukończone z terminem w przeszłości.
 */
export function isOverdueNow(assignment: SummaryAssignment, now: number): boolean {
  if (assignment.archivedAt !== null) return false;
  if (assignment.status === 'OVERDUE') return true;
  return assignment.status !== 'COMPLETED' && assignment.dueDate !== null && assignment.dueDate.getTime() < now;
}

/**
 * Zaległe w chwili `t` z przeszłości (przybliżenie - status z przeszłości nie jest zapisywany): istniało (utworzone do `t`, nie
 * zarchiwizowane przed `t`), termin minął przed `t`, a ukończenia do `t` nie było.
 */
export function wasOverdueAt(assignment: SummaryAssignment, t: number): boolean {
  if (assignment.createdAt.getTime() > t) return false;
  if (assignment.archivedAt !== null && assignment.archivedAt.getTime() <= t) return false;
  if (assignment.dueDate === null || assignment.dueDate.getTime() >= t) return false;
  if (assignment.completedAt !== null) return assignment.completedAt.getTime() > t;
  // Ukończone bez daty ukończenia (stare dane) - nie wiemy kiedy, nie liczymy jako zaległe.
  return assignment.status !== 'COMPLETED';
}

/** Ile pełnych dni po terminie jest najstarsze z podanych zaległych przypisań (null bez terminu / bez zaległych). */
export function oldestOverdueDays(overdue: readonly SummaryAssignment[], now: number): number | null {
  const dueDates = overdue.map((assignment) => assignment.dueDate).filter((date): date is Date => date !== null);
  if (dueDates.length === 0) return null;
  const oldest = Math.min(...dueDates.map((date) => date.getTime()));
  return Math.max(0, Math.floor((now - oldest) / DAY_MS));
}

// --- KPI wskaźników (phishing) ----------------------------------------------------------------------------------------------

export interface PhishingWindowRates {
  delivered: number;
  clickRate: number | null;
  submitRate: number | null;
  reportRate: number | null;
}

/** Wskaźniki z dostarczonych wiadomości WYSŁANYCH w oknie; poniżej MIN_GROUP_SIZE dostarczonych - wszystkie null. */
export function phishingRates(recipients: readonly SummaryRecipient[], window: Window): PhishingWindowRates {
  let delivered = 0;
  let clicked = 0;
  let submitted = 0;
  let reported = 0;
  for (const recipient of recipients) {
    if (!isDelivered(recipient) || !inWindow(recipient.sentAt, window)) continue;
    delivered += 1;
    if (recipient.clickedAt !== null) clicked += 1;
    if (recipient.submittedAt !== null) submitted += 1;
    if (recipient.reportedAt !== null) reported += 1;
  }
  if (delivered < MIN_GROUP_SIZE) return { delivered, clickRate: null, submitRate: null, reportRate: null };
  return { delivered, clickRate: rate(clicked, delivered), submitRate: rate(submitted, delivered), reportRate: rate(reported, delivered) };
}

/** Mediana minut od wysyłki do zgłoszenia dla zgłoszeń ZROBIONYCH w oknie; null przy mniej niż MIN_REPORTS_FOR_MEDIAN. */
export function medianReportMinutes(recipients: readonly SummaryRecipient[], window: Window): number | null {
  const minutes: number[] = [];
  for (const recipient of recipients) {
    if (recipient.sentAt === null || !isDelivered(recipient) || !inWindow(recipient.reportedAt, window)) continue;
    minutes.push(Math.max(0, (recipient.reportedAt.getTime() - recipient.sentAt.getTime()) / MINUTE_MS));
  }
  if (minutes.length < MIN_REPORTS_FOR_MEDIAN) return null;
  return Math.round(median(minutes) as number);
}

/** 12 miesięcy kalendarzowych (UTC, bieżący do `now`): % kliknęło / % zgłosiło z wiadomości wysłanych w miesiącu. */
export function phishingTrend(recipients: readonly SummaryRecipient[], now: Date, months = TREND_MONTHS): DashboardSummaryDto['phishingTrend'] {
  const points: DashboardSummaryDto['phishingTrend'] = [];
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1);
    const monthEnd = offset === 0 ? now.getTime() : Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset + 1, 1) - 1;
    const rates = phishingRates(recipients, { from: monthStart - 1, to: monthEnd });
    const start = new Date(monthStart);
    points.push({
      month: `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, '0')}`,
      clickRate: rates.clickRate,
      reportRate: rates.reportRate,
    });
  }
  return points;
}

/**
 * Osoby, które kliknęły w co najmniej dwóch RÓŻNYCH kampaniach wysłanych w ostatnich REPEAT_CLICKERS_WINDOW_DAYS dniach - tylko
 * liczba. `delivered` - dostarczone w tym oknie (próg MIN_GROUP_SIZE dla rekomendacji). Kliknięcia po `clickedUntil` (opóźnienie
 * widoczności, D-239 5a) się nie liczą.
 */
export function repeatClickers(recipients: readonly SummaryRecipient[], now: Date, clickedUntil?: Date): { count: number; delivered: number } {
  const { byUser, delivered } = clickedCampaignsByUser(recipients, now, clickedUntil);
  const count = [...byUser.values()].filter((campaigns) => campaigns.size >= 2).length;
  return { count, delivered };
}

export type ClickFacts = Pick<SummaryRecipient, 'campaignId' | 'userId' | 'sentAt' | 'clickedAt' | 'reportedAt'>;

/**
 * WSPÓLNA podstawa „powtórnego kliknięcia” (rekomendacja REPEAT_CLICKERS) i grup ryzyka (D-239): dla każdej osoby kliknięte kampanie
 * (kampania -> data wysyłki w ms) z wiadomości dostarczonych i WYSŁANYCH w ostatnich REPEAT_CLICKERS_WINDOW_DAYS dniach. `delivered` -
 * dostarczone w tym oknie. `clickedUntil` (opcjonalnie) - kliknięcia późniejsze się nie liczą (opóźnienie widoczności grup).
 */
export function clickedCampaignsByUser(
  recipients: readonly ClickFacts[],
  now: Date,
  clickedUntil?: Date,
): { byUser: Map<string, Map<string, number>>; delivered: number } {
  const window = { from: now.getTime() - REPEAT_CLICKERS_WINDOW_DAYS * DAY_MS, to: now.getTime() };
  const byUser = new Map<string, Map<string, number>>();
  let delivered = 0;
  for (const recipient of recipients) {
    if (!isDelivered(recipient) || !inWindow(recipient.sentAt, window)) continue;
    delivered += 1;
    if (recipient.clickedAt === null || recipient.userId === null) continue;
    if (clickedUntil && recipient.clickedAt > clickedUntil) continue;
    const campaigns = byUser.get(recipient.userId) ?? new Map<string, number>();
    campaigns.set(recipient.campaignId, Math.max(campaigns.get(recipient.campaignId) ?? 0, recipient.sentAt.getTime()));
    byUser.set(recipient.userId, campaigns);
  }
  return { byUser, delivered };
}

// --- Moduły i najtrudniejsze pytanie ----------------------------------------------------------------------------------------

/**
 * Przerwa między kolejnymi krokami modułu dłuższa niż tyle minut to pauza (wyjście z modułu, przerwa na kawę, powrót następnego dnia),
 * nie nauka - nie liczy się do czasu. Najdłuższe bloki (film, rozmowa) trwają kilka minut, więc 30 min nie ucina prawdziwej nauki.
 */
export const ACTIVE_GAP_LIMIT_MINUTES = 30;
/** Typowy czas modułu pokazujemy z dokładnością do tylu minut (prywatność - patrz moduleRows). */
export const MODULE_TIME_STEP_MINUTES = 5;

/** Ukończone (albo nie) przypisanie z postępem - podstawa „typowego czasu” modułu. */
export interface LearningTimeRow {
  courseId: string;
  status: string;
  startedAt: Date | null;
  completedAt: Date | null;
  progress: Prisma.JsonValue | null;
}

/**
 * Aktywny czas nauki w minutach (poprawka „1440 min”): suma odstępów między kolejnymi chwilami pracy - start, ukończenie każdego bloku
 * (`answeredAt` w postępie), ukończenie modułu - z pominięciem przerw dłuższych niż ACTIVE_GAP_LIMIT_MINUTES. Wcześniej liczyliśmy
 * `completedAt − startedAt`, czyli czas od otwarcia do ukończenia: kto zaczął w poniedziałek i skończył w środę, „uczył się” 2880 min.
 * null = brak pomiaru: przypisanie nieukończone, bez startu, bez znaczników bloków albo z samymi długimi przerwami (np. wszystkie bloki
 * z tą samą chwilą - postęp zapisany hurtem, jak w starych danych demo).
 */
export function activeLearningMinutes(row: LearningTimeRow): number | null {
  if (row.status !== 'COMPLETED' || row.startedAt === null || row.completedAt === null) return null;
  const start = row.startedAt.getTime();
  const end = row.completedAt.getTime();
  if (!(end >= start)) return null;
  const blockTimes = Object.values(readProgress(row.progress).blocks)
    .filter((entry) => entry && entry.done === true && typeof entry.answeredAt === 'string')
    .map((entry) => Date.parse(entry.answeredAt))
    .filter((time) => Number.isFinite(time) && time >= start && time <= end);
  if (blockTimes.length === 0) return null;
  const moments = [start, ...blockTimes.sort((a, b) => a - b), end];
  let activeMs = 0;
  for (let index = 1; index < moments.length; index += 1) {
    const gap = moments[index] - moments[index - 1];
    if (gap <= ACTIVE_GAP_LIMIT_MINUTES * MINUTE_MS) activeMs += gap;
  }
  return activeMs > 0 ? activeMs / MINUTE_MS : null;
}

/** Zmierzone czasy nauki (minuty) per kurs - tylko przypisania z pomiarem (activeLearningMinutes ≠ null). */
export function learningMinutesByCourse(rows: readonly LearningTimeRow[]): Map<string, number[]> {
  const byCourse = new Map<string, number[]>();
  for (const row of rows) {
    const minutes = activeLearningMinutes(row);
    if (minutes === null) continue;
    const list = byCourse.get(row.courseId) ?? [];
    list.push(minutes);
    byCourse.set(row.courseId, list);
  }
  return byCourse;
}

/**
 * Kursy z co najmniej jednym AKTYWNYM przypisaniem (malejąco wg liczby przypisań, potem tytuł). `learningMinutes` - zmierzone czasy nauki
 * per kurs (learningMinutesByCourse); kurs bez wpisu nie ma typowego czasu.
 */
export function moduleRows(
  assignments: readonly SummaryAssignment[],
  courses: readonly SummaryCourse[],
  learningMinutes: ReadonlyMap<string, readonly number[]> = new Map(),
): SummaryModuleRow[] {
  const byCourse = new Map<string, SummaryAssignment[]>();
  for (const assignment of assignments) {
    if (assignment.archivedAt !== null) continue;
    const list = byCourse.get(assignment.courseId) ?? [];
    list.push(assignment);
    byCourse.set(assignment.courseId, list);
  }
  const rows: SummaryModuleRow[] = [];
  for (const course of courses) {
    const list = byCourse.get(course.id);
    if (!list || list.length === 0) continue;
    const completed = list.filter((assignment) => assignment.status === 'COMPLETED');
    const minutes = learningMinutes.get(course.id) ?? [];
    // Czas dopiero od MIN_GROUP_SIZE zmierzonych ukończeń (D-238) - przy jednej-dwóch osobach to byłby czas konkretnego człowieka.
    // Średniego wyniku quizów celowo NIE liczymy (decyzja właściciela „Bez wyników w modułach”): admin widzi imiennie, kto ukończył,
    // więc z różnicy średniej przed i po czyimś ukończeniu wyliczyłby wynik tej osoby.
    const medianMinutes = minutes.length >= MIN_GROUP_SIZE ? median(minutes) : null;
    rows.push({
      courseId: course.id,
      title: course.title,
      category: course.category,
      assigned: list.length,
      completed: completed.length,
      completionRate: percentage(completed.length, list.length),
      // Zaokrąglenie do 5 min (najmniej 5): z różnicy median przed i po czyimś ukończeniu (admin widzi imiennie, kto ukończył) nie da się
      // odczytać czasu tej osoby co do minuty (security review poprawki „1440 min”, uzupełnienie D-238).
      medianMinutes: medianMinutes === null ? null : Math.max(MODULE_TIME_STEP_MINUTES, Math.round(medianMinutes / MODULE_TIME_STEP_MINUTES) * MODULE_TIME_STEP_MINUTES),
    });
  }
  return rows.sort((a, b) => b.assigned - a.assigned || a.title.localeCompare(b.title, 'pl'));
}

export interface AnswerStat {
  courseVersionId: string;
  blockId: string;
  answers: number;
  correct: number;
}

/**
 * Odpowiedzi z postępu przypisań: wpisy UKOŃCZONYCH bloków z logicznym `correct` (oba formaty postępu - readProgress), zgrupowane
 * po (wersja treści, blok). Kandydaci na najtrudniejsze pytanie: od MIN_ANSWERS_FOR_HARDEST odpowiedzi, rosnąco wg % poprawnych.
 */
export function hardestCandidates(rows: readonly { courseVersionId: string | null; progress: Prisma.JsonValue | null }[]): AnswerStat[] {
  const stats = new Map<string, AnswerStat>();
  for (const row of rows) {
    if (row.courseVersionId === null) continue;
    const progress = readProgress(row.progress);
    for (const [blockId, entry] of Object.entries(progress.blocks)) {
      if (!entry || typeof entry !== 'object' || typeof entry.correct !== 'boolean' || entry.done !== true) continue;
      const key = `${row.courseVersionId}\u0000${blockId}`;
      const stat = stats.get(key) ?? { courseVersionId: row.courseVersionId, blockId, answers: 0, correct: 0 };
      stat.answers += 1;
      if (entry.correct) stat.correct += 1;
      stats.set(key, stat);
    }
  }
  return [...stats.values()]
    .filter((stat) => stat.answers >= MIN_ANSWERS_FOR_HARDEST)
    .sort(
      (a, b) =>
        a.correct / a.answers - b.correct / b.answers ||
        b.answers - a.answers ||
        a.courseVersionId.localeCompare(b.courseVersionId) ||
        a.blockId.localeCompare(b.blockId),
    );
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const own = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);

/**
 * Treść pytania bloku po polsku - WYŁĄCZNIE pole `prompt`, i tylko gdy dla typu bloku jest ono sklasyfikowane jako `client`
 * (FIELD_CLASSIFICATION): żadne pole sekretne (poprawność, wyjaśnienia, podpowiedzi) nie może tędy wyjść. Skrócona do
 * PROMPT_MAX_LENGTH znaków; null, gdy blok nie ma tekstowego pytania.
 */
export function promptOf(version: { schemaVersion: number; contentBlocks: unknown }, blockId: string): string | null {
  if (!Array.isArray(version.contentBlocks)) return null;
  const blocks = version.schemaVersion === 1 ? withLegacyIds(version.contentBlocks) : (version.contentBlocks as unknown[]);
  const block = blocks.find((candidate) => isRecord(candidate) && candidate.id === blockId);
  if (!isRecord(block) || typeof block.type !== 'string' || !own(block, 'prompt')) return null;
  const classification = own(FIELD_CLASSIFICATION, block.type)
    ? (FIELD_CLASSIFICATION as Record<string, FieldClassification>)[block.type]
    : undefined;
  if (!classification || !classification.client.includes('prompt') || classification.secret.includes('prompt')) return null;
  const prompt = version.schemaVersion >= 6 ? localizeContent(block.prompt, 'pl') : block.prompt;
  if (typeof prompt !== 'string') return null;
  const text = prompt.replace(/\s+/g, ' ').trim();
  if (text.length === 0) return null;
  return text.length > PROMPT_MAX_LENGTH ? `${text.slice(0, PROMPT_MAX_LENGTH - 1).trimEnd()}…` : text;
}

/** Pierwszy kandydat (najniższy % poprawnych), którego wersja ma tekstowe pytanie. */
export function pickHardestQuestion(
  candidates: readonly AnswerStat[],
  versions: ReadonlyMap<string, { schemaVersion: number; contentBlocks: unknown; courseTitle: string }>,
): HardestQuestion | null {
  for (const candidate of candidates) {
    const version = versions.get(candidate.courseVersionId);
    if (!version) continue;
    const prompt = promptOf(version, candidate.blockId);
    if (prompt === null) continue;
    // Bez liczby odpowiedzi i z procentem zaokrąglonym do pełnych 10 (ryzyko różnicowe, D-238): dokładny procent i liczba odpowiedzi
    // przed i po czyimś ukończeniu zdradzałyby, czy ta osoba odpowiedziała dobrze.
    const percent = (candidate.correct / candidate.answers) * 100;
    return { courseTitle: version.courseTitle, prompt, correctRate: Math.round(percent / 10) * 10 };
  }
  return null;
}

// --- Rekomendacje -----------------------------------------------------------------------------------------------------------

export interface RecommendationFacts {
  now: Date;
  people: number;
  repeatClickers: { count: number; delivered: number };
  /** Osoby z zaległymi OBOWIĄZKOWYMI przypisaniami i ile dni po terminie jest najstarsze z nich. */
  overduePeople: number;
  overdueOldestDays: number | null;
  lastSentAt: Date | null;
  reportRate: number | null;
  mandatoryCompletion: number | null;
}

export function recommendations(facts: RecommendationFacts): DashboardRecommendation[] {
  const list: DashboardRecommendation[] = [];
  if (facts.repeatClickers.count >= 1 && facts.repeatClickers.delivered >= MIN_GROUP_SIZE) {
    // Liczba dopiero od MIN_GROUP_SIZE osób (decyzja D-238): 1-2 osoby w małej organizacji dałoby się wskazać - wtedy rekomendacja bez liczby.
    const count = facts.repeatClickers.count >= MIN_GROUP_SIZE ? facts.repeatClickers.count : null;
    list.push({ kind: 'REPEAT_CLICKERS', priority: 1, value: count, detailValue: null });
  }
  if (facts.overduePeople >= 1) {
    const urgent = facts.overduePeople >= OVERDUE_URGENT_PEOPLE || (facts.overdueOldestDays ?? 0) > OVERDUE_URGENT_DAYS;
    list.push({ kind: 'OVERDUE', priority: urgent ? 1 : 2, value: facts.overduePeople, detailValue: facts.overdueOldestDays });
  }
  if (facts.people >= MIN_GROUP_SIZE) {
    if (facts.lastSentAt === null) {
      list.push({ kind: 'NO_RECENT_SIMULATION', priority: 2, value: null, detailValue: null });
    } else {
      const daysSince = Math.floor((facts.now.getTime() - facts.lastSentAt.getTime()) / DAY_MS);
      if (daysSince > NO_SIMULATION_DAYS) list.push({ kind: 'NO_RECENT_SIMULATION', priority: 2, value: daysSince, detailValue: null });
    }
  }
  if (facts.reportRate !== null && facts.reportRate < LOW_REPORTING_BELOW) {
    list.push({ kind: 'LOW_REPORTING', priority: 2, value: facts.reportRate, detailValue: null });
  }
  if (facts.people >= MIN_GROUP_SIZE && facts.mandatoryCompletion === null) {
    // Nikt nie ma aktywnego obowiązkowego przypisania - bez tego ALL_GOOD byłby nieuczciwy (brak danych to nie „wszystko dobrze”).
    list.push({ kind: 'NO_MANDATORY_TRAINING', priority: 2, value: null, detailValue: null });
  }
  if (facts.mandatoryCompletion !== null && facts.mandatoryCompletion < LOW_COMPLETION_BELOW) {
    list.push({ kind: 'LOW_COMPLETION', priority: 3, value: facts.mandatoryCompletion, detailValue: null });
  }
  if (list.length === 0) return [{ kind: 'ALL_GOOD', priority: 3, value: null, detailValue: null }];
  return list
    .sort((a, b) => a.priority - b.priority || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
    .slice(0, MAX_RECOMMENDATIONS);
}

// --- Całość -----------------------------------------------------------------------------------------------------------------

function stateKpi(windows: Window[], value: number | null, previous: number | null, at: (t: number) => number | null): KpiSeries {
  // Ostatni punkt to zawsze `value` (stan teraz), wcześniejsze - stan na koniec pod-okna.
  const series = windows.map((window, index) => (index === windows.length - 1 ? value : at(window.to)));
  return { value, previous, series };
}

export function buildSummary(input: SummaryInput): DashboardSummaryDto {
  const { now, days, assignments, recipients } = input;
  const end = now.getTime();
  const periodStart = end - days * DAY_MS;
  const current: Window = { from: periodStart, to: end };
  const previous: Window = { from: periodStart - days * DAY_MS, to: periodStart };
  const windows = seriesWindows(now, days);

  // Porównanie z poprzednim okresem tylko, gdy organizacja miała wtedy jakiekolwiek przypisanie (D-305). Bez tego „stan na początek
  // okresu” to 0 osób / 0 zaległych / 0% zamiast „brak danych” i zmiana wychodziła jako „wzrost o 43 / o 45 / o 69 pp”. Przypisania
  // zarchiwizowane przed początkiem okresu się nie liczą (także dla „aktywnych”, które archiwizacji nie patrzą) - wtedy też „brak porównania”.
  const previousOrNull = <T>(value: T): T | null => (hasAssignmentsAt(assignments, periodStart) ? value : null);

  const mandatoryNow = mandatoryCompletionAt(assignments, end);
  const mandatoryCompletion = stateKpi(windows, mandatoryNow, previousOrNull(mandatoryCompletionAt(assignments, periodStart)), (t) =>
    mandatoryCompletionAt(assignments, t),
  );

  const activeUsers = stateKpi(windows, activeUsersAt(assignments, end), previousOrNull(activeUsersAt(assignments, periodStart)), (t) =>
    activeUsersAt(assignments, t),
  );

  const overdueNow = assignments.filter((assignment) => isOverdueNow(assignment, end));
  const overdueAt = (t: number) => assignments.filter((assignment) => wasOverdueAt(assignment, t)).length;
  const overdue = stateKpi(windows, overdueNow.length, previousOrNull(overdueAt(periodStart)), overdueAt);

  const currentRates = phishingRates(recipients, current);
  const previousRates = phishingRates(recipients, previous);
  const windowRates = windows.map((window) => phishingRates(recipients, window));

  // Zaległe obowiązkowe teraz - jedna populacja dla kafelka Przeglądu (D-280) i rekomendacji OVERDUE.
  const mandatoryOverdueAssignments = overdueNow.filter((assignment) => assignment.mandatory);
  const mandatoryOverdue = {
    count: mandatoryOverdueAssignments.length,
    people: new Set(mandatoryOverdueAssignments.map((assignment) => assignment.userId)).size,
    oldestDays: oldestOverdueDays(mandatoryOverdueAssignments, end),
  };

  return {
    periodDays: days,
    people: input.people,
    departmentsCount: input.departmentsCount,
    kpis: {
      mandatoryCompletion,
      activeUsers: { ...activeUsers, total: input.people },
      overdue: {
        ...overdue,
        oldestDays: oldestOverdueDays(overdueNow, end),
        mandatory: mandatoryOverdue,
      },
      clickRate: {
        value: currentRates.clickRate,
        previous: previousRates.clickRate,
        series: windowRates.map((rates) => rates.clickRate),
        submitRate: currentRates.submitRate,
      },
      reportRate: {
        value: currentRates.reportRate,
        previous: previousRates.reportRate,
        series: windowRates.map((rates) => rates.reportRate),
        target: REPORT_RATE_TARGET,
      },
      medianReportMinutes: {
        value: medianReportMinutes(recipients, current),
        previous: medianReportMinutes(recipients, previous),
        series: windows.map((window) => medianReportMinutes(recipients, window)),
      },
    },
    trainingTrend: buildMonthlyTrend(
      assignments.filter((assignment) => assignment.mandatory),
      now,
      TREND_MONTHS,
    ).map(({ month, completionRate }) => ({ month, completionRate })),
    phishingTrend: phishingTrend(recipients, now),
    modules: moduleRows(assignments, input.courses, input.learningMinutes),
    hardestQuestion: input.hardestQuestion,
    recommendations: recommendations({
      now,
      people: input.people,
      repeatClickers: repeatClickers(recipients, now, input.clicksVisibleUntil),
      overduePeople: mandatoryOverdue.people,
      overdueOldestDays: mandatoryOverdue.oldestDays,
      lastSentAt: input.lastSentAt,
      reportRate: currentRates.reportRate,
      mandatoryCompletion: mandatoryNow,
    }),
  };
}
