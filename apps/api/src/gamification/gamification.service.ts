import { BadRequestException, Injectable } from '@nestjs/common';
import { AssignmentStatus, Badge, Prisma, Role, UserStatus } from '@prisma/client';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { toResolved } from '../courses/course-versions';
import { readProgress } from '../courses/progress';
import { initialsFromEmail } from './initials.util';
import { currentLevelProgressPercent, levelForXp, xpForNextLevel } from './level.util';
import { Module2Facts, completionAchievements, easterEggAchievements, module2Facts, progressFacts, secretEndingAchievements } from './achievements';
import {
  ACHIEVEMENT_CODES,
  ACHIEVEMENTS_SYNC_VERSION,
  AchievementCode,
  COURSE_COMPLETION_XP,
  LEADERBOARD_LIMIT,
  LEADERBOARD_MIN_PEOPLE,
  LeaderboardPeriod,
  LeaderboardScope,
  MAX_PINNED_ACHIEVEMENTS,
  MODULE_1_SLUG,
  MODULE_2_SLUG,
  PIN_LIMIT_MESSAGE,
  SECRET_LOCKED_ICON,
  PERFECT_SCORE_XP,
  THREE_CASES_COUNT,
} from './gamification.constants';
import { ContentLocale, choosePlayerLocale, localizeContent, parseAcceptLanguage } from '@cyberszkolo/content';
import { SECRET_ACHIEVEMENT_LABEL, localizedBadgeTexts, localizedIcon } from './achievement-texts';
import { ACTIVITY_PAGE_SIZE, ActivityItem, mergeActivity, olderThan, parseActivityCursor } from './activity';
import { BadgeListItemDto } from './dto/badge-list-item.dto';
import { LeaderboardDto, LeaderboardEntryDto, PinnedAchievementDto } from './dto/leaderboard-entry.dto';
import { DepartmentLeaderboardDto, DepartmentPeriod } from './dto/department-leaderboard.dto';
import { buildLeague, leagueCompletions, quarterRange } from '../dashboard/dashboard-standing';
import { safeTimeZone, zonedDayStart, zonedMonthStart, zonedWeekday } from '../common/zoned-day';
import { UserGamificationSummaryDto } from './dto/user-gamification-summary.dto';

/** Data z postępu albo null (brak, śmieci albo data „zero” z formatu sprzed silnika - readProgress wstawia wtedy 1970). */
function validDate(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) || date.getTime() <= 0 ? null : date;
}

/** Początek okresu rankingu (D-346) w strefie organizacji: 1. dzień miesiąca albo poniedziałek, północ. */
export function leaderboardPeriodStart(period: Exclude<LeaderboardPeriod, 'all'>, now: Date, timeZone: string): Date {
  return period === 'month' ? zonedMonthStart(now, timeZone) : zonedDayStart(now, timeZone, -((zonedWeekday(now, timeZone) + 6) % 7));
}

export interface CourseCompletionResult {
  xpGained: number;
  newLevel: number;
  // Poziom SPRZED tego przyznania XP (fix/course-finish-flow) - bez awansu front podpisuje nim pasek („Poziom {previousLevel}”),
  // po awansie pasek dostaje „Poziom {newLevel}” (B-153). Nie zakładamy newLevel-1: przy bardzo niskim poziomie start (progi
  // level.util.ts rosną kwadratowo) pojedyncze ukończenie kursu w teorii mogłoby przeskoczyć więcej niż jeden poziom.
  previousLevel: number;
  // true tylko gdy newLevel > poziom SPRZED tego przyznania XP - ekran zamknięcia (CaseClosedScreen) pokazuje
  // komunikat „Awans na poziom N!” tylko wtedy.
  leveledUp: boolean;
  unlockedBadges: Badge[];
  // Pasek poziomu "przed -> po" (CaseClosedScreen, D-090): procent 0..100 w SKALI POZIOMU SPRZED tego przyznania XP -
  // przy awansie `After` jest przycięty do 100. Po B-153 web przy awansie używa `levelProgressNewPercent`; te dwa pola
  // to pasek bez awansu i zgodność ze starszym webem. Liczone tu (nie na froncie), żeby wzór poziomu (level.util.ts)
  // miał jedno źródło prawdy.
  levelProgressBeforePercent: number;
  levelProgressAfterPercent: number;
  // Postęp 0..100 w skali NOWEGO poziomu po tym przyznaniu XP (B-153): po awansie ekran zamknięcia pokazuje „Poziom {newLevel}” i pasek
  // od 0 do tej wartości; bez awansu równy `levelProgressAfterPercent`. Ten sam wzór (level.util.ts) - web go nie liczy.
  levelProgressNewPercent: number;
  // XP gracza PO tym przyznaniu (B-211) - podpis „razem N XP” pod kafelkiem punktów na ekranie końca modułu. Własne konto gracza.
  totalXp: number;
}

