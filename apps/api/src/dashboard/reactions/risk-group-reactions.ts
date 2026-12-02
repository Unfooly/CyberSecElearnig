// Czysta logika automatycznych reakcji na grupy ryzyka (D-244) - bez bazy, z zamrożonym `now` w testach. RiskGroupReactionsService pobiera
// dane organizacji (runInOrgContext + filtr organizationId) i woła funkcje stąd; członkostwo w grupach liczy TA SAMA funkcja co karta
// (`riskGroupMembers`) z tym samym opóźnieniem widoczności kliknięć (`visibleUntil`).
//
// Reakcje (wszystkie domyślnie wyłączone, ustawia ORG_ADMIN):
//  - FIRST_CLICK  -> przypisanie wybranego kursu (obowiązkowy, termin 14 dni);
//  - REPEAT_CLICK -> to samo + mail do administratorów z samą liczbą osób;
//  - OVERDUE_TRAINING -> przypomnienie co 7 dni, dopóki przypisanie jest po terminie (pierwsze 7 dni po terminie - po jednorazowym OVERDUE z D-233);
//  - NEW_EMPLOYEES -> przypisanie wybranej ścieżki (raz na osobę i ścieżkę).
// Klucz zdarzenia (`eventKey`) z tabeli `risk_group_reaction_runs` (UNIQUE) to atomowe zajęcie: to samo zdarzenie nigdy dwa razy.

import { RiskGroupReactionGroup } from '@prisma/client';
import { zonedDayStart } from '../../common/zoned-day';
import { ClickFacts, clickedCampaignsByUser, DAY_MS } from '../dashboard-summary';
import type { CountableGroup, GroupUser } from '../dashboard-insights';

/** Kolejność grup w ustawieniach (jak na karcie, bez kierownictwa NIS2). */
export const REACTION_GROUPS: RiskGroupReactionGroup[] = ['FIRST_CLICK', 'REPEAT_CLICK', 'OVERDUE_TRAINING', 'NEW_EMPLOYEES'];
export const CLICK_GROUPS: ReadonlySet<RiskGroupReactionGroup> = new Set<RiskGroupReactionGroup>(['FIRST_CLICK', 'REPEAT_CLICK']);
/** Termin kursu przypisanego automatycznie: koniec dnia (strefa organizacji) 14 dni po dniu przypisania. */
export const REACTION_COURSE_DUE_DAYS = 14;
/** Odstęp przypomnień o zaległym szkoleniu. */
export const OVERDUE_REPEAT_DAYS = 7;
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

/** Reakcja faktycznie działa: włączona i z celem. */
export const isReactionActive = (setting: ReactionSetting): boolean => setting.enabled && !needsTarget(setting);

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
      if (week < 1) continue;
      result.OVERDUE_TRAINING.push({ userId: assignment.userId, eventKey: overdueEventKey(assignment.id, assignment.dueDate, week), assignmentId: assignment.id });
    }
    result.OVERDUE_TRAINING.sort(byUser);
  }
  return result;
}

/** Klucz zajęcia w pamięci (grupa + osoba + zdarzenie) - wstępny filtr przed transakcją; gwarancją jest UNIQUE w bazie. */
export const runKey = (group: RiskGroupReactionGroup, userId: string, eventKey: string): string => `${group}|${userId}|${eventKey}`;

/** Kandydaci bez wykonanej już reakcji na to samo zdarzenie (dedup przed transakcją - mniej pustych transakcji w kolejnych biegach). */
export function withoutClaimed(group: RiskGroupReactionGroup, candidates: readonly ReactionCandidate[], claimed: ReadonlySet<string>): ReactionCandidate[] {
  return candidates.filter((candidate) => !claimed.has(runKey(group, candidate.userId, candidate.eventKey)));
}

/** Wartość ustawienia do dziennika zmian - tylko pola ustawienia (bez danych osobowych). */
export const auditValue = (setting: ReactionSetting | null) =>
  setting ? { enabled: setting.enabled, courseId: setting.courseId, pathId: setting.pathId } : null;

/** Czy zapis coś zmienia (do dziennika trafiają tylko zmiany). */
export const settingChanged = (before: ReactionSetting | null, after: ReactionSetting): boolean =>
  (before?.enabled ?? false) !== after.enabled || (before?.courseId ?? null) !== after.courseId || (before?.pathId ?? null) !== after.pathId;
