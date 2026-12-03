// Czysta logika automatycznych reakcji na grupy ryzyka (D-244) - bez bazy, z zamrożonym `now` w testach. RiskGroupReactionsService pobiera
// dane organizacji (runInOrgContext + filtr organizationId) i woła funkcje stąd; członkostwo w grupach liczy TA SAMA funkcja co karta
// (`riskGroupMembers`) z tym samym opóźnieniem widoczności kliknięć (`visibleUntil`).
//
// Reakcje (wszystkie domyślnie wyłączone, ustawia ORG_ADMIN):
//  - FIRST_CLICK  -> przypisanie wybranego kursu (obowiązkowy, termin 14 dni);
//  - REPEAT_CLICK -> to samo + mail do administratorów z samą liczbą osób, raz dziennie zbiorczo (ostatni bieg okna, D-248);
//  - OVERDUE_TRAINING -> zbiorczy mail osoby najwyżej co 7 dni (od tygodnia po terminie najstarszej zaległości - wcześniej działa jednorazowe
//    OVERDUE z D-233) ze wszystkimi jej zaległymi kursami, każdy najwyżej 4 razy (D-248, `planOverdueDigest`);
//  - NEW_EMPLOYEES -> przypisanie wybranej ścieżki (raz na osobę i ścieżkę).
// Klucz zdarzenia (`eventKey`) z tabeli `risk_group_reaction_runs` (UNIQUE) to atomowe zajęcie: to samo zdarzenie nigdy dwa razy.

import { RiskGroupReactionGroup } from '@prisma/client';
import { zonedDateKey, zonedDayStart, zonedHour, zonedWeekday } from '../../common/zoned-day';
import { ClickFacts, clickedCampaignsByUser, DAY_MS, REPEAT_CLICKERS_WINDOW_DAYS } from '../dashboard-summary';
import type { CountableGroup, GroupUser } from '../dashboard-insights';

/** Kolejność grup w ustawieniach (jak na karcie, bez kierownictwa NIS2). */
export const REACTION_GROUPS: RiskGroupReactionGroup[] = ['FIRST_CLICK', 'REPEAT_CLICK', 'OVERDUE_TRAINING', 'NEW_EMPLOYEES'];
export const CLICK_GROUPS: ReadonlySet<RiskGroupReactionGroup> = new Set<RiskGroupReactionGroup>(['FIRST_CLICK', 'REPEAT_CLICK']);
/** Termin kursu przypisanego automatycznie: koniec dnia (strefa organizacji) 14 dni po dniu przypisania. */
export const REACTION_COURSE_DUE_DAYS = 14;
/** Odstęp przypomnień o zaległym szkoleniu. */
export const OVERDUE_REPEAT_DAYS = 7;
/** Najwyżej tyle przypomnień reakcji na jedno przypisanie (tygodnie 1-4 po terminie, ok. miesiąc) - decyzja właściciela 2026-12-03 (B-202, D-248). */
export const OVERDUE_MAX_REMINDERS = 4;
/** Okno działania reakcji w strefie organizacji (decyzja właściciela 2026-12-03, D-248): pon.-pt., godziny [8, 18). */
export const REACTION_HOURS = { from: 8, to: 18 } as const;

/**
 * Czy organizacja jest teraz w swoim oknie reakcji (dzień roboczy pon.-pt. i godzina 8-17 w jej strefie). Poza oknem bieg organizacji nic nie
 * robi (bez przypisań, maili i retencji) - job co godzinę dogoni pracę w najbliższym oknie (zajęcia z kluczem zdarzenia, bez duplikatów).
 */
export function inReactionWindow(now: Date, timeZone: string): boolean {
  const weekday = zonedWeekday(now, timeZone);
  const hour = zonedHour(now, timeZone);
  return weekday >= 1 && weekday <= 5 && hour >= REACTION_HOURS.from && hour < REACTION_HOURS.to;
}

