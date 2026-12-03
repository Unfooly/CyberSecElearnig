// Czysta logika automatycznych reakcji na grupy ryzyka (D-244) - bez bazy, z zamrożonym `now` w testach. RiskGroupReactionsService pobiera
// dane organizacji (runInOrgContext + filtr organizationId) i woła funkcje stąd; członkostwo w grupach liczy TA SAMA funkcja co karta
// (`riskGroupMembers`) z tym samym opóźnieniem widoczności kliknięć (`visibleUntil`).
//
// Reakcje (wszystkie domyślnie wyłączone, ustawia ORG_ADMIN):
//  - FIRST_CLICK  -> przypisanie wybranego kursu (obowiązkowy, termin 14 dni);
//  - REPEAT_CLICK -> to samo + mail do administratorów z samą liczbą osób;
//  - OVERDUE_TRAINING -> przypomnienie co 7 dni, dopóki przypisanie jest po terminie (pierwsze 7 dni po terminie - po jednorazowym OVERDUE z D-233),
//    najwyżej 4 na przypisanie; zaległe kursy jednej osoby z tego samego biegu w JEDNYM mailu (D-248);
//  - NEW_EMPLOYEES -> przypisanie wybranej ścieżki (raz na osobę i ścieżkę).
// Klucz zdarzenia (`eventKey`) z tabeli `risk_group_reaction_runs` (UNIQUE) to atomowe zajęcie: to samo zdarzenie nigdy dwa razy.

import { RiskGroupReactionGroup } from '@prisma/client';
import { zonedDayStart, zonedHour, zonedWeekday } from '../../common/zoned-day';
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

/**
 * Pełne tygodnie po terminie w dniach kalendarzowych strefy organizacji (termin z UI to koniec dnia D): dni D+1..D+6 => 0 (wtedy działa
 * jednorazowe przypomnienie OVERDUE z D-233), D+7..D+13 => 1, D+14 => 2 itd. Termin w przyszłości albo dziś => 0.
 */
export function overdueWeek(dueDate: Date, now: Date, timeZone: string): number {
  const days = Math.round((zonedDayStart(now, timeZone).getTime() - zonedDayStart(dueDate, timeZone).getTime()) / DAY_MS);
  return days <= 0 ? 0 : Math.floor(days / OVERDUE_REPEAT_DAYS);
}

/** Klucz zdarzenia przypomnienia: przypisanie + bieżący termin (zmiana terminu = nowy cykl) + numer tygodnia. */
export const overdueEventKey = (assignmentId: string, dueDate: Date, week: number): string => `${assignmentId}:${dueDate.toISOString()}:${week}`;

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
    for (const assignment of input.overdue) {
      if (!activeUsers.has(assignment.userId) || !input.members.OVERDUE_TRAINING.has(assignment.userId)) continue;
      if (assignment.dueDate.getTime() >= input.now.getTime()) continue;
      const week = overdueWeek(assignment.dueDate, input.now, input.timeZone);
      // Po 4. przypomnieniu cisza (osoba zostaje w grupie „zaległe” na dashboardzie); zmiana terminu zaczyna nowy cykl (klucz z terminem).
      if (week < 1 || week > OVERDUE_MAX_REMINDERS) continue;
      result.OVERDUE_TRAINING.push({ userId: assignment.userId, eventKey: overdueEventKey(assignment.id, assignment.dueDate, week), assignmentId: assignment.id });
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