@Injectable()
export class GamificationService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  /**
   * Wołane WYŁĄCZNIE z CoursesService.submitBlockProgress, w TEJ SAMEJ
   * transakcji co oznaczenie CourseAssignment jako COMPLETED (stąd `tx`
   * przekazany z zewnątrz, nie własny runInOrgContext) - XP/level/odznaki
   * muszą być spójne z faktem ukończenia kursu, nie osobnym, potencjalnie
   * niespójnym krokiem (patrz plan architektury z tej sesji: świadomie NIE
   * event emitter, dokładnie z tego powodu).
   */
  async awardCourseCompletion(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
    options: {
      score: number | null;
      courseSlug: string | null;
      // Moduł 2 (D-124): fakty z bloków tego podejścia (CoursesService liczy je z postępu i treści wersji).
      module2?: Module2Facts;
      // Przypisanie właśnie ukończone - wyłączone z przyznania wstecznego (jego osiągnięcia idą niżej, „na żywo”, z XP).
      assignmentId: string;
    },
  ): Promise<CourseCompletionResult> {
    const { assignmentId, ...facts } = options;
    // Ukończenia jednego użytkownika po kolei (D-202, security review): dwa kursy ukończone naraz (dwie karty) widziałyby tylko własne,
    // niezatwierdzone ukończenie i żadne nie przyznałoby „Trzech spraw”/„Kompletu” (a sync jest już na bieżącej wersji - odznaka
    // przepadłaby). Blokada wiersza użytkownika do końca transakcji: drugie ukończenie czeka i potem widzi zatwierdzone pierwsze.
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId} AND "organizationId" = ${organizationId} FOR UPDATE`;
    let xpGained = COURSE_COMPLETION_XP;
    if (facts.score === 100) {
      xpGained += PERFECT_SCORE_XP;
    }

    // Najpierw przyznanie wsteczne z WCZEŚNIEJSZYCH podejść (bez XP): kto ukończył kurs przed wdrożeniem osiągnięć, dostaje
    // First Case Closed z tamtą datą i bez XP - tak samo, jak gdyby najpierw wszedł na profil.
    await this.syncAchievements(tx, organizationId, userId, assignmentId);

    // Liczony PO tym, jak CoursesService.submitBlockProgress już zapisał ten CourseAssignment jako COMPLETED (ta sama
    // transakcja, ta kolejność) - właśnie ukończony kurs jest wliczony. Bez filtra archivedAt (D-069): historia ukończeń.
    const completedCount = await tx.courseAssignment.count({
      where: { organizationId, userId, status: AssignmentStatus.COMPLETED },
    });
    const progress = await this.courseProgressFacts(tx, organizationId, userId);
    const candidateCodes = completionAchievements({ completedCount, ...facts, ...progress });

    const unlockedBadges: Badge[] = [];
    for (const code of candidateCodes) {
      const badge = await this.tryUnlockBadge(tx, organizationId, userId, code);
      if (badge) {
        unlockedBadges.push(badge);
        xpGained += badge.xpReward;
      }
    }

    // `data` poniżej celowo nie dotyka `level` - `updatedUser.level` w
    // odpowiedzi to więc wciąż poziom SPRZED tego przyznania XP, bez
    // potrzeby osobnego odczytu przed update'em.
    const updatedUser = await tx.user.update({
      where: { id: userId },
      data: { xp: { increment: xpGained } },
    });
    const previousLevel = updatedUser.level;
    const newLevel = levelForXp(updatedUser.xp);
    if (newLevel !== previousLevel) {
      await tx.user.update({ where: { id: userId }, data: { level: newLevel } });
    }

    const xpBefore = updatedUser.xp - xpGained;
    const levelProgressBeforePercent = currentLevelProgressPercent(xpBefore, previousLevel);
    const levelProgressAfterPercent =
      newLevel > previousLevel ? 100 : currentLevelProgressPercent(updatedUser.xp, previousLevel);
    const levelProgressNewPercent = currentLevelProgressPercent(updatedUser.xp, newLevel);

    return {
      xpGained,
      newLevel,
      previousLevel,
      leveledUp: newLevel > previousLevel,
      unlockedBadges,
      levelProgressBeforePercent,
      levelProgressAfterPercent,
      levelProgressNewPercent,
      totalXp: updatedUser.xp,
    };
  }

  /**
   * Język osiągnięć oglądającego (poprawki m3, pkt c): ten sam co język szkoleń (D-133) - ustawienie konta, potem Accept-Language
   * przekazany przez BFF, potem EN. organizationId/userId z JWT; zapytanie w kontekście organizacji (RLS).
   */
  private async viewerLocale(tx: Prisma.TransactionClient, organizationId: string, userId: string, acceptLanguage?: string): Promise<ContentLocale> {
    const user = await tx.user.findFirst({ where: { id: userId, organizationId }, select: { contentLocale: true } });
    return choosePlayerLocale(user?.contentLocale ?? null, parseAcceptLanguage(acceptLanguage));
  }

  async getMyGamificationSummary(organizationId: string, userId: string, acceptLanguage?: string): Promise<UserGamificationSummaryDto> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Karta na /courses pokazuje osiągnięcia - przyznanie wsteczne także tu (raz na użytkownika), nie dopiero na profilu.
      await this.syncAchievements(tx, organizationId, userId);
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { xp: true, level: true, avatarUrl: true, contentLocale: true },
      });
      const locale = choosePlayerLocale(user.contentLocale, parseAcceptLanguage(acceptLanguage));
      // Wycofane odznaki sprzed D-111 znikają z UI (wiersze i XP zostają).
      const unlocked = await tx.userBadge.findMany({
        where: { organizationId, userId, badge: { retiredAt: null } },
        include: { badge: true },
        orderBy: { unlockedAt: 'desc' },
      });

      return {
        avatarUrl: user.avatarUrl,
        xp: user.xp,
        level: user.level,
        nextLevelXp: xpForNextLevel(user.level),
        currentLevelProgressPercent: currentLevelProgressPercent(user.xp, user.level),
        badges: unlocked.map((userBadge) => ({
          code: userBadge.badge.code,
          title: localizedBadgeTexts(userBadge.badge, locale).title,
          description: localizedBadgeTexts(userBadge.badge, locale).description,
          icon: localizedIcon(userBadge.badge.icon, locale) ?? userBadge.badge.icon,
          xpReward: userBadge.badge.xpReward,
          unlockedAt: userBadge.unlockedAt,
        })),
      };
    });
  }

  /**
   * Oś czasu „Działania” WŁASNEGO profilu (D-307): zdobyte odznaki, ukończone moduły i zgłoszone symulacje, od najnowszych, po
   * ACTIVITY_PAGE_SIZE na stronę. organizationId i userId wyłącznie z JWT; każde źródło filtrowane po obu (plus RLS). Z symulacji
   * tylko typ i chwila zgłoszenia - bez kampanii, szablonu i treści maila (pracownik wie już, że to była symulacja: odpowiedź
   * zgłoszenia, isSimulation). XP: moduł - jak przy ukończeniu (100 + 50 za 100%); odznaka - jej nagroda (odznaki przyznane wstecznie
   * XP nie dały, ale tego system nie zapisuje).
   */
  async listActivity(organizationId: string, userId: string, before: string | undefined, acceptLanguage?: string): Promise<{ items: ActivityItem[]; nextCursor: string | null }> {
    const cursor = parseActivityCursor(before);
    const take = ACTIVITY_PAGE_SIZE + 1;
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { contentLocale: true } });
      const locale = choosePlayerLocale(user.contentLocale, parseAcceptLanguage(acceptLanguage));
      const [badges, completions, reports] = await Promise.all([
        tx.userBadge.findMany({
          where: { organizationId, userId, badge: { retiredAt: null }, ...olderThan('BADGE', 'unlockedAt', cursor) },
          select: { id: true, unlockedAt: true, badge: { select: { code: true, title: true, description: true, conditionText: true, icon: true, xpReward: true } } },
          orderBy: [{ unlockedAt: 'desc' }, { id: 'desc' }],
          take,
        }),
        // Bez filtra archivedAt (D-069): ukończenie sprzed restartu to też historia.
        tx.courseAssignment.findMany({
          where: { organizationId, userId, status: AssignmentStatus.COMPLETED, completedAt: { not: null }, ...olderThan('MODULE_COMPLETED', 'completedAt', cursor) },
          select: { id: true, completedAt: true, score: true, course: { select: { id: true, title: true, thumbnail: true } } },
          orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
          take,
        }),
        tx.phishingCampaignRecipient.findMany({
          where: { organizationId, userId, reportedAt: { not: null }, ...olderThan('SIMULATION_REPORTED', 'reportedAt', cursor) },
          select: { id: true, reportedAt: true },
          orderBy: [{ reportedAt: 'desc' }, { id: 'desc' }],
          take,
        }),
      ]);

      return mergeActivity([
        badges.map((row) => ({
          key: `BADGE:${row.id}`,
          type: 'BADGE' as const,
          at: row.unlockedAt,
          title: localizedBadgeTexts(row.badge, locale).title,
          icon: localizedIcon(row.badge.icon, locale) ?? row.badge.icon,
          thumbnail: null,
          courseId: null,
          xp: row.badge.xpReward > 0 ? row.badge.xpReward : null,
        })),
        completions.map((row) => ({
          key: `MODULE_COMPLETED:${row.id}`,
          type: 'MODULE_COMPLETED' as const,
          at: row.completedAt as Date,
          title: row.course.title,
          icon: null,
          thumbnail: row.course.thumbnail,
          courseId: row.course.id,
          xp: COURSE_COMPLETION_XP + (row.score === 100 ? PERFECT_SCORE_XP : 0),
        })),
        reports.map((row) => ({
          key: `SIMULATION_REPORTED:${row.id}`,
          type: 'SIMULATION_REPORTED' as const,
          at: row.reportedAt as Date,
          title: null,
          icon: null,
          thumbnail: null,
          courseId: null,
          xp: null,
        })),
      ]);
    });
  }

  /**
   * Osiągnięcia (D-111) ze stanem zdobycia. Najpierw przyznanie wsteczne (syncAchievements) - tak użytkownik, który spełnił
   * warunek przed wdrożeniem osiągnięć (także wyróżnienie easter egga z Q), widzi je od pierwszego wejścia na profil.
   * Tajne i niezdobyte: bez kodu, nazwy, opisu, warunku i grafiki zdobytej - tylko ranga i grafika zablokowana („???”).
   */
  async listBadgesWithUnlockStatus(organizationId: string, userId: string, acceptLanguage?: string): Promise<BadgeListItemDto[]> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      await this.syncAchievements(tx, organizationId, userId);
      const [badges, unlockedRows, user] = await Promise.all([
        tx.badge.findMany({ where: { retiredAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
        tx.userBadge.findMany({ where: { organizationId, userId } }),
        tx.user.findUniqueOrThrow({ where: { id: userId }, select: { pinnedAchievements: true, contentLocale: true } }),
      ]);
      const locale = choosePlayerLocale(user.contentLocale, parseAcceptLanguage(acceptLanguage));
      const unlockedByBadgeId = new Map(unlockedRows.map((row) => [row.badgeId, row.unlockedAt]));

      return badges.map((badge, index): BadgeListItemDto => {
        const unlockedAt = unlockedByBadgeId.get(badge.id) ?? null;
        // Pozycja na profilu (1..3) - tylko zdobyte (zapis i tak przyjmuje wyłącznie zdobyte).
        const pinIndex = unlockedAt === null ? -1 : user.pinnedAchievements.indexOf(badge.code);
        const common = {
          rank: badge.rank,
          hidden: badge.hidden,
          xpReward: badge.xpReward,
          isUnlocked: unlockedAt !== null,
          unlockedAt,
          pinned: pinIndex >= 0 ? pinIndex + 1 : null,
        };
        if (badge.hidden && unlockedAt === null) {
          return {
            ...common,
            code: `secret-${index + 1}`,
            title: null,
            description: null,
            conditionText: null,
            scope: null,
            // Grafika zablokowana tajnego ma neutralną nazwę pliku (osiagniecie-tajne-zablokowane) - nazwa nic nie zdradza; bez `lockedIcon`
            // też neutralna, nigdy `badge.icon` (D-111).
            icon: localizedIcon(badge.lockedIcon ?? SECRET_LOCKED_ICON, locale) ?? SECRET_LOCKED_ICON,
            lockedIcon: localizedIcon(badge.lockedIcon, locale),
            xpReward: 0,
          };
        }
        const texts = localizedBadgeTexts(badge, locale);
        return {
          ...common,
          code: badge.code,
          title: texts.title,
          description: texts.description,
          conditionText: texts.conditionText,
          scope: badge.scope,
          icon: localizedIcon(badge.icon, locale) ?? badge.icon,
          lockedIcon: localizedIcon(badge.lockedIcon, locale),
        };
      });
    });
  }

  /**
   * Osiągnięcia za easter eggi obejrzane w zapisie stanu sceny (CoursesService.exploreBlock, D-199) albo zapisane zapisem bloku
   * (submitBlockProgress - zapasowo), zawsze w transakcji wołającego. Bez XP (D-100). Zwraca WYŁĄCZNIE nowo zdobyte (createMany
   * skipDuplicates): /explore oddaje je klientowi (okienko odznaki tylko przy pierwszym zdobyciu), zapis bloku - nie.
   */
  async awardEasterEggAchievements(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
    courseSlug: string | null,
    easterEggs: readonly string[] | undefined,
  ): Promise<Badge[]> {
    const unlocked: Badge[] = [];
    for (const code of easterEggAchievements(courseSlug, easterEggs)) {
      const badge = await this.tryUnlockBadge(tx, organizationId, userId, code);
      if (badge) unlocked.push(badge);
    }
    return unlocked;
  }

  /**
   * Off the Record (D-120/D-124): ukryte zakończenie webinaru zapisane TYM zapisem bloku OSINT (`secretEndings`) - jak easter egg: od razu
   * przy zapisie bloku, w tej samej transakcji, bez XP i bez wpływu na wynik (wyróżnienie notatnik pokazał już w chwili wysłuchania).
   */
  async awardSecretEndingAchievements(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
    courseSlug: string | null,
    secretEndings: readonly string[] | undefined,
  ): Promise<Badge[]> {
    const unlocked: Badge[] = [];
    for (const code of secretEndingAchievements(courseSlug, secretEndings)) {
      const badge = await this.tryUnlockBadge(tx, organizationId, userId, code);
      if (badge) unlocked.push(badge);
    }
    return unlocked;
  }

  /**
   * Przyznanie wsteczne (backfill, D-111): osiągnięcia, których warunek użytkownik spełnił PRZED wdrożeniem osiągnięć (także
   * wyróżnienie easter egga z Q). Raz na użytkownika i wersję zasad (`users.achievementsSyncVersion`) - potem wszystko
   * przyznaje ścieżka „na żywo”, więc wejście na profil nie czyta za każdym razem historii przypisań. Idempotentne
   * (unikalność userId+badgeId, ON CONFLICT DO NOTHING), bez XP (XP za te ukończenia przyznano już wtedy), data zdobycia =
   * moment spełnienia warunku. Wyłącznie w kontekście organizacji użytkownika (RLS; `user_badges` ma FORCE RLS bez wyjątku
   * bypass) - bez zapytań międzyorganizacyjnych.
   *
   * `excludeAssignmentId`: przypisanie właśnie ukończone (awardCourseCompletion) - osiągnięcia za JEGO ukończenie idą „na żywo”
   * (z XP), a backfill ukończeń obejmuje tylko wcześniejsze podejścia (easter egg z bieżącego - tak, bez XP). Dzięki temu XP i data nie zależą od tego, czy użytkownik po wdrożeniu
   * najpierw wszedł na profil, czy ukończył kolejny kurs.
   */
  async syncAchievements(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
    excludeAssignmentId?: string,
  ): Promise<void> {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { achievementsSyncVersion: true } });
    if (user.achievementsSyncVersion >= ACHIEVEMENTS_SYNC_VERSION) return;

    const owned = await tx.userBadge.findMany({ where: { organizationId, userId }, select: { badge: { select: { code: true } } } });
    const have = new Set(owned.map((row) => row.badge.code));
    const missing = Object.values(ACHIEVEMENT_CODES).filter((code) => !have.has(code));

    if (missing.length > 0) {
      // Historia przypisań (także zarchiwizowanych restartem, D-069): ukończone oraz wszystkie z modułów 1 i 2 (easter egg i ukryte
      // zakończenie webinaru można znaleźć bez ukończenia kursu).
      const assignments = await tx.courseAssignment.findMany({
        where: {
          organizationId,
          userId,
          OR: [{ status: AssignmentStatus.COMPLETED }, { course: { slug: { in: [MODULE_1_SLUG, MODULE_2_SLUG] } } }],
        },
        select: {
          id: true,
          status: true,
          score: true,
          progress: true,
          completedAt: true,
          updatedAt: true,
          courseVersionId: true,
          courseId: true,
          course: { select: { slug: true } },
        },
      });

      const earnedAt = new Map<AchievementCode, Date>();
      const earn = (code: AchievementCode, at: Date) => {
        const current = earnedAt.get(code);
        if (!current || at < current) earnedAt.set(code, at);
      };

      for (const assignment of assignments) {
        const slug = assignment.course.slug;
        const progress = readProgress(assignment.progress);
        for (const entry of Object.values(progress.blocks) as unknown[]) {
          // Postęp zapisuje serwer, ale czytamy go obronnie: uszkodzony wpis nie może zablokować profilu (500 przy każdym wejściu).
          if (typeof entry !== 'object' || entry === null) continue;
          const { easterEggs, secretEndings, answeredAt } = entry as { easterEggs?: unknown; secretEndings?: unknown; answeredAt?: unknown };
          const at = validDate(answeredAt) ?? assignment.updatedAt;
          const strings = (list: unknown) => (Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : []);
          for (const code of easterEggAchievements(slug, strings(easterEggs))) earn(code, at);
          // Off the Record (D-124): ukryte zakończenie webinaru z postępu bloku OSINT - także w nieukończonym podejściu.
          for (const code of secretEndingAchievements(slug, strings(secretEndings))) earn(code, at);
        }
        // Bieżące (właśnie ukończone) przypisanie: jego ukończenie idzie „na żywo” (z XP), ale easter egg zapisany w nim PRZED
        // wdrożeniem osiągnięć (wyżej) przyznajemy tu - ścieżka „na żywo” sprawdza przy ukończeniu tylko warunki ukończenia.
        const isCurrent = excludeAssignmentId !== undefined && assignment.id === excludeAssignmentId;
        if (assignment.status !== AssignmentStatus.COMPLETED || isCurrent) continue;
        const completedAt = assignment.completedAt ?? assignment.updatedAt;
        // Dead Air i Perfect Pitch (moduł 2) wymagają treści (bloki liczy serwer z treści wersji przypiętej do tego podejścia); pierwsza
        // sprawa, Sprawa bez skazy i Full Transcript nie - od D-174 to sam wynik podejścia (także bez przypiętej wersji). Bez przypiętej
        // wersji (sprzed silnika treści) nie czytamy treści - wtedy bez Dead Air i Perfect Pitch.
        let module2: Module2Facts | undefined;
        const needsModule2 =
          slug === MODULE_2_SLUG && [ACHIEVEMENT_CODES.DEAD_AIR, ACHIEVEMENT_CODES.PERFECT_PITCH].some((code) => missing.includes(code));
        if (needsModule2 && assignment.courseVersionId) {
          const version = await tx.courseVersion.findUnique({ where: { id: assignment.courseVersionId } });
          try {
            if (version) module2 = module2Facts(progress, toResolved(version).blocks);
          } catch {
            // Uszkodzona treść wersji: bez osiągnięć zależnych od treści z tego podejścia, ale reszta przyznania działa.
          }
        }
        for (const code of completionAchievements({ completedCount: 1, score: assignment.score, courseSlug: slug, module2 })) {
          earn(code, completedAt);
        }
      }

      // Trzy sprawy i Komplet (D-202) - z całej historii ukończeń (bez podejścia właśnie ukończonego: jego wkład idzie „na żywo”, z XP).
      // Data = moment spełnienia warunku (D-111): dla każdego kursu najwcześniejsze ukończenie; Trzy sprawy - trzecie z nich w czasie,
      // Komplet - ostatni moduł katalogu. Powtórki i późniejsze kursy nie przesuwają daty.
      if (missing.includes(ACHIEVEMENT_CODES.THREE_CASES) || missing.includes(ACHIEVEMENT_CODES.ALL_CASES)) {
        const progress = await this.courseProgressFacts(tx, organizationId, userId, excludeAssignmentId);
        const firstDone = new Map<string, Date>();
        for (const a of assignments) {
          if (a.status !== AssignmentStatus.COMPLETED || a.id === excludeAssignmentId) continue;
          const at = a.completedAt ?? a.updatedAt;
          const current = firstDone.get(a.courseId);
          if (!current || at < current) firstDone.set(a.courseId, at);
        }
        const dates = [...firstDone.values()].sort((x, y) => x.getTime() - y.getTime());
        if (progress.distinctCompleted >= THREE_CASES_COUNT && dates[THREE_CASES_COUNT - 1]) earn(ACHIEVEMENT_CODES.THREE_CASES, dates[THREE_CASES_COUNT - 1]);
        if (progress.allModulesCompleted) {
          const catalog = await this.catalogModuleIds(tx);
          const last = catalog.map((id) => firstDone.get(id)).reduce<Date | null>((max, at) => (at && (max === null || at > max) ? at : max), null);
          if (last) earn(ACHIEVEMENT_CODES.ALL_CASES, last);
        }
      }

      for (const code of missing) {
        const at = earnedAt.get(code);
        if (at) await this.tryUnlockBadge(tx, organizationId, userId, code, at);
      }
    }

    await tx.user.update({ where: { id: userId }, data: { achievementsSyncVersion: ACHIEVEMENTS_SYNC_VERSION } });
  }

  /**
   * organizationId i userId (requestera) pochodzą WYŁĄCZNIE z JWT
   * (GamificationController) - nigdy z query. `scope=department` filtruje
   * dodatkowo po dziale REQUESTERA (nie przyjmuje departmentId od klienta),
   * a brak działu daje pusty ranking, nie błąd. `departmentId` (filtr na
   * ekranie, D-346) działa wyłącznie dla działów organizacji z JWT od 5
   * aktywnych osób; każdy inny - ta sama odpowiedź `available: false`.
   */
  async getLeaderboard(
    organizationId: string,
    userId: string,
    scope: LeaderboardScope,
    acceptLanguage?: string,
    filter: { period?: LeaderboardPeriod; departmentId?: string; now?: Date } = {},
  ): Promise<LeaderboardDto> {
    const period = filter.period ?? 'all';
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const empty = { total: 0, departments: [], top: [], me: null };
      // Ranking wyłączony przez admina organizacji (D-112): bez wpisów, klient chowa sekcję. `organizations` nie ma RLS - jawny
      // warunek na id organizacji z JWT.
      const organization = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { leaderboardEnabled: true, timezone: true } });
      if (!organization.leaderboardEnabled) return { enabled: false, available: false, ...empty };
      // Organizacja poniżej LEADERBOARD_MIN_PEOPLE aktywnych osób: ranking osób niedostępny (D-309) - przy kilku osobach miejsce
      // w rankingu to praktycznie wynik konkretnego kolegi. Konta operatorów platformy (SUPER_ADMIN) nie dobijają do progu (jak liga
      // działów, D-240).
      const countable = { organizationId, status: UserStatus.ACTIVE, role: { not: Role.SUPER_ADMIN } };
      const active = await tx.user.count({ where: countable });
      if (active < LEADERBOARD_MIN_PEOPLE) return { enabled: true, available: false, ...empty };

      // Działy od LEADERBOARD_MIN_PEOPLE aktywnych osób: lista do filtra i jedyne, których nazwę pokazujemy przy wpisie - jak liga
      // działów, która mniejszych nie pokazuje (inaczej ranking zdradzałby skład małego działu).
      const departmentSizes = await tx.user.groupBy({ by: ['departmentId'], where: { ...countable, departmentId: { not: null } }, _count: { _all: true } });
      const sizeOf = new Map(
        departmentSizes.flatMap((row) => (row.departmentId && row._count._all >= LEADERBOARD_MIN_PEOPLE ? [[row.departmentId, row._count._all] as const] : [])),
      );
      const departments =
        sizeOf.size === 0
          ? []
          : await tx.department.findMany({ where: { organizationId, id: { in: [...sizeOf.keys()] } }, select: { id: true, name: true }, orderBy: { name: 'asc' } });

      let departmentId: string | undefined;
      if (scope === 'department') {
        // Jawny filtr organizacji obok RLS (Zasada nr 1); pytający z JWT.
        const requester = await tx.user.findFirst({ where: { organizationId, id: userId }, select: { departmentId: true } });
        // Brak działu: ranking działu nie ma kogo pokazać - `available: true` z pustą listą (nie próg 5 osób).
        if (!requester?.departmentId) {
          return { enabled: true, available: true, ...empty, departments };
        }
        departmentId = requester.departmentId;
      } else {
        departmentId = filter.departmentId;
      }
      // Ten sam próg dla rankingu działu - mały dział to też kilka konkretnych osób. Dział z zapytania spoza listy (cudzy, nieistniejący,
      // za mały) wygląda dla klienta tak samo.
      if (departmentId !== undefined && !sizeOf.has(departmentId)) {
        return { enabled: true, available: false, ...empty, departments };
      }
      // Tylko konta AKTYWNE: zaproszeni/zaimportowani, którzy nigdy nie weszli na platformę, nie trafiają do rankingu (minimum
      // danych, D-112). Ta sama grupa osób co próg (`countable`): konta operatorów platformy nie zajmują miejsc w rankingu klienta.
      const scopeWhere = { ...countable, ...(departmentId ? { departmentId } : {}) };
      const select = {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        avatarUrl: true,
        level: true,
        xp: true,
        createdAt: true,
        pinnedAchievements: true,
        // Nazwa działu przy wpisie (makieta „ranking”, D-309) - bez id działu w odpowiedzi.
        departmentId: true,
        department: { select: { name: true } },
      } as const;

      // Okres (D-346): XP z bieżącego miesiąca/tygodnia zamiast sumy z konta; w rankingu tylko osoby, które coś w nim zdobyły.
      const periodXp = period === 'all' ? null : await this.periodXp(tx, organizationId, scopeWhere, period, safeTimeZone(organization.timezone), filter.now ?? new Date());
      const xpOf = (user: { id: string; xp: number }) => (periodXp ? (periodXp.get(user.id) ?? 0) : user.xp);

      const topUsers = periodXp
        ? await this.periodTop(tx, scopeWhere, periodXp, select)
        : await tx.user.findMany({
            where: scopeWhere,
            // xp desc jako główne kryterium, createdAt asc jako deterministyczny
            // tie-break (bez tego kolejność remisów byłaby niezdefiniowana i
            // migotałaby między odświeżeniami).
            // + id asc: pełny, jednoznaczny porządek także przy tym samym XP i dacie konta (import w jednej milisekundzie) - ten sam
            // porządek liczy pozycję pytającego niżej.
            orderBy: [{ xp: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
            take: LEADERBOARD_LIMIT,
            select,
          });

      // Miejsce przy remisie takie samo (D-309): 1 + liczba osób z WIĘKSZYM XP („1, 2, 2, 4”). Kolejność wierszy w remisie dalej
      // deterministyczna (createdAt, id), ale numer miejsca wspólny.
      const topRanks: number[] = [];
      topUsers.forEach((user, index) => {
        topRanks.push(index > 0 && xpOf(topUsers[index - 1]) === xpOf(user) ? topRanks[index - 1] : index + 1);
      });
      let meUser = topUsers.find((user) => user.id === userId) ?? null;
      let meRank = meUser ? topRanks[topUsers.indexOf(meUser)] : 0;
      // W okresie pytający bez XP nie ma miejsca (nikogo z zerem nie ma na liście).
      if (!meUser && (!periodXp || periodXp.has(userId))) {
        meUser = await tx.user.findFirst({ where: { ...scopeWhere, id: userId }, select });
        if (meUser) {
          const mine = xpOf(meUser);
          const ahead = periodXp ? [...periodXp.values()].filter((xp) => xp > mine).length : await tx.user.count({ where: { ...scopeWhere, xp: { gt: mine } } });
          meRank = ahead + 1;
        }
      }

      const listed = meUser && !topUsers.includes(meUser) ? [...topUsers, meUser] : topUsers;
      const modulesByUser = await this.modulesFor(
        tx,
        organizationId,
        listed.map((user) => user.id),
      );
      const pinnedByUser = await this.pinnedFor(tx, organizationId, userId, listed, await this.viewerLocale(tx, organizationId, userId, acceptLanguage));
      const toEntry = (user: (typeof listed)[number], rank: number): LeaderboardEntryDto => {
        const fallback = initialsFromEmail(user.email);
        return {
          rank,
          userId: user.id,
          firstName: user.firstName || fallback.firstName,
          // Pełne nazwisko (D-346, decyzja właściciela; wcześniej sam inicjał, D-112): ranking widzą wszyscy pracownicy organizacji.
          lastName: user.lastName?.trim() || null,
          // Inicjał do awatara i gdy konto nie ma nazwiska. Array.from: pierwszy znak Unicode (nie pół pary zastępczej).
          lastInitial: (Array.from(user.lastName?.trim() ?? '')[0] || fallback.lastName).toLocaleUpperCase('pl-PL'),
          avatarUrl: user.avatarUrl,
          department: user.departmentId && sizeOf.has(user.departmentId) ? (user.department?.name ?? null) : null,
          level: user.level,
          xp: xpOf(user),
          modules: modulesByUser.get(user.id) ?? { completed: 0, total: 0 },
          pinned: pinnedByUser.get(user.id) ?? [],
        };
      };

      return {
        enabled: true,
        available: true,
        total: departmentId === undefined ? active : (sizeOf.get(departmentId) ?? 0),
        departments,
        top: topUsers.map((user, index) => toEntry(user, topRanks[index])),
        me: meUser ? toEntry(meUser, meRank) : null,
      };
    });
  }

  /**
   * XP zdobyte w bieżącym miesiącu albo tygodniu (D-346), tylko osoby z wynikiem > 0. Dziennika XP nie ma - składamy je z tych samych
   * dat i kwot co oś czasu (D-307): ukończone moduły (także powtórzone) z premią za 100% i odznaki z `xpReward`. Odznaka przyznana
   * wstecznie (D-111) nie dała XP, a ma dawną datę zdobycia - wliczy się tylko, gdy ta data wypada w okresie. Liczy baza (groupBy),
   * warunek na osobach ten sam co w rankingu, obok jawnego `organizationId`.
   */
  private async periodXp(
    tx: Prisma.TransactionClient,
    organizationId: string,
    user: Prisma.UserWhereInput,
    period: Exclude<LeaderboardPeriod, 'all'>,
    timeZone: string,
    now: Date,
  ): Promise<Map<string, number>> {
    const since = leaderboardPeriodStart(period, now, timeZone);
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

  /** Pierwsze LEADERBOARD_LIMIT osób okresu w tym samym porządku co ranking całościowy (XP, data konta, id). */
  private async periodTop<S extends Prisma.UserSelect>(
    tx: Prisma.TransactionClient,
    where: Prisma.UserWhereInput,
    xp: Map<string, number>,
    select: S,
  ) {
    const order = [...xp.values()].sort((a, b) => b - a);
    const cutoff = order[Math.min(order.length, LEADERBOARD_LIMIT) - 1];
    if (cutoff === undefined) return [];
    // Osoby z XP co najmniej takim, jak ostatnie miejsce listy (przy remisie może ich być więcej niż limit); o kolejności remisu decyduje
    // porządek z bazy - sortowanie w JS jest stabilne.
    const ids = [...xp].filter(([, value]) => value >= cutoff).map(([id]) => id);
    const users = await tx.user.findMany({ where: { ...where, id: { in: ids } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select });
    const xpById = (user: unknown) => xp.get((user as { id: string }).id) ?? 0;
    return users.sort((a, b) => xpById(b) - xpById(a)).slice(0, LEADERBOARD_LIMIT);
  }

  /** „3/8 modułów” przy wpisach (D-346): aktywne przypisania osoby i ile z tych kursów ukończyła kiedykolwiek (restart nie cofa, D-069). */
  private async modulesFor(tx: Prisma.TransactionClient, organizationId: string, userIds: string[]): Promise<Map<string, { completed: number; total: number }>> {
    if (userIds.length === 0) return new Map();
    const rows = await tx.courseAssignment.findMany({
      where: { organizationId, userId: { in: userIds }, OR: [{ archivedAt: null }, { status: AssignmentStatus.COMPLETED }] },
      select: { userId: true, courseId: true, status: true, archivedAt: true },
    });
    const done = new Set(rows.filter((row) => row.status === AssignmentStatus.COMPLETED).map((row) => `${row.userId}:${row.courseId}`));
    const result = new Map<string, { completed: number; total: number }>();
    for (const row of rows) {
      if (row.archivedAt !== null) continue;
      const entry = result.get(row.userId) ?? { completed: 0, total: 0 };
      entry.total += 1;
      if (done.has(`${row.userId}:${row.courseId}`)) entry.completed += 1;
      result.set(row.userId, entry);
    }
    return result;
  }

  /**
   * Ranking działów dla pracownika (makieta „ranking”, D-309): ta sama liga co na dashboardzie admina (D-240, `buildLeague` - 100 pkt za
   * ukończone szkolenie na osobę, działy od 5 aktywnych osób, liga od 2 działów), w kwartale (strefa organizacji) albo za cały czas.
   * Organizacja i pytający wyłącznie z JWT; odpowiedź bez id działów i osób - nazwa, liczba osób, punkty na osobę i „Twój dział”.
   */
  async getDepartmentLeaderboard(organizationId: string, userId: string, period: DepartmentPeriod, now: Date = new Date()): Promise<DepartmentLeaderboardDto> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // `organizations` bez RLS - jawny warunek na id organizacji z JWT.
      const organization = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { leaderboardEnabled: true, timezone: true } });
      const timeZone = safeTimeZone(organization.timezone);
      const quarter = quarterRange(now, timeZone);
      const base = { period, quarter: { label: quarter.label, year: quarter.year } };
      if (!organization.leaderboardEnabled) return { ...base, enabled: false, departments: [] };

      const [members, departments, perUser, requester] = await Promise.all([
        tx.user.findMany({ where: { organizationId, status: UserStatus.ACTIVE, role: { not: Role.SUPER_ADMIN } }, select: { id: true, departmentId: true } }),
        tx.department.findMany({ where: { organizationId }, select: { id: true, name: true } }),
        // Ukończenia (także zarchiwizowane po powtórce), jak liga admina; w kwartale albo wszystkie. Zliczane w bazie po osobie (B-227):
        // wiersz na osobę zamiast wiersza na każde ukończenie organizacji (`period=all` nie ma granicy czasu).
        tx.courseAssignment.groupBy({
          by: ['userId'],
          where: {
            organizationId,
            status: AssignmentStatus.COMPLETED,
            ...(period === 'quarter' ? { completedAt: { gte: quarter.from, lt: quarter.to } } : { completedAt: { not: null } }),
          },
          _count: { _all: true },
        }),
        tx.user.findFirst({ where: { organizationId, id: userId }, select: { departmentId: true } }),
      ]);
      const league = buildLeague({ now, timeZone, enabled: true, members, departments, completions: leagueCompletions(perUser) });
      return {
        ...base,
        enabled: true,
        departments: league.departments.map((row) => ({
          name: row.name,
          people: row.people,
          pointsPerPerson: row.pointsPerPerson,
          mine: row.departmentId === requester?.departmentId,
        })),
      };
    });
  }

  /**
   * Przypięte osiągnięcia do pokazania przy nazwiskach (ranking): wyłącznie te, które dany użytkownik NADAL ma zdobyte
   * (`user_badges` tej organizacji) i które nie są wycofane - kolejność z profilu. Tajne (`hidden`) widzi po nazwie tylko
   * oglądający, który sam je zdobył; pozostali dostają zastępczą miniaturę „Tajne osiągnięcie” bez kodu, nazwy i grafiki
   * (niezmiennik tajności z D-111, pkt 4).
   */
  private async pinnedFor(
    tx: Prisma.TransactionClient,
    organizationId: string,
    viewerId: string,
    users: { id: string; pinnedAchievements: string[] }[],
    locale: ContentLocale,
  ): Promise<Map<string, PinnedAchievementDto[]>> {
    const withPins = users.filter((user) => user.pinnedAchievements.length > 0);
    const result = new Map<string, PinnedAchievementDto[]>();
    if (withPins.length === 0) return result;
    const ids = [...new Set([...withPins.map((user) => user.id), viewerId])];
    const owned = await tx.userBadge.findMany({
      where: { organizationId, userId: { in: ids }, badge: { retiredAt: null } },
      select: { userId: true, badge: { select: { code: true, title: true, description: true, conditionText: true, icon: true, rank: true, hidden: true } } },
    });
    const viewerOwns = new Set(owned.filter((row) => row.userId === viewerId).map((row) => row.badge.code));
    for (const user of withPins) {
      const mine = new Map(owned.filter((row) => row.userId === user.id).map((row) => [row.badge.code, row.badge]));
      result.set(
        user.id,
        user.pinnedAchievements.flatMap((code, index): PinnedAchievementDto[] => {
          const badge = mine.get(code);
          if (!badge) return [];
          if (badge.hidden && !viewerOwns.has(badge.code)) {
            return [{ code: `secret-${index + 1}`, title: localizeContent(SECRET_ACHIEVEMENT_LABEL, locale), icon: localizedIcon(SECRET_LOCKED_ICON, locale) ?? SECRET_LOCKED_ICON, rank: badge.rank }];
          }
          return [{ code: badge.code, title: localizedBadgeTexts(badge, locale).title, icon: localizedIcon(badge.icon, locale) ?? badge.icon, rank: badge.rank }];
        }),
      );
    }
    return result;
  }

  /**
   * Przypięte osiągnięcia użytkownika (D-112): zastępuje całą listę (przypięcie, odpięcie i zmiana kolejności to ten sam zapis).
   * Wyłącznie własne, ZDOBYTE i niewycofane osiągnięcia tej organizacji, bez duplikatów, maks. 3. userId/organizationId z JWT.
   */
  async setPinnedAchievements(organizationId: string, userId: string, codes: string[]): Promise<{ pinned: string[] }> {
    if (codes.length > MAX_PINNED_ACHIEVEMENTS) throw new BadRequestException(PIN_LIMIT_MESSAGE);
    if (new Set(codes).size !== codes.length) throw new BadRequestException('Osiągnięcie jest już przypięte.');
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      if (codes.length > 0) {
        const owned = await tx.userBadge.findMany({
          where: { organizationId, userId, badge: { code: { in: codes }, retiredAt: null } },
          select: { badge: { select: { code: true } } },
        });
        // Ten sam komunikat dla nieistniejącego, niezdobytego i tajnego niezdobytego kodu - bez podpowiedzi, co istnieje.
        if (owned.length !== codes.length) throw new BadRequestException('Możesz przypiąć tylko zdobyte osiągnięcia.');
      }
      await tx.user.update({ where: { id: userId }, data: { pinnedAchievements: codes } });
      return { pinned: codes };
    });
  }

  /**
   * Postęp w całym kursie (D-202): różne ukończone kursy użytkownika (także podejścia zarchiwizowane restartem, D-069 - historia ukończeń)
   * i czy wśród nich są wszystkie moduły katalogu. Przypisania - w transakcji wołającego pod RLS organizacji, z jawnym filtrem
   * organizationId/userId; katalog kursów (`courses`) jest globalny bez RLS - tylko identyfikatory modułów z treścią (`slug`).
   */
  private async courseProgressFacts(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
    excludeAssignmentId?: string,
  ): Promise<{ distinctCompleted: number; allModulesCompleted: boolean }> {
    const [completed, catalog] = await Promise.all([
      tx.courseAssignment.findMany({
        where: { organizationId, userId, status: AssignmentStatus.COMPLETED, ...(excludeAssignmentId ? { id: { not: excludeAssignmentId } } : {}) },
        select: { courseId: true },
        distinct: ['courseId'],
      }),
      this.catalogModuleIds(tx),
    ]);
    return progressFacts(
      completed.map((row) => row.courseId),
      catalog,
    );
  }

  /** Moduły katalogu (D-202): kursy z treścią z packages/content (`slug`), bez modułów podglądu `dev-*` - gdyby trafiły do bazy, nie blokują Kompletu. */
  private async catalogModuleIds(tx: Prisma.TransactionClient): Promise<string[]> {
    const rows = await tx.course.findMany({ where: { slug: { not: null }, NOT: { slug: { startsWith: 'dev-' } } }, select: { id: true } });
    return rows.map((row) => row.id);
  }

  /**
   * Zwraca osiągnięcie, jeśli udało się je PIERWSZY RAZ przyznać temu userowi, albo null (brak w katalogu, wycofane albo
   * już zdobyte). `skipDuplicates` (ON CONFLICT DO NOTHING) zamiast łapania P2002: błąd unikalności w Postgresie przerywa
   * całą transakcję, a współbieżne przyznanie tego samego osiągnięcia (np. dwa kursy ukończone naraz) jest tu normalne -
   * licznik wstawionych wierszy mówi, kto faktycznie przyznał (i tylko ten dolicza XP).
   */
  private async tryUnlockBadge(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
    code: string,
    unlockedAt?: Date,
  ): Promise<Badge | null> {
    const badge = await tx.badge.findUnique({ where: { code } });
    if (!badge || badge.retiredAt) {
      return null;
    }
    const created = await tx.userBadge.createMany({
      data: [{ userId, badgeId: badge.id, organizationId, ...(unlockedAt ? { unlockedAt } : {}) }],
      skipDuplicates: true,
    });
    return created.count === 1 ? badge : null;
  }
}