/** Rodzaj wpisu w `organization_settings_audit` (CHECK w migracji). */
export const REACTION_AUDIT_KIND = 'RISK_GROUP_REACTION' as const;
/** Ile wpisów historii zmian zwraca API. */
export const REACTION_HISTORY_LIMIT = 50;

export interface ReactionSetting {
  group: RiskGroupReactionGroup;
  enabled: boolean;
  courseId: string | null;
  pathId: string | null;
}

/** Cel reakcji: kurs (grupy kliknięć), ścieżka (nowi pracownicy) albo brak (zaległe szkolenia). */
export function reactionTarget(group: RiskGroupReactionGroup): 'COURSE' | 'PATH' | 'NONE' {
  if (CLICK_GROUPS.has(group)) return 'COURSE';
  return group === 'NEW_EMPLOYEES' ? 'PATH' : 'NONE';
}

/** Włączona, ale bez celu (usunięty kurs albo ścieżka - SET NULL) - nic nie robi, panel prosi o ponowny wybór. */
export function needsTarget(setting: ReactionSetting): boolean {
  const target = reactionTarget(setting.group);
  return setting.enabled && ((target === 'COURSE' && !setting.courseId) || (target === 'PATH' && !setting.pathId));
}

/** Reakcja ma kompletne ustawienia: włączona i z celem (czy działa - decydują jeszcze bramki organizacji, `workingReactionGroups`). */
export const isReactionActive = (setting: ReactionSetting): boolean => setting.enabled && !needsTarget(setting);

/**
 * Bramki organizacji, od których zależą reakcje (decyzja właściciela 2026-12-02, D-244): reakcje na kliknięcia - wyłącznie przy włączonych
 * imiennych wynikach symulacji (`phishing_result_settings.personalResultsEnabled`; brak wiersza = wyłączone), przypomnienia o zaległych -
 * wyłącznie przy włączonych przypomnieniach (`training_reminder_settings.remindersEnabled`; brak wiersza = włączone).
 */
export interface ReactionGates {
  personalResultsEnabled: boolean;
  remindersEnabled: boolean;
}

/** Czy bramka organizacji pozwala na tę grupę (fail-closed dla kliknięć). */
export function gateAllows(group: RiskGroupReactionGroup, gates: ReactionGates): boolean {
  if (CLICK_GROUPS.has(group)) return gates.personalResultsEnabled;
  if (group === 'OVERDUE_TRAINING') return gates.remindersEnabled;
  return true;
}

/** Grupy, w których reakcja faktycznie działa (kompletna + bramka organizacji) - w kolejności kart; job i znacznik „auto”. */
export function workingReactionGroups(settings: readonly ReactionSetting[], gates: ReactionGates): RiskGroupReactionGroup[] {
  return REACTION_GROUPS.filter((group) => gateAllows(group, gates) && settings.some((setting) => setting.group === group && isReactionActive(setting)));
}

/** Ustawienie z chwili przypisania (wczytane ponownie w transakcji osoby) jest nadal to samo co na początku biegu. */
export function sameActiveSetting(current: ReactionSetting | null, planned: ReactionSetting): boolean {
  return current !== null && isReactionActive(current) && current.courseId === planned.courseId && current.pathId === planned.pathId;
}

/**
 * Retencja zajęć grup kliknięć (klucz = identyfikator kampanii): zajęcie starsze niż okno historii kliknięć (180 dni) można usunąć - kampania
 * z jego klucza została wysłana przed zajęciem (kliknięcie jest po wysyłce, zajęcie po kliknięciu), więc jest już poza oknem, z którego
 * `latestClickedCampaign` bierze klucz: usunięcie nie wywoła ponownej reakcji na to samo zdarzenie.
 */
export const clickClaimsRetentionCutoff = (now: Date): Date => new Date(now.getTime() - REPEAT_CLICKERS_WINDOW_DAYS * DAY_MS);

