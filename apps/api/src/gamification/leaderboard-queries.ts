import { AssignmentStatus, Prisma } from '@prisma/client';
import { zonedDayStart, zonedMonthStart, zonedWeekday } from '../common/zoned-day';
import { COURSE_COMPLETION_XP, LEADERBOARD_LIMIT, LeaderboardPeriod, PERFECT_SCORE_XP } from './gamification.constants';

// Zapytania rankingu osób (D-346) wydzielone z GamificationService. Wszystkie dostają `tx` już w kontekście organizacji
// (`runInOrgContext`) i jawne `organizationId` z JWT (Zasada nr 1).

type Period = Exclude<LeaderboardPeriod, 'all'>;

/** Początek okresu rankingu w strefie organizacji: 1. dzień miesiąca albo poniedziałek, północ. */
export function leaderboardPeriodStart(period: Period, now: Date, timeZone: string): Date {
  return period === 'month' ? zonedMonthStart(now, timeZone) : zonedDayStart(now, timeZone, -((zonedWeekday(now, timeZone) + 6) % 7));
}

/**
 * XP zdobyte od `since`, tylko osoby z wynikiem > 0; `user` to ten sam warunek na osobach co w rankingu. Dziennika XP nie ma - składamy
 * je z dat i kwot, z których przyznaje je `awardCourseCompletion`: ukończone moduły (także powtórzone), premia za 100% i odznaki z
 * `xpReward` (także później wycofane - XP zostało). Znane ograniczenia: odznaka przyznana wstecznie (D-111) nie dała XP, a ma dawną datę
 * zdobycia - wliczy się, gdy ta data wypada w okresie; tak samo ukończenie zapisane z pominięciem `awardCourseCompletion` (dziś
 * aplikacja nie ma takiej ścieżki).
 */
export async function loadPeriodXp(
  tx: Prisma.TransactionClient,
  organizationId: string,
  user: Prisma.UserWhereInput,
  since: Date,
): Promise<Map<string, number>> {
  const completed = { organizationId, user, status: AssignmentStatus.COMPLETED, completedAt: { gte: since } };
  const completions = await tx.courseAssignment.groupBy({ by: ['userId'], where: completed, _count: { _all: true } });
  const perfect = await tx.courseAssignment.groupBy({ by: ['userId'], where: { ...completed, score: 100 }, _count: { _all: true } });
  const unlocked = await tx.userBadge.findMany({
    where: { organizationId, user, unlockedAt: { gte: since }, badge: { xpReward: { gt: 0 } } },
    select: { userId: true, badge: { select: { xpReward: true } } },
  });
  const xp = new Map<string, number>();
  const add = (id: string, amount: number) => xp.set(id, (xp.get(id) ?? 0) + amount);
  completions.forEach((row) => add(row.userId, row._count._all * COURSE_COMPLETION_XP));
  perfect.forEach((row) => add(row.userId, row._count._all * PERFECT_SCORE_XP));
  unlocked.forEach((row) => add(row.userId, row.badge.xpReward));
  return xp;
}

/**
 * Id pierwszych LEADERBOARD_LIMIT osób okresu w porządku rankingu całościowego (XP malejąco, data konta, id). Przy remisie na ostatnim
 * miejscu kandydatów bywa dużo (całe szkolenie obowiązkowe = po 100 XP), dlatego pobieramy dla nich samo id i datę konta.
 */
export async function periodTopIds(tx: Prisma.TransactionClient, where: Prisma.UserWhereInput, xp: Map<string, number>): Promise<string[]> {
  const values = [...xp.values()].sort((a, b) => b - a);
  const cutoff = values[Math.min(values.length, LEADERBOARD_LIMIT) - 1];
  if (cutoff === undefined) return [];
  const ids = [...xp].filter(([, value]) => value >= cutoff).map(([id]) => id);
  const candidates = await tx.user.findMany({ where: { ...where, id: { in: ids } }, select: { id: true, createdAt: true } });
  const xpOf = (id: string) => xp.get(id) ?? 0;
  return candidates
    .sort((a, b) => xpOf(b.id) - xpOf(a.id) || a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
    .slice(0, LEADERBOARD_LIMIT)
    .map((user) => user.id);
}

/**
 * Ukończone moduły katalogu przy wpisach („3/8 modułów”): różne kursy ukończone kiedykolwiek (restart nie cofa, D-069). Mianownik - liczba
 * modułów katalogu - jest dla wszystkich taki sam. CELOWO nie liczymy przypisań: kliknięcie w symulację phishingową dokłada przypisanie
 * (PHISHING_CLICK, AUTO_CLICK), więc „3/4” zamiast „3/3” zdradzałoby współpracownikom, kto kliknął (D-247 ukrywa to nawet przed adminem).
 */
export async function loadCompletedModules(
  tx: Prisma.TransactionClient,
  organizationId: string,
  userIds: string[],
  catalogIds: string[],
): Promise<Map<string, number>> {
  if (userIds.length === 0 || catalogIds.length === 0) return new Map();
  const rows = await tx.courseAssignment.findMany({
    where: { organizationId, userId: { in: userIds }, courseId: { in: catalogIds }, status: AssignmentStatus.COMPLETED },
    select: { userId: true, courseId: true },
    distinct: ['userId', 'courseId'],
  });
  const result = new Map<string, number>();
  rows.forEach((row) => result.set(row.userId, (result.get(row.userId) ?? 0) + 1));
  return result;
}