/**
 * Najnowsza widoczna kliknięta kampania każdej osoby (wg daty wysyłki, przy remisie - większe id) - klucz zdarzenia grup kliknięć: nowe
 * kliknięcie w innej kampanii daje nowy klucz (reakcja znowu), ta sama kampania - nigdy dwa razy. Ta sama podstawa co `riskGroupMembers`
 * (`clickedCampaignsByUser`: okno 180 dni po dacie wysyłki, kliknięcia po `visibleUntil` się nie liczą).
 */
export function latestClickedCampaign(clicks: readonly ClickFacts[], now: Date, visibleUntil: Date): Map<string, string> {
  const latest = new Map<string, string>();
  for (const [userId, campaigns] of clickedCampaignsByUser(clicks, now, visibleUntil).byUser) {
    let best: { id: string; sentAt: number } | null = null;
    for (const [id, sentAt] of campaigns) {
      if (!best || sentAt > best.sentAt || (sentAt === best.sentAt && id > best.id)) best = { id, sentAt };
    }
    if (best) latest.set(userId, best.id);
  }
  return latest;
}

/** Pełne dni kalendarzowe (strefa organizacji) od dnia `from` do dnia `now`; ten sam dzień => 0. */
export function zonedDaysBetween(from: Date, now: Date, timeZone: string): number {
  return Math.round((zonedDayStart(now, timeZone).getTime() - zonedDayStart(from, timeZone).getTime()) / DAY_MS);
}

/** Prefiks zajęć jednego przypisania w przypomnieniach: przypisanie + bieżący termin (zmiana terminu = nowy cykl). Pełny klucz: + `:<n>`. */
export const overdueAssignmentPrefix = (assignmentId: string, dueDate: Date): string => `${assignmentId}:${dueDate.toISOString()}:`;
/**
 * Zaległość trafia do zbiorczego maila od 2. dnia po terminie: 1. dnia idzie jednorazowe OVERDUE z D-233 - bez dwóch maili o tym samym
 * kursie jednego dnia.
 */
export const OVERDUE_DIGEST_FROM_DAY = 2;
/** Znacznik zbiorczego maila osoby (jeden na dzień strefy organizacji) - rytm „najwyżej jeden mail na 7 dni” (D-248). */
export const OVERDUE_DIGEST_MARKER = 'digest:';
/** Znacznik „przypisanie z powtórnego kliknięcia czeka na dzienny mail do administratorów” (grupa REPEAT_CLICK, D-248). */
export const ADMIN_MAIL_PENDING = 'admin-mail-pending:';
/** Zajęcia-znaczniki (nie reakcje na zdarzenia; ich klucze nie kolidują z id kampanii, ścieżek i przypisań) - rozróżnienie w testach. */
export const isMarkerKey = (eventKey: string): boolean => eventKey.startsWith(OVERDUE_DIGEST_MARKER) || eventKey.startsWith(ADMIN_MAIL_PENDING);

export interface OverdueDigestPlan {
  /** Przypisania w mailu z kluczem zajęcia (`<prefiks><numer przypomnienia>`), najstarszy termin pierwszy. */
  include: { assignmentId: string; eventKey: string }[];
  /** Znacznik maila osoby na dziś. */
  markerKey: string;
}

/**
 * Zbiorczy mail osoby o zaległych szkoleniach (decyzja właściciela 2026-12-03, D-248) - JEDEN rytm na osobę:
 * - najwyżej jeden mail na 7 dni kalendarzowych (od dnia ostatniego znacznika `digest:`);
 * - mail idzie, gdy któreś zaległe przypisanie jest po terminie od pełnego tygodnia (pierwsze dni po terminie - jednorazowe OVERDUE z D-233);
 *   w mailu są WSZYSTKIE zaległe przypisania osoby (od 2. dnia po terminie - OVERDUE_DIGEST_FROM_DAY), więc nowa zaległość czeka najwyżej do kolejnego maila osoby;
 * - każde przypisanie najwyżej 4 razy (liczba zajęć z jego prefiksem; po 4. - pomijane, osoba zostaje w grupie „zaległe” na dashboardzie);
 *   zajęcia sprzed D-248 (klucz z numerem tygodnia, ten sam prefiks) liczą się do limitu.
 * `runs` - zajęcia OVERDUE_TRAINING tej osoby; `assignments` - jej zaległe przypisania (nieukończone, z terminem w przeszłości).
 */
export function planOverdueDigest(input: {
  assignments: readonly { id: string; dueDate: Date }[];
  runs: readonly { eventKey: string; createdAt: Date }[];
  now: Date;
  timeZone: string;
}): OverdueDigestPlan | null {
  const { now, timeZone } = input;
  const lastMarker = input.runs
    .filter((run) => run.eventKey.startsWith(OVERDUE_DIGEST_MARKER))
    .reduce<Date | null>((latest, run) => (!latest || run.createdAt > latest ? run.createdAt : latest), null);
  if (lastMarker && zonedDaysBetween(lastMarker, now, timeZone) < OVERDUE_REPEAT_DAYS) return null;
  const include: OverdueDigestPlan['include'] = [];
  let due = false;
  const sorted = [...input.assignments].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime() || a.id.localeCompare(b.id));
  for (const assignment of sorted) {
    if (assignment.dueDate.getTime() >= now.getTime()) continue;
    const days = zonedDaysBetween(assignment.dueDate, now, timeZone);
    if (days < OVERDUE_DIGEST_FROM_DAY) continue;
    const prefix = overdueAssignmentPrefix(assignment.id, assignment.dueDate);
    const taken = new Set(input.runs.filter((run) => run.eventKey.startsWith(prefix)).map((run) => run.eventKey));
    if (taken.size >= OVERDUE_MAX_REMINDERS) continue;
    // Pierwszy wolny numer (stare klucze z numerem tygodnia mogą mieć luki - `sentCount + 1` mógłby być już zajęty).
    let next = 1;
    while (taken.has(`${prefix}${next}`)) next += 1;
    include.push({ assignmentId: assignment.id, eventKey: `${prefix}${next}` });
    if (days >= OVERDUE_REPEAT_DAYS) due = true;
  }
  if (!due) return null;
  return { include, markerKey: `${OVERDUE_DIGEST_MARKER}${zonedDateKey(now, timeZone)}` };
}

export interface OverdueAssignment {
  id: string;
  userId: string;
  dueDate: Date;
}

export interface ReactionCandidate {
  userId: string;
  eventKey: string;
  /** Tylko OVERDUE_TRAINING: przypisanie, którego dotyczy przypomnienie. */
  assignmentId?: string;
}

/**
 * Kto dostaje którą reakcję (przed sprawdzeniem zajęć i duplikatów w bazie): członkowie grupy (`members` z `riskGroupMembers`), wyłącznie
 * konta ACTIVE (jak przypisanie przez administratora bez zaproszonych - nieaktywne konto nie zobaczy kursu ani maila). Grupy kliknięć -
 * klucz = najnowsza widoczna kliknięta kampania; nowi pracownicy - id ścieżki; zaległe - każde przypisanie po terminie od pełnego tygodnia
 * (bez terminu - poza cyklem). Wynik posortowany (deterministyczne kolejne biegi przy limicie na bieg).
 */
export function reactionCandidates(input: {
  active: ReadonlySet<RiskGroupReactionGroup>;
  members: Record<CountableGroup, Set<string>>;
  users: readonly GroupUser[];
  latestClick: ReadonlyMap<string, string>;
  pathId: string | null;
  overdue: readonly OverdueAssignment[];
  now: Date;
  timeZone: string;
}): Record<RiskGroupReactionGroup, ReactionCandidate[]> {
  const activeUsers = new Set(input.users.filter((user) => user.status === 'ACTIVE').map((user) => user.id));
  const byUser = (a: ReactionCandidate, b: ReactionCandidate) => a.userId.localeCompare(b.userId) || a.eventKey.localeCompare(b.eventKey);
  const result: Record<RiskGroupReactionGroup, ReactionCandidate[]> = { FIRST_CLICK: [], REPEAT_CLICK: [], OVERDUE_TRAINING: [], NEW_EMPLOYEES: [] };

  for (const group of ['FIRST_CLICK', 'REPEAT_CLICK'] as const) {
    if (!input.active.has(group)) continue;
    for (const userId of input.members[group]) {
      const campaignId = input.latestClick.get(userId);
      if (activeUsers.has(userId) && campaignId) result[group].push({ userId, eventKey: campaignId });
    }
    result[group].sort(byUser);
  }

  if (input.active.has('NEW_EMPLOYEES') && input.pathId) {
    for (const userId of input.members.NEW_EMPLOYEES) {
      if (activeUsers.has(userId)) result.NEW_EMPLOYEES.push({ userId, eventKey: input.pathId });
    }
    result.NEW_EMPLOYEES.sort(byUser);
  }

  if (input.active.has('OVERDUE_TRAINING')) {
    // Kandydaci = zaległe przypisania członków grupy (od 2. dnia po terminie); rytm, limit i skład maila - `planOverdueDigest` w transakcji osoby.
    for (const assignment of input.overdue) {
      if (!activeUsers.has(assignment.userId) || !input.members.OVERDUE_TRAINING.has(assignment.userId)) continue;
      if (assignment.dueDate.getTime() >= input.now.getTime() || zonedDaysBetween(assignment.dueDate, input.now, input.timeZone) < OVERDUE_DIGEST_FROM_DAY) continue;
      result.OVERDUE_TRAINING.push({
        userId: assignment.userId,
        eventKey: overdueAssignmentPrefix(assignment.id, assignment.dueDate),
        assignmentId: assignment.id,
      });
    }
    result.OVERDUE_TRAINING.sort(byUser);
  }
  return result;
}

/** Klucz zajęcia w pamięci (grupa + osoba + zdarzenie) - wstępny filtr przed transakcją; gwarancją jest UNIQUE w bazie. */
export const runKey = (group: RiskGroupReactionGroup, userId: string, eventKey: string): string => `${group}|${userId}|${eventKey}`;

/**
 * Grupy, których zajęcie z tym samym kluczem oznacza, że zdarzenie już obsłużono. Kliknięcie obsłużone jako POWTÓRNE nie wraca jako
 * PIERWSZE, gdy starsza kampania wypadnie z okna 180 dni (osoba przechodzi wtedy do grupy pierwszego kliknięcia z tym samym kluczem).
 * Odwrotnie nie: nowe kliknięcie widoczne później może podnieść osobę do grupy powtórnej przy tym samym kluczu - to eskalacja.
 */
export const handledByGroups = (group: RiskGroupReactionGroup): RiskGroupReactionGroup[] =>
  group === 'FIRST_CLICK' ? ['FIRST_CLICK', 'REPEAT_CLICK'] : [group];

/** Kandydaci bez wykonanej już reakcji na to samo zdarzenie (dedup przed transakcją - mniej pustych transakcji w kolejnych biegach). */
export function withoutClaimed(group: RiskGroupReactionGroup, candidates: readonly ReactionCandidate[], claimed: ReadonlySet<string>): ReactionCandidate[] {
  const groups = handledByGroups(group);
  return candidates.filter((candidate) => !groups.some((handled) => claimed.has(runKey(handled, candidate.userId, candidate.eventKey))));
}

/** Wartość ustawienia do dziennika zmian - tylko pola ustawienia (bez danych osobowych). */
export const auditValue = (setting: ReactionSetting | null) =>
  setting ? { enabled: setting.enabled, courseId: setting.courseId, pathId: setting.pathId } : null;

/** Czy zapis coś zmienia (do dziennika trafiają tylko zmiany). */
export const settingChanged = (before: ReactionSetting | null, after: ReactionSetting): boolean =>
  (before?.enabled ?? false) !== after.enabled || (before?.courseId ?? null) !== after.courseId || (before?.pathId ?? null) !== after.pathId;
