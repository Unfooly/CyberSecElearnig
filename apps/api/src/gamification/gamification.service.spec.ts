import { Test, TestingModule } from '@nestjs/testing';
import { GamificationService } from './gamification.service';
import { leaderboardPeriodStart } from './leaderboard-queries';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { fullBlocks } from '@cyberszkolo/content/dist/fixtures';
import { Module2Facts, completionAchievements, easterEggAchievements, module2Facts, progressFacts, secretEndingAchievements } from './achievements';
import { ACHIEVEMENT_CODES, ACHIEVEMENTS_SYNC_VERSION, MODULE_1_SLUG, MODULE_2_SLUG, MODULE_4_SLUG } from './gamification.constants';
import type { Block } from '../courses/scoring/evaluate';

/** Kontekst ukończenia: domyślnie kurs spoza modułu 1. */
const opts = (overrides: {
  score: number | null;
  courseSlug?: string | null;
  module2?: Module2Facts;
}) => ({
  courseSlug: null,
  assignmentId: 'assignment-now',
  ...overrides,
});

/** Transakcja-atrapa: katalog osiągnięć, user_badges z ON CONFLICT DO NOTHING (skipDuplicates), XP/poziom użytkownika. */
function buildTx(options: {
  completedCount: number;
  existingBadgeCodes?: string[];
  retired?: string[];
  userXpBefore?: number;
  userLevelBefore?: number;
  // Wersja przyznania wstecznego użytkownika; domyślnie już przeszedł (backfill pomijany).
  syncVersion?: number;
  // D-202: ukończone kursy użytkownika (różne courseId - z `distinct`) i moduły katalogu (kursy ze `slug`).
  completedCourseIds?: string[];
  catalogCourseIds?: string[];
}) {
  const { completedCount, existingBadgeCodes = [], retired = [], userXpBefore = 0, userLevelBefore = 1, syncVersion = ACHIEVEMENTS_SYNC_VERSION } = options;
  const { completedCourseIds = [], catalogCourseIds = [] } = options;

  let currentXp = userXpBefore;
  let currentLevel = userLevelBefore;

  const catalog = [
    { id: 'badge-first-case', code: ACHIEVEMENT_CODES.FIRST_CASE_CLOSED, xpReward: 50 },
    { id: 'badge-flawless', code: ACHIEVEMENT_CODES.FLAWLESS_CASE, xpReward: 50 },
    { id: 'badge-curious', code: ACHIEVEMENT_CODES.CURIOUS_DETECTIVE, xpReward: 0 },
    { id: 'badge-dead-air', code: ACHIEVEMENT_CODES.DEAD_AIR, xpReward: 25 },
    { id: 'badge-perfect-pitch', code: ACHIEVEMENT_CODES.PERFECT_PITCH, xpReward: 25 },
    { id: 'badge-full-transcript', code: ACHIEVEMENT_CODES.FULL_TRANSCRIPT, xpReward: 50 },
    { id: 'badge-off-the-record', code: ACHIEVEMENT_CODES.OFF_THE_RECORD, xpReward: 0 },
    { id: 'badge-ask-it-first', code: ACHIEVEMENT_CODES.ASK_IT_FIRST, xpReward: 50 },
    { id: 'badge-three-cases', code: ACHIEVEMENT_CODES.THREE_CASES, xpReward: 50 },
    { id: 'badge-all-cases', code: ACHIEVEMENT_CODES.ALL_CASES, xpReward: 100 },
  ].map((badge) => ({ ...badge, retiredAt: retired.includes(badge.code) ? new Date() : null }));

  const alreadyUnlocked = new Set(existingBadgeCodes);

  return {
    // Blokada wiersza użytkownika na czas przyznania (D-202, równoległe ukończenia).
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'user-1' }]),
    courseAssignment: {
      count: jest.fn(() => completedCount),
      findMany: jest.fn((args: { distinct?: string[] }) => (args?.distinct ? completedCourseIds.map((courseId) => ({ courseId })) : [])),
    },
    course: { findMany: jest.fn(() => catalogCourseIds.map((id) => ({ id }))) },
    badge: {
      findUnique: jest.fn(({ where: { code } }: { where: { code: string } }) => catalog.find((b) => b.code === code) ?? null),
    },
    userBadge: {
      createMany: jest.fn(({ data }: { data: { badgeId: string }[]; skipDuplicates: boolean }) => {
        const badge = catalog.find((b) => b.id === data[0].badgeId)!;
        if (alreadyUnlocked.has(badge.code)) return { count: 0 };
        alreadyUnlocked.add(badge.code);
        return { count: 1 };
      }),
    },
    user: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ achievementsSyncVersion: syncVersion }),
      update: jest.fn(({ data }: { data: { xp?: { increment: number }; level?: number; achievementsSyncVersion?: number } }) => {
        if (data.xp) {
          currentXp += data.xp.increment;
        }
        if (data.level !== undefined) {
          currentLevel = data.level;
        }
        return { id: 'user-1', xp: currentXp, level: currentLevel };
      }),
    },
  };
}

describe('GamificationService', () => {
  let service: GamificationService;
  let runInOrgContext: jest.Mock;

  beforeEach(async () => {
    runInOrgContext = jest.fn();
    const module: TestingModule = await Test.createTestingModule({
      providers: [GamificationService, { provide: TenantPrismaService, useValue: { runInOrgContext } }],
    }).compile();

    service = module.get(GamificationService);
  });

  describe('awardCourseCompletion', () => {
    it('D-202 na żywo: trzeci różny kurs - Trzy sprawy; ostatni moduł katalogu - Komplet (z XP); liczy tylko ukończenia tego użytkownika w tej organizacji', async () => {
      const tx = buildTx({
        completedCount: 4,
        existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED],
        completedCourseIds: ['c1', 'c2', 'c3'],
        catalogCourseIds: ['c1', 'c2', 'c3'],
      });
      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 80 }));
      expect(result.unlockedBadges.map((b) => b.code).sort()).toEqual([ACHIEVEMENT_CODES.ALL_CASES, ACHIEVEMENT_CODES.THREE_CASES].sort());
      expect(result.xpGained).toBe(100 + 50 + 100);
      expect(tx.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-1', userId: 'user-1', status: 'COMPLETED' }), distinct: ['courseId'] }),
      );
      expect(tx.course.findMany).toHaveBeenCalledWith({ where: { slug: { not: null }, NOT: { slug: { startsWith: 'dev-' } } }, select: { id: true } });
      // Ukończenia jednego użytkownika po kolei: blokada jego wiersza przed odczytami.
      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.courseAssignment.findMany.mock.invocationCallOrder[0]);
    });

    it('D-202: konto z wersją 3 kończy trzeci różny kurs - backfill pomija bieżące podejście (bez odznaki), na żywo Trzy sprawy z XP', async () => {
      const tx = buildTx({ completedCount: 3, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED], syncVersion: 3 });
      const history = [
        { id: 'a1', courseId: 'c1', status: 'COMPLETED', score: 80, progress: null, completedAt: new Date('2026-10-01'), updatedAt: new Date('2026-10-01'), courseVersionId: null, course: { slug: null } },
        { id: 'a2', courseId: 'c2', status: 'COMPLETED', score: 80, progress: null, completedAt: new Date('2026-10-02'), updatedAt: new Date('2026-10-02'), courseVersionId: null, course: { slug: null } },
        { id: 'assignment-now', courseId: 'c3', status: 'COMPLETED', score: 80, progress: null, completedAt: new Date('2026-10-03'), updatedAt: new Date('2026-10-03'), courseVersionId: null, course: { slug: null } },
      ];
      // Atrapa honoruje `where.id.not` (wykluczenie bieżącego podejścia z backfillu) - bez niego backfill przyznałby odznakę bez XP.
      tx.courseAssignment.findMany = jest.fn((args: { distinct?: string[]; where?: { id?: { not?: string } } }) => {
        const rows = history.filter((row) => row.id !== args?.where?.id?.not);
        return args?.distinct ? [...new Set(rows.map((row) => row.courseId))].map((courseId) => ({ courseId })) : rows;
      }) as never;
      (tx as unknown as { userBadge: { findMany: jest.Mock } }).userBadge.findMany = jest.fn().mockResolvedValue([{ badge: { code: ACHIEVEMENT_CODES.FIRST_CASE_CLOSED } }]);
      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 80 }));
      expect(result.unlockedBadges.map((b) => b.code)).toEqual([ACHIEVEMENT_CODES.THREE_CASES]);
      expect(result.xpGained).toBe(100 + 50);
      // Jedna próba przyznania Trzech spraw - na żywo, bez daty z backfillu (pierwsza sprawa: próba trafia na duplikat, bez XP).
      const rows = tx.userBadge.createMany.mock.calls
        .map((call) => call[0].data[0] as { badgeId: string; unlockedAt?: Date })
        .filter((row) => row.badgeId === 'badge-three-cases');
      expect(rows).toHaveLength(1);
      expect(rows[0].unlockedAt).toBeUndefined();
    });

    it('D-202 na żywo: trzy podejścia do tego samego kursu nie dają Trzech spraw; moduł 4 na 100% - Najpierw pytam IT', async () => {
      const same = buildTx({ completedCount: 3, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED], completedCourseIds: ['c1'], catalogCourseIds: ['c1', 'c2'] });
      expect((await service.awardCourseCompletion(same as never, 'org-1', 'user-1', opts({ score: 80 }))).unlockedBadges).toEqual([]);
      const m4 = buildTx({ completedCount: 1, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED], completedCourseIds: ['c4'], catalogCourseIds: ['c1', 'c4'] });
      const result = await service.awardCourseCompletion(m4 as never, 'org-1', 'user-1', opts({ score: 100, courseSlug: MODULE_4_SLUG }));
      expect(result.unlockedBadges.map((b) => b.code)).toEqual([ACHIEVEMENT_CODES.ASK_IT_FIRST]);
    });

    it('przyznaje bazowe +100 XP za ukończenie kursu bez perfekcyjnego wyniku (pierwsza sprawa już zdobyta)', async () => {
      const tx = buildTx({ completedCount: 2, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED] });

      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 80 }));

      expect(result.xpGained).toBe(100);
      expect(tx.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { xp: { increment: 100 } },
      });
    });

    it('dolicza bonusowe +50 XP za wynik 100% (bez osiągnięcia spoza modułu 1)', async () => {
      const tx = buildTx({ completedCount: 2, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED] });

      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 100 }));

      expect(result.xpGained).toBe(150);
      expect(result.unlockedBadges).toEqual([]);
    });

    it('pierwsze ukończenie: First Case Closed (+50 XP osiągnięcia)', async () => {
      const tx = buildTx({ completedCount: 1 });

      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 80 }));

      expect(result.unlockedBadges.map((b) => b.code)).toEqual([ACHIEVEMENT_CODES.FIRST_CASE_CLOSED]);
      expect(result.xpGained).toBe(150);
    });

    it('NIE przyznaje drugi raz (ON CONFLICT DO NOTHING -> pomijane, bez podwójnego XP)', async () => {
      const tx = buildTx({ completedCount: 1, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED] });

      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 80 }));

      expect(result.unlockedBadges).toEqual([]);
      expect(result.xpGained).toBe(100);
    });

    it('moduł 1, 100% w tym podejściu: Flawless Case (bez warunku dowodów, D-174); 99% - nie', async () => {
      const full = await service.awardCourseCompletion(
        buildTx({ completedCount: 1 }) as never,
        'org-1',
        'user-1',
        opts({ score: 100, courseSlug: MODULE_1_SLUG }),
      );
      expect(full.unlockedBadges.map((b) => b.code)).toEqual([ACHIEVEMENT_CODES.FIRST_CASE_CLOSED, ACHIEVEMENT_CODES.FLAWLESS_CASE]);

      const missing = await service.awardCourseCompletion(
        buildTx({ completedCount: 1 }) as never,
        'org-1',
        'user-1',
        opts({ score: 99, courseSlug: MODULE_1_SLUG }),
      );
      expect(missing.unlockedBadges.map((b) => b.code)).toEqual([ACHIEVEMENT_CODES.FIRST_CASE_CLOSED]);
    });

    it('najpierw przyznanie wsteczne z WCZEŚNIEJSZYCH podejść (bez XP), potem „na żywo” za bieżące - XP nie zależy od kolejności wejść', async () => {
      // Ukończenie sprzed wdrożenia (inne przypisanie) + teraz kolejne: First Case Closed z backfillu (bez XP), więc tu nic nowego.
      const tx = {
        ...buildTx({ completedCount: 2, syncVersion: 0 }),
        courseAssignment: {
          count: jest.fn(() => 2),
          findMany: jest.fn().mockResolvedValue([
            { id: 'assignment-old', status: 'COMPLETED', score: 80, progress: null, completedAt: new Date('2026-09-01'), updatedAt: new Date('2026-09-01'), courseVersionId: null, course: { slug: null } },
            // Właśnie ukończone - jego ukończenie idzie „na żywo”, nie z backfillu.
            { id: 'assignment-now', status: 'COMPLETED', score: 80, progress: null, completedAt: new Date('2026-09-28'), updatedAt: new Date('2026-09-28'), courseVersionId: null, course: { slug: null } },
          ]),
        },
      };
      tx.userBadge = { ...tx.userBadge, findMany: jest.fn().mockResolvedValue([]) } as never;

      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 80 }));

      expect(tx.userBadge.createMany.mock.calls[0][0].data[0]).toMatchObject({ badgeId: 'badge-first-case', unlockedAt: new Date('2026-09-01') });
      expect(result.unlockedBadges).toEqual([]);
      expect(result.xpGained).toBe(100);
    });

    it('ukończenie teraz z easter eggiem zapisanym przed wdrożeniem: Curious Detective z backfillu (bez XP), First Case Closed na żywo (z XP)', async () => {
      const base = buildTx({ completedCount: 1, syncVersion: 0 });
      const tx = {
        ...base,
        userBadge: { ...base.userBadge, findMany: jest.fn().mockResolvedValue([]) },
        courseAssignment: {
          count: jest.fn(() => 1),
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'assignment-now',
              status: 'COMPLETED',
              score: 80,
              progress: {
                v: 2,
                blocks: { scena: { type: 'SCENE_HOTSPOTS', done: true, answeredAt: '2026-09-27T09:00:00Z', weight: 0, easterEggs: ['ciekawski-detektyw'] } },
                notes: [],
              },
              completedAt: new Date('2026-09-28'),
              updatedAt: new Date('2026-09-28'),
              courseVersionId: 'v1',
              course: { slug: MODULE_1_SLUG },
            },
          ]),
        },
      };

      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 80, courseSlug: MODULE_1_SLUG }));

      expect(tx.userBadge.createMany.mock.calls[0][0].data[0]).toMatchObject({ badgeId: 'badge-curious', unlockedAt: new Date('2026-09-27T09:00:00Z') });
      expect(result.unlockedBadges.map((b) => b.code)).toEqual([ACHIEVEMENT_CODES.FIRST_CASE_CLOSED]);
      expect(result.xpGained).toBe(150);
    });

    it('wycofana odznaka (retiredAt) nie jest przyznawana', async () => {
      const tx = buildTx({ completedCount: 1, retired: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED] });
      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 80 }));
      expect(result.unlockedBadges).toEqual([]);
      expect(tx.userBadge.createMany).not.toHaveBeenCalled();
    });

    it('awansuje na wyższy poziom po przekroczeniu progu XP (level 1 -> 2 przy xp>=100)', async () => {
      const tx = buildTx({ completedCount: 2, userXpBefore: 0, userLevelBefore: 1 });

      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 80 }));

      expect(result.newLevel).toBe(2);
      expect(result.previousLevel).toBe(1);
      expect(result.leveledUp).toBe(true);
      expect(tx.user.update).toHaveBeenCalledWith({ where: { id: 'user-1' }, data: { level: 2 } });
      // Pasek "przed -> po" (SummaryScreen): 0 XP sprzed = 0% starego poziomu (1); awans przycina "po" do 100 -
      // pasek pokazuje "napełnienie" starego poziomu, sam awans/numer nowego poziomu pokazuje leveledUp/newLevel.
      expect(result.levelProgressBeforePercent).toBe(0);
      expect(result.levelProgressAfterPercent).toBe(100);
      // B-153: w skali NOWEGO poziomu (2, próg 100..400): 100 (bazowe) + 50 (First Case Closed) = 150 XP = 50/300 = 17%.
      expect(result.levelProgressNewPercent).toBe(17);
      // B-211: XP gracza PO przyznaniu (0 + 150) - podpis „razem N XP” na ekranie końca.
      expect(result.totalXp).toBe(150);
    });

    it('NIE zapisuje poziomu drugi raz, jeśli XP nie przekroczyło progu następnego levelu, i leveledUp=false', async () => {
      const tx = buildTx({ completedCount: 2, userXpBefore: 500, userLevelBefore: 3, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED] });

      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 50 }));

      expect(result.leveledUp).toBe(false);
      const levelUpdateCalls = tx.user.update.mock.calls.filter((call) => call[0].data.level !== undefined);
      expect(levelUpdateCalls).toHaveLength(0);
      // Bez awansu: "przed"/"po" liczone w TEJ SAMEJ skali (poziom 3, próg 400..900) - 500 XP = 20%, +100 XP = 40%.
      expect(result.levelProgressBeforePercent).toBe(20);
      expect(result.levelProgressAfterPercent).toBe(40);
      // Bez awansu nowy poziom = stary - ta sama wartość co `After`.
      expect(result.levelProgressNewPercent).toBe(40);
      // B-211: suma XP konta PO przyznaniu (500 + 100), nie samo `xpGained`.
      expect(result.totalXp).toBe(600);
    });

    it('przeskakuje WIĘCEJ niż jeden poziom w jednym ukończeniu (previousLevel != newLevel-1), gdy suma XP+bonusy+osiągnięcia przebija próg kolejnego poziomu', async () => {
      // 199 XP + 100 (bazowe) + 50 (perfect score) + 50 (First Case Closed) + 50 (Flawless Case) = 449 XP -> poziom 3 (próg 400),
      // z poziomu 1 (zapisany poziom sprzed - np. po zmianie progów), NIE poziom 2.
      const tx = buildTx({ completedCount: 1, userXpBefore: 199, userLevelBefore: 1 });

      const result = await service.awardCourseCompletion(
        tx as never,
        'org-1',
        'user-1',
        opts({ score: 100, courseSlug: MODULE_1_SLUG }),
      );

      expect(result.previousLevel).toBe(1);
      expect(result.newLevel).toBe(3);
      expect(result.leveledUp).toBe(true);
      // Skok: newLevel (3) - previousLevel (1) > 1 - front (RewardCard.tsx) nie może zakładać newLevel===previousLevel+1.
      expect(result.newLevel - result.previousLevel).toBeGreaterThan(1);
      expect(tx.user.update).toHaveBeenCalledWith({ where: { id: 'user-1' }, data: { level: 3 } });
      expect(result.levelProgressAfterPercent).toBe(100);
      // B-153: postęp w poziomie 3 (próg 400..900): 449 XP = 49/500 = 10% (zaokrąglone).
      expect(result.levelProgressNewPercent).toBe(10);
    });

    it('B-153: dokładnie na progu nowego poziomu - postęp w nowym poziomie 0%', async () => {
      // 0 XP + 100 (bazowe), First Case Closed już zdobyte = 100 XP = start poziomu 2 (próg 100..400).
      const tx = buildTx({ completedCount: 2, userXpBefore: 0, userLevelBefore: 1, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED] });
      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 80 }));
      expect(result.newLevel).toBe(2);
      expect(result.leveledUp).toBe(true);
      expect(result.levelProgressNewPercent).toBe(0);
    });

    it('B-153: o 1 XP przed progiem następnego poziomu - postęp zaokrąglony do 100%, wciąż poziom 2', async () => {
      // 299 XP + 100 (bazowe) = 399 XP -> poziom 2 (próg 100..400): (399-100)/300 = 99,67% -> 100 po zaokrągleniu, ale wciąż poziom 2.
      const tx = buildTx({ completedCount: 2, userXpBefore: 299, userLevelBefore: 1, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED] });
      const result = await service.awardCourseCompletion(tx as never, 'org-1', 'user-1', opts({ score: 80 }));
      expect(result.newLevel).toBe(2);
      expect(result.leveledUp).toBe(true);
      expect(result.levelProgressNewPercent).toBe(100);
    });
  });

  describe('moduł 2 (D-124)', () => {
    const facts = (overrides: Partial<Module2Facts> = {}): Module2Facts => ({
      deadAir: false,
      perfectPitch: false,
      ...overrides,
    });

    it('ukończenie: Dead Air, Perfect Pitch i Full Transcript z XP osiągnięć; bez faktów albo inny kurs - nic', async () => {
      const tx = buildTx({ completedCount: 2, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED] });
      const result = await service.awardCourseCompletion(
        tx as never,
        'org-1',
        'user-1',
        opts({ score: 100, courseSlug: MODULE_2_SLUG, module2: facts({ deadAir: true, perfectPitch: true }) }),
      );
      expect(result.unlockedBadges.map((b) => b.code)).toEqual([
        ACHIEVEMENT_CODES.DEAD_AIR,
        ACHIEVEMENT_CODES.PERFECT_PITCH,
        ACHIEVEMENT_CODES.FULL_TRANSCRIPT,
      ]);
      // 100 za ukończenie + 50 za 100% + 25 + 25 + 50.
      expect(result.xpGained).toBe(250);

      const other = await service.awardCourseCompletion(
        buildTx({ completedCount: 2, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED] }) as never,
        'org-1',
        'user-1',
        opts({ score: 100, courseSlug: 'inny-kurs', module2: facts({ deadAir: true, perfectPitch: true }) }),
      );
      expect(other.unlockedBadges).toEqual([]);
    });

    it('Full Transcript: 100% w tym podejściu - bez warunku dowodów i bez faktów z treści (D-174); 99% albo inny kurs - nie', () => {
      const codes = (score: number | null, courseSlug = MODULE_2_SLUG, module2?: Module2Facts) =>
        completionAchievements({ completedCount: 1, score, courseSlug, module2 });
      expect(codes(100)).toContain(ACHIEVEMENT_CODES.FULL_TRANSCRIPT);
      expect(codes(100, MODULE_2_SLUG, facts())).toContain(ACHIEVEMENT_CODES.FULL_TRANSCRIPT);
      expect(codes(99)).not.toContain(ACHIEVEMENT_CODES.FULL_TRANSCRIPT);
      expect(codes(null)).not.toContain(ACHIEVEMENT_CODES.FULL_TRANSCRIPT);
      expect(codes(100, MODULE_1_SLUG)).not.toContain(ACHIEVEMENT_CODES.FULL_TRANSCRIPT);
    });

    it('Off the Record: przy zapisie bloku, raz, bez XP; tylko moduł 2 i id ukrytego zakończenia webinaru', async () => {
      const tx = buildTx({ completedCount: 0 });
      expect((await service.awardSecretEndingAchievements(tx as never, 'org-1', 'user-1', MODULE_2_SLUG, ['off-the-record'])).map((b) => b.code)).toEqual([
        ACHIEVEMENT_CODES.OFF_THE_RECORD,
      ]);
      expect(await service.awardSecretEndingAchievements(tx as never, 'org-1', 'user-1', MODULE_2_SLUG, ['off-the-record'])).toEqual([]);
      expect(await service.awardSecretEndingAchievements(tx as never, 'org-1', 'user-1', MODULE_1_SLUG, ['off-the-record'])).toEqual([]);
      expect(await service.awardSecretEndingAchievements(tx as never, 'org-1', 'user-1', MODULE_2_SLUG, undefined)).toEqual([]);
      expect(tx.user.update).not.toHaveBeenCalled();
      expect(secretEndingAchievements(MODULE_2_SLUG, ['inne'])).toEqual([]);
    });

    describe('module2Facts (postęp + treść)', () => {
      const blocks = Object.values(fullBlocks()) as unknown as Block[];
      const call = (path: string[], done = true) => ({ type: 'LIVE_CALL', done, weight: 1, answeredAt: '2026-09-29T10:00:00Z', path, timed: true });
      const progress = (entries: Record<string, unknown>, notes: string[] = []) => ({ v: 2 as const, blocks: entries as never, notes });

      it('Dead Air: dobre zakończenie, bez oddania informacji, najwyżej 3 kroki; tryb czasu bez znaczenia; nieukończony - nie', () => {
        expect(module2Facts(progress({ 'na-zywo': call(['oddzwonie']) }), blocks).deadAir).toBe(true);
        expect(module2Facts(progress({ 'na-zywo': call(['silence', 'rozlaczam']) }), blocks).deadAir).toBe(true);
        expect(module2Facts(progress({ 'na-zywo': { ...call(['jaka-liczba', 'rozlaczam']), timed: false } }), blocks).deadAir).toBe(true);
        expect(module2Facts(progress({ 'na-zywo': call(['sprawdze', 'nie-instaluje']) }), blocks).deadAir).toBe(false);
        expect(module2Facts(progress({ 'na-zywo': call(['jaka-liczba', 'wpisuje']) }), blocks).deadAir).toBe(false);
        expect(module2Facts(progress({ 'na-zywo': call(['oddzwonie'], false) }), blocks).deadAir).toBe(false);
        expect(module2Facts(progress({ 'na-zywo': { ...call([]), path: 'x' } }), blocks).deadAir).toBe(false);
      });

      it('Dead Air: dobre zakończenie po więcej niż 3 krokach - nie', () => {
        const long = {
          id: 'dlugi',
          type: 'LIVE_CALL',
          start: 'a',
          nodes: ['a', 'b', 'c'].map((id, i, all) => ({
            id,
            choices: [{ id: `dalej-${id}`, next: i < all.length - 1 ? all[i + 1] : '#dobre' }, { id: `zle-${id}`, next: '#zle' }],
          })),
          endings: [
            { id: 'dobre', outcome: 'good' },
            { id: 'zle', outcome: 'bad' },
          ],
        } as unknown as Block;
        const withSilence = { ...long, nodes: (long.nodes as { id: string }[]).map((n, i) => (i === 0 ? { ...n, silence: 'b' } : n)) } as Block;
        expect(module2Facts(progress({ dlugi: call(['dalej-a', 'dalej-b', 'dalej-c']) }), [long]).deadAir).toBe(true);
        expect(module2Facts(progress({ dlugi: call(['silence', 'dalej-b', 'dalej-c']) }), [withSilence]).deadAir).toBe(true);
        const four = {
          ...long,
          nodes: [...(long.nodes as object[]), { id: 'd', choices: [{ id: 'dalej-d', next: '#dobre' }, { id: 'zle-d', next: '#zle' }] }].map((n, i) =>
            i === 2 ? { ...(n as object), choices: [{ id: 'dalej-c', next: 'd' }, { id: 'zle-c', next: '#zle' }] } : n,
          ),
        } as unknown as Block;
        expect(module2Facts(progress({ dlugi: call(['dalej-a', 'dalej-b', 'dalej-c', 'dalej-d']) }), [four]).deadAir).toBe(false);
      });

      it('Perfect Pitch: wszystkie flagi z treści i zero fałszywych tapnięć', () => {
        const rec = (flagsHit: string[], falseTaps: number) => ({ type: 'CALL_RECORDING', done: true, weight: 1, answeredAt: '2026-09-29T10:00:00Z', flagsHit, falseTaps });
        expect(module2Facts(progress({ nagranie: rec(['s1', 's3'], 0) }), blocks).perfectPitch).toBe(true);
        expect(module2Facts(progress({ nagranie: rec(['s1', 's3'], 1) }), blocks).perfectPitch).toBe(false);
        expect(module2Facts(progress({ nagranie: rec(['s1'], 0) }), blocks).perfectPitch).toBe(false);
      });
    });

    it('przyznanie wsteczne: Off the Record z nieukończonego podejścia, Dead Air i Perfect Pitch z ukończonego (treść wersji), bez XP', async () => {
      const at = '2026-09-25T10:00:00Z';
      const completed = new Date('2026-09-26T10:00:00Z');
      const base = buildTx({ completedCount: 0, syncVersion: 1, existingBadgeCodes: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED] });
      const tx = {
        ...base,
        userBadge: { ...base.userBadge, findMany: jest.fn().mockResolvedValue([{ badge: { code: ACHIEVEMENT_CODES.FIRST_CASE_CLOSED } }]) },
        courseAssignment: {
          ...base.courseAssignment,
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'a-w-toku',
              status: 'IN_PROGRESS',
              score: null,
              progress: { v: 2, blocks: { osint: { type: 'OSINT_SPOT', done: true, answeredAt: at, weight: 1, marked: [], secretEndings: ['off-the-record'] } }, notes: [] },
              completedAt: null,
              updatedAt: new Date(at),
              courseVersionId: 'v2',
              course: { slug: MODULE_2_SLUG },
            },
            {
              id: 'a-ukonczone',
              status: 'COMPLETED',
              score: 80,
              progress: {
                v: 2,
                blocks: {
                  'na-zywo': { type: 'LIVE_CALL', done: true, answeredAt: at, weight: 1, path: ['oddzwonie'], timed: true },
                  nagranie: { type: 'CALL_RECORDING', done: true, answeredAt: at, weight: 1, flagsHit: ['s1', 's3'], falseTaps: 0 },
                },
                notes: [],
              },
              completedAt: completed,
              updatedAt: completed,
              courseVersionId: 'v2',
              course: { slug: MODULE_2_SLUG },
            },
          ]),
        },
        courseVersion: { findUnique: jest.fn().mockResolvedValue({ id: 'v2', version: 1, schemaVersion: 6, contentBlocks: Object.values(fullBlocks()) }) },
      };
      await service.syncAchievements(tx as never, 'org-1', 'user-1');
      const created = tx.userBadge.createMany.mock.calls.map((call) => call[0].data[0] as { badgeId: string; unlockedAt?: Date });
      expect(created.map((row) => row.badgeId).sort()).toEqual(['badge-dead-air', 'badge-off-the-record', 'badge-perfect-pitch']);
      expect(created.find((row) => row.badgeId === 'badge-off-the-record')!.unlockedAt).toEqual(new Date(at));
      expect(created.find((row) => row.badgeId === 'badge-dead-air')!.unlockedAt).toEqual(completed);
      expect(tx.user.update.mock.calls.map((call) => call[0].data)).toEqual([{ achievementsSyncVersion: ACHIEVEMENTS_SYNC_VERSION }]);
      expect(tx.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ OR: expect.arrayContaining([{ course: { slug: { in: [MODULE_1_SLUG, MODULE_2_SLUG] } } }]) }) }),
      );
    });
  });

  describe('awardEasterEggAchievements', () => {
    it('easter egg modułu 1 przyznaje Curious Detective raz; inny moduł albo brak wyróżnienia - nic', async () => {
      const tx = buildTx({ completedCount: 0 });
      const first = await service.awardEasterEggAchievements(tx as never, 'org-1', 'user-1', MODULE_1_SLUG, ['ciekawski-detektyw']);
      expect(first.map((b) => b.code)).toEqual([ACHIEVEMENT_CODES.CURIOUS_DETECTIVE]);
      expect(tx.userBadge.createMany).toHaveBeenCalledWith({
        data: [{ userId: 'user-1', badgeId: 'badge-curious', organizationId: 'org-1' }],
        skipDuplicates: true,
      });
      expect(await service.awardEasterEggAchievements(tx as never, 'org-1', 'user-1', MODULE_1_SLUG, ['ciekawski-detektyw'])).toEqual([]);
      expect(await service.awardEasterEggAchievements(tx as never, 'org-1', 'user-1', 'inny-modul', ['ciekawski-detektyw'])).toEqual([]);
      expect(await service.awardEasterEggAchievements(tx as never, 'org-1', 'user-1', MODULE_1_SLUG, undefined)).toEqual([]);
      // Bez XP (D-100: easter egg nie wpływa na XP).
      expect(tx.user.update).not.toHaveBeenCalled();
    });
  });

  describe('syncAchievements (przyznanie wsteczne)', () => {
    const moduleBlocks = [
      { id: 'scena', type: 'SCENE_HOTSPOTS', hotspots: [{ id: 'dowod', evidence: true, note: { text: 'Ślad' } }] },
    ];
    function syncTx(options: { owned?: string[]; assignments: Record<string, unknown>[]; syncVersion?: number }) {
      const tx = buildTx({ completedCount: 0, existingBadgeCodes: options.owned, syncVersion: options.syncVersion ?? 0 });
      return {
        ...tx,
        userBadge: {
          ...tx.userBadge,
          findMany: jest.fn().mockResolvedValue((options.owned ?? []).map((code) => ({ badge: { code } }))),
        },
        courseAssignment: { ...tx.courseAssignment, findMany: jest.fn().mockResolvedValue(options.assignments) },
        courseVersion: {
          findUnique: jest.fn().mockResolvedValue({ id: 'v1', version: 1, schemaVersion: 5, contentBlocks: moduleBlocks }),
        },
      };
    }
    const completedAt = new Date('2026-09-20T10:00:00Z');
    const module1 = (progress: unknown, score: number | null, status = 'COMPLETED') => ({
      id: 'assignment-old',
      status,
      score,
      progress,
      completedAt: status === 'COMPLETED' ? completedAt : null,
      updatedAt: completedAt,
      courseVersionId: 'v1',
      course: { slug: MODULE_1_SLUG },
    });

    it('kto spełnił warunki wcześniej, dostaje wszystkie trzy - z datą spełnienia warunku, bez XP; drugi bieg nic nie dodaje', async () => {
      const progress = {
        v: 2,
        blocks: { scena: { type: 'SCENE_HOTSPOTS', done: true, answeredAt: '2026-09-20T09:55:00Z', weight: 0, easterEggs: ['ciekawski-detektyw'] } },
        notes: ['scena.dowod'],
      };
      const tx = syncTx({ assignments: [module1(progress, 100)] });
      await service.syncAchievements(tx as never, 'org-1', 'user-1');
      const created = tx.userBadge.createMany.mock.calls.map((call) => call[0].data[0]);
      expect(created).toEqual(
        expect.arrayContaining([
          { userId: 'user-1', badgeId: 'badge-first-case', organizationId: 'org-1', unlockedAt: completedAt },
          { userId: 'user-1', badgeId: 'badge-flawless', organizationId: 'org-1', unlockedAt: completedAt },
          { userId: 'user-1', badgeId: 'badge-curious', organizationId: 'org-1', unlockedAt: new Date('2026-09-20T09:55:00Z') },
        ]),
      );
      expect(created).toHaveLength(3);
      // Bez XP; jedyny zapis użytkownika to znacznik przyznania wstecznego.
      expect(tx.user.update.mock.calls.map((call) => call[0].data)).toEqual([{ achievementsSyncVersion: ACHIEVEMENTS_SYNC_VERSION }]);
      // Zapytania wyłącznie w organizacji i dla użytkownika z wywołania.
      expect(tx.courseAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-1', userId: 'user-1' }) }));
    });

    it('znacznik: użytkownik po przyznaniu wstecznym (aktualna wersja) - nic nie czyta ani nie zapisuje', async () => {
      const tx = syncTx({ assignments: [module1({ v: 2, blocks: {}, notes: [] }, 100)], syncVersion: ACHIEVEMENTS_SYNC_VERSION });
      await service.syncAchievements(tx as never, 'org-1', 'user-1');
      expect(tx.userBadge.findMany).not.toHaveBeenCalled();
      expect(tx.courseAssignment.findMany).not.toHaveBeenCalled();
      expect(tx.user.update).not.toHaveBeenCalled();
    });

    it('wywołane z ukończenia: ukończenie bieżącego przypisania pominięte (idzie „na żywo”), ale jego easter egg sprzed wdrożenia przyznany', async () => {
      const progress = {
        v: 2,
        blocks: { scena: { type: 'SCENE_HOTSPOTS', done: true, answeredAt: '2026-09-20T09:55:00Z', weight: 0, easterEggs: ['ciekawski-detektyw'] } },
        notes: ['scena.dowod'],
      };
      const tx = syncTx({ assignments: [{ ...module1(progress, 100), id: 'assignment-now' }] });
      await service.syncAchievements(tx as never, 'org-1', 'user-1', 'assignment-now');
      expect(tx.userBadge.createMany.mock.calls.map((call) => call[0].data[0].badgeId)).toEqual(['badge-curious']);
      expect(tx.courseVersion.findUnique).not.toHaveBeenCalled();
    });

    it('uszkodzony postęp nie blokuje profilu: wpis nie-obiekt pominięty, brak/zła data -> data zmiany przypisania; zła treść wersji bez znaczenia dla sprawy bez skazy (D-174)', async () => {
      const progress = {
        v: 2,
        blocks: { zly: null, scena: { type: 'SCENE_HOTSPOTS', done: true, answeredAt: 'nie-data', weight: 0, easterEggs: ['ciekawski-detektyw'] } },
        notes: ['scena.dowod'],
      };
      const tx = syncTx({ assignments: [module1(progress, 100)] });
      tx.courseVersion.findUnique.mockResolvedValue({ id: 'v1', version: 1, schemaVersion: 5, contentBlocks: 'uszkodzone' });
      await service.syncAchievements(tx as never, 'org-1', 'user-1');
      const created = tx.userBadge.createMany.mock.calls.map((call) => call[0].data[0] as { badgeId: string; unlockedAt?: Date });
      expect(created.map((row) => row.badgeId).sort()).toEqual(['badge-curious', 'badge-first-case', 'badge-flawless']);
      expect(created.find((row) => row.badgeId === 'badge-curious')!.unlockedAt).toEqual(completedAt);
    });

    it('sprawa bez skazy bez dowodów (D-174): 100% bez zebranego dowodu wystarcza, treści wersji nie czyta; 99% - tylko pierwsza sprawa', async () => {
      const full = syncTx({ assignments: [module1({ v: 2, blocks: {}, notes: [] }, 100)] });
      await service.syncAchievements(full as never, 'org-1', 'user-1');
      expect(full.userBadge.createMany.mock.calls.map((call) => call[0].data[0].badgeId)).toEqual(['badge-first-case', 'badge-flawless']);
      expect(full.courseVersion.findUnique).not.toHaveBeenCalled();

      const almost = syncTx({ assignments: [module1({ v: 2, blocks: {}, notes: [] }, 99)] });
      await service.syncAchievements(almost as never, 'org-1', 'user-1');
      expect(almost.userBadge.createMany.mock.calls.map((call) => call[0].data[0].badgeId)).toEqual(['badge-first-case']);
    });

    it('podbicie wersji (D-174): użytkownik po syncu v2 z pierwszą sprawą i 100% w module 1 dostaje Sprawę bez skazy; potem wersja bieżąca', async () => {
      const tx = syncTx({ owned: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED], assignments: [module1({ v: 2, blocks: {}, notes: [] }, 100)], syncVersion: 2 });
      await service.syncAchievements(tx as never, 'org-1', 'user-1');
      expect(tx.userBadge.createMany.mock.calls.map((call) => call[0].data[0].badgeId)).toEqual(['badge-flawless']);
      expect(tx.user.update).toHaveBeenCalledWith({ where: { id: 'user-1' }, data: { achievementsSyncVersion: ACHIEVEMENTS_SYNC_VERSION } });
    });

    it('D-202 wstecz (wersja 4): trzy różne ukończone kursy - Trzy sprawy; wszystkie moduły katalogu - Komplet; data ostatniego ukończenia', async () => {
      const done = (id: string, courseId: string, at: string) => ({
        id,
        status: 'COMPLETED',
        score: 80,
        progress: null,
        completedAt: new Date(at),
        updatedAt: new Date(at),
        courseVersionId: null,
        course: { slug: null },
        courseId,
      });
      // Powtórka c1 po spełnieniu warunku (a4) nie przesuwa daty - data to moment spełnienia (trzeci różny kurs, ostatni moduł katalogu).
      const assignments = [done('a1', 'c1', '2026-10-01'), done('a2', 'c2', '2026-10-05'), done('a3', 'c3', '2026-10-09'), done('a4', 'c1', '2026-10-20')];
      const tx = syncTx({ owned: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED], assignments, syncVersion: 3 });
      tx.courseAssignment.findMany = jest.fn((args: { distinct?: string[] }) =>
        args?.distinct ? [...new Set(assignments.map((a) => a.courseId))].map((courseId) => ({ courseId })) : assignments,
      ) as never;
      (tx as unknown as { course: { findMany: jest.Mock } }).course = { findMany: jest.fn(() => [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }]) };
      await service.syncAchievements(tx as never, 'org-1', 'user-1');
      const unlocked = tx.userBadge.createMany.mock.calls.map((call) => call[0].data[0] as { badgeId: string; unlockedAt?: Date });
      expect(unlocked.map((row) => row.badgeId).sort()).toEqual(['badge-all-cases', 'badge-three-cases']);
      for (const row of unlocked) expect(row.unlockedAt).toEqual(new Date('2026-10-09'));
    });

    it('D-202 wstecz: Najpierw pytam IT za 100% w module 4 (data ukończenia), nie za 99%', async () => {
      const m4 = (score: number) => ({
        id: 'm4',
        status: 'COMPLETED',
        score,
        progress: null,
        completedAt: new Date('2026-10-15'),
        updatedAt: new Date('2026-10-15'),
        courseVersionId: null,
        course: { slug: MODULE_4_SLUG },
        courseId: 'c4',
      });
      const full = syncTx({ owned: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED], assignments: [m4(100)], syncVersion: 3 });
      await service.syncAchievements(full as never, 'org-1', 'user-1');
      expect(full.userBadge.createMany.mock.calls.map((call) => call[0].data[0])).toEqual([
        expect.objectContaining({ badgeId: 'badge-ask-it-first', unlockedAt: new Date('2026-10-15') }),
      ]);
      const almost = syncTx({ owned: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED], assignments: [m4(99)], syncVersion: 3 });
      await service.syncAchievements(almost as never, 'org-1', 'user-1');
      expect(almost.userBadge.createMany).not.toHaveBeenCalled();
    });

    it('Full Transcript wstecznie (D-174): moduł 2 ze 100% bez kompletu dowodów; Dead Air i Perfect Pitch dalej z treści wersji', async () => {
      const module2 = { ...module1({ v: 2, blocks: {}, notes: [] }, 100), course: { slug: MODULE_2_SLUG } };
      const tx = syncTx({ owned: [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED], assignments: [module2] });
      await service.syncAchievements(tx as never, 'org-1', 'user-1');
      expect(tx.userBadge.createMany.mock.calls.map((call) => call[0].data[0].badgeId)).toEqual(['badge-full-transcript']);
      expect(tx.courseVersion.findUnique).toHaveBeenCalledWith({ where: { id: 'v1' } });
    });

    it('easter egg bez ukończenia kursu też się liczy (przypisanie w toku)', async () => {
      const progress = {
        v: 2,
        blocks: { scena: { type: 'SCENE_HOTSPOTS', done: true, answeredAt: '2026-09-20T09:55:00Z', weight: 0, easterEggs: ['ciekawski-detektyw'] } },
        notes: [],
      };
      const tx = syncTx({ assignments: [module1(progress, null, 'IN_PROGRESS')] });
      await service.syncAchievements(tx as never, 'org-1', 'user-1');
      expect(tx.userBadge.createMany.mock.calls.map((call) => call[0].data[0].badgeId)).toEqual(['badge-curious']);
    });

    it('komplet osiągnięć: nie czyta przypisań, tylko ustawia znacznik', async () => {
      const tx = syncTx({ owned: Object.values(ACHIEVEMENT_CODES), assignments: [] });
      await service.syncAchievements(tx as never, 'org-1', 'user-1');
      expect(tx.courseAssignment.findMany).not.toHaveBeenCalled();
      expect(tx.user.update).toHaveBeenCalledWith({ where: { id: 'user-1' }, data: { achievementsSyncVersion: ACHIEVEMENTS_SYNC_VERSION } });
    });
  });

  describe('warunki osiągnięć (czyste funkcje)', () => {
    it('pierwsza sprawa za każde ukończenie; sprawa bez skazy tylko moduł 1 + 100% w tym podejściu (D-174, bez dowodów)', () => {
      expect(completionAchievements({ completedCount: 1, score: null, courseSlug: null })).toEqual([ACHIEVEMENT_CODES.FIRST_CASE_CLOSED]);
      expect(completionAchievements({ completedCount: 3, score: 100, courseSlug: MODULE_1_SLUG })).toEqual([
        ACHIEVEMENT_CODES.FIRST_CASE_CLOSED,
        ACHIEVEMENT_CODES.FLAWLESS_CASE,
      ]);
      expect(completionAchievements({ completedCount: 1, score: 99, courseSlug: MODULE_1_SLUG })).not.toContain(ACHIEVEMENT_CODES.FLAWLESS_CASE);
      expect(completionAchievements({ completedCount: 1, score: null, courseSlug: MODULE_1_SLUG })).not.toContain(ACHIEVEMENT_CODES.FLAWLESS_CASE);
      expect(completionAchievements({ completedCount: 1, score: 100, courseSlug: 'inny' })).not.toContain(ACHIEVEMENT_CODES.FLAWLESS_CASE);
    });
    it('D-202: Najpierw pytam IT - moduł 4 na 100%; Trzy sprawy - 3 różne kursy; Komplet - wszystkie moduły katalogu', () => {
      expect(completionAchievements({ completedCount: 1, score: 100, courseSlug: MODULE_4_SLUG })).toContain(ACHIEVEMENT_CODES.ASK_IT_FIRST);
      expect(completionAchievements({ completedCount: 1, score: 99, courseSlug: MODULE_4_SLUG })).not.toContain(ACHIEVEMENT_CODES.ASK_IT_FIRST);
      expect(completionAchievements({ completedCount: 1, score: 100, courseSlug: MODULE_1_SLUG })).not.toContain(ACHIEVEMENT_CODES.ASK_IT_FIRST);
      expect(completionAchievements({ completedCount: 5, score: null, courseSlug: null, distinctCompleted: 3 })).toContain(ACHIEVEMENT_CODES.THREE_CASES);
      // Trzy ukończenia tego samego kursu (powtórki) to jeden różny kurs.
      expect(completionAchievements({ completedCount: 3, score: null, courseSlug: null, distinctCompleted: 1 })).not.toContain(ACHIEVEMENT_CODES.THREE_CASES);
      expect(completionAchievements({ completedCount: 3, score: null, courseSlug: null, distinctCompleted: 3, allModulesCompleted: true })).toContain(ACHIEVEMENT_CODES.ALL_CASES);
      expect(completionAchievements({ completedCount: 3, score: null, courseSlug: null, distinctCompleted: 3, allModulesCompleted: false })).not.toContain(ACHIEVEMENT_CODES.ALL_CASES);
    });
    it('D-202: progressFacts - różne kursy, komplet tylko gdy wszystkie moduły katalogu ukończone; pusty katalog nigdy nie daje kompletu', () => {
      expect(progressFacts(['c1', 'c1', 'c2', 'c3'], ['c1', 'c2', 'c3'])).toEqual({ distinctCompleted: 3, allModulesCompleted: true });
      expect(progressFacts(['c1', 'c3', 'c4'], ['c1', 'c2', 'c3'])).toEqual({ distinctCompleted: 3, allModulesCompleted: false });
      expect(progressFacts(['c1'], [])).toEqual({ distinctCompleted: 1, allModulesCompleted: false });
      // Katalog mniejszy niż trzy moduły (np. baza testowa) - nigdy komplet, także z ukończonym kursem spoza katalogu.
      expect(progressFacts(['c1', 'c2', 'x'], ['c1', 'c2'])).toEqual({ distinctCompleted: 3, allModulesCompleted: false });
    });
    it('easter egg: tylko wyróżnienie ciekawski-detektyw w module 1', () => {
      expect(easterEggAchievements(MODULE_1_SLUG, ['ciekawski-detektyw'])).toEqual([ACHIEVEMENT_CODES.CURIOUS_DETECTIVE]);
      expect(easterEggAchievements(MODULE_1_SLUG, ['inne'])).toEqual([]);
      expect(easterEggAchievements(null, ['ciekawski-detektyw'])).toEqual([]);
    });
  });

  describe('getMyGamificationSummary', () => {
    it('liczy nextLevelXp i currentLevelProgressPercent zgodnie z formułą levelu', async () => {
      const tx = {
        // achievementsSyncVersion aktualne: przyznanie wsteczne już było (tu pomijane).
        user: { findUniqueOrThrow: jest.fn().mockResolvedValue({ xp: 250, level: 2, avatarUrl: 'fox', achievementsSyncVersion: ACHIEVEMENTS_SYNC_VERSION }) },
        userBadge: { findMany: jest.fn().mockResolvedValue([]) },
      };
      runInOrgContext.mockImplementation((_orgId: string, fn: (tx: unknown) => unknown) => fn(tx));

      const result = await service.getMyGamificationSummary('org-1', 'user-1');

      expect(result.xp).toBe(250);
      expect(result.level).toBe(2);
      expect(result.nextLevelXp).toBe(400); // 2^2 * 100
      expect(result.currentLevelProgressPercent).toBe(50); // (250-100)/(400-100)
      expect(result.avatarUrl).toBe('fox');
    });
  });

  describe('listBadgesWithUnlockStatus', () => {
    const catalog = [
      { id: 'badge-first-case', code: 'first-case-closed', title: 'First Case Closed', description: 'a', conditionText: 'Ukończ.', icon: 'p', lockedIcon: 'p-z', xpReward: 50, rank: 'MILESTONE', hidden: false, scope: 'GLOBAL' },
      { id: 'badge-curious', code: 'curious-detective', title: 'Curious Detective', description: 'c', conditionText: 'Gra.', icon: 'c', lockedIcon: 'osiagniecie-tajne-zablokowane', xpReward: 25, rank: 'SECRET', hidden: true, scope: 'MODULE' },
    ];
    function listTx(unlocked: { badgeId: string; unlockedAt: Date }[], pinnedAchievements: string[] = []) {
      return {
        badge: { findMany: jest.fn().mockResolvedValue(catalog) },
        // Przyznanie wsteczne już było (znacznik aktualny) - sync nic nie czyta.
        user: { findUniqueOrThrow: jest.fn().mockResolvedValue({ achievementsSyncVersion: ACHIEVEMENTS_SYNC_VERSION, pinnedAchievements }) },
        userBadge: { findMany: jest.fn().mockResolvedValue(unlocked) },
      };
    }

    it('D-112: pozycja przypięcia (1..3) tylko dla zdobytych', async () => {
      runInOrgContext.mockImplementation((_orgId: string, fn: (tx: unknown) => unknown) =>
        fn(listTx([{ badgeId: 'badge-first-case', unlockedAt: new Date('2026-09-20') }], ['curious-detective', 'first-case-closed'])),
      );
      const [first, secret] = await service.listBadgesWithUnlockStatus('org-1', 'user-1');
      expect(first.pinned).toBe(2);
      expect(secret.pinned).toBeNull();
    });

    it('bez wycofanych odznak, w kolejności katalogu; isUnlocked wyłącznie dla zdobytych', async () => {
      const tx = listTx([{ badgeId: 'badge-first-case', unlockedAt: new Date('2026-09-20') }]);
      runInOrgContext.mockImplementation((_orgId: string, fn: (tx: unknown) => unknown) => fn(tx));

      const result = await service.listBadgesWithUnlockStatus('org-1', 'user-1', 'pl-PL');

      expect(tx.badge.findMany).toHaveBeenCalledWith({ where: { retiredAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
      expect(result[0]).toMatchObject({ code: 'first-case-closed', title: 'Pierwszy moduł ukończony', isUnlocked: true, conditionText: 'Ukończ dowolne szkolenie.' });
    });

    it('tajne niezdobyte bez `lockedIcon` w bazie: neutralna grafika, nigdy zdobyta (D-111)', async () => {
      const tx = listTx([]);
      tx.badge.findMany.mockResolvedValue([{ ...catalog[1], icon: 'osiagniecie-ciekawski-detektyw', lockedIcon: null }]);
      runInOrgContext.mockImplementation((_orgId: string, fn: (tx: unknown) => unknown) => fn(tx));

      const [secret] = await service.listBadgesWithUnlockStatus('org-1', 'user-1', 'pl-PL');

      expect(secret.icon).toBe('pl/osiagniecie-tajne-zablokowane');
    });

    it('tajne niezdobyte: bez kodu, nazwy, opisu, warunku i grafiki zdobytej (tylko ranga i grafika zablokowana)', async () => {
      runInOrgContext.mockImplementation((_orgId: string, fn: (tx: unknown) => unknown) => fn(listTx([])));

      const [, secret] = await service.listBadgesWithUnlockStatus('org-1', 'user-1', 'pl-PL');

      expect(secret).toEqual({
        code: 'secret-2',
        title: null,
        description: null,
        conditionText: null,
        scope: null,
        icon: 'pl/osiagniecie-tajne-zablokowane',
        lockedIcon: 'pl/osiagniecie-tajne-zablokowane',
        rank: 'SECRET',
        hidden: true,
        // Nagroda XP też maskowana (wartość mogłaby coś podpowiadać).
        xpReward: 0,
        isUnlocked: false,
        unlockedAt: null,
        pinned: null,
      });
      expect(JSON.stringify(secret)).not.toMatch(/curious|ciekawsk|detekty|gr[aę]/i);
    });

    it('tajne zdobyte: pełne dane', async () => {
      runInOrgContext.mockImplementation((_orgId: string, fn: (tx: unknown) => unknown) =>
        fn(listTx([{ badgeId: 'badge-curious', unlockedAt: new Date('2026-09-20') }])),
      );
      const [, secret] = await service.listBadgesWithUnlockStatus('org-1', 'user-1', 'pl-PL');
      expect(secret).toMatchObject({ code: 'curious-detective', title: 'Ciekawski detektyw', icon: 'pl/c', isUnlocked: true });
    });

    // Poprawki m3, pkt c: nazwa, opis, warunek i grafika w języku szkoleń - konto > przeglądarka > EN (D-133).
    it('język: ustawienie konta wygrywa z przeglądarką; bez obu - EN; kod spoza mapy - teksty z bazy', async () => {
      const unlocked = [{ badgeId: 'badge-first-case', unlockedAt: new Date('2026-09-20') }];
      const withAccount = listTx(unlocked);
      withAccount.user.findUniqueOrThrow.mockResolvedValue({ achievementsSyncVersion: ACHIEVEMENTS_SYNC_VERSION, pinnedAchievements: [], contentLocale: 'pl' });
      runInOrgContext.mockImplementation((_orgId: string, fn: (tx: unknown) => unknown) => fn(withAccount));
      const [pl] = await service.listBadgesWithUnlockStatus('org-1', 'user-1', 'en-US,en;q=0.9');
      expect(pl).toMatchObject({ title: 'Pierwszy moduł ukończony', description: 'Twój pierwszy ukończony moduł.', conditionText: 'Ukończ dowolne szkolenie.', icon: 'pl/p', lockedIcon: 'pl/p-z' });

      runInOrgContext.mockImplementation((_orgId: string, fn: (tx: unknown) => unknown) => fn(listTx(unlocked)));
      const [en] = await service.listBadgesWithUnlockStatus('org-1', 'user-1');
      expect(en).toMatchObject({ title: 'First Case Closed', description: 'Your first closed case.', conditionText: 'Complete any training.', icon: 'en/p' });

      const retired = listTx([{ badgeId: 'badge-old', unlockedAt: new Date('2026-09-20') }]);
      retired.badge.findMany.mockResolvedValue([{ ...catalog[0], id: 'badge-old', code: 'first-step', title: 'First Step', description: 'Stary opis.', conditionText: 'Stary warunek.' }]);
      runInOrgContext.mockImplementation((_orgId: string, fn: (tx: unknown) => unknown) => fn(retired));
      const [old] = await service.listBadgesWithUnlockStatus('org-1', 'user-1', 'pl-PL');
      expect(old).toMatchObject({ title: 'First Step', description: 'Stary opis.', conditionText: 'Stary warunek.' });
    });
  });

  describe('getLeaderboard (D-112)', () => {
    const person = (id: string, xp: number, extra: Record<string, unknown> = {}) => ({
      id,
      firstName: 'Anna',
      lastName: 'Nowak',
      email: `${id}@example.test`,
      avatarUrl: null,
      level: 1,
      xp,
      createdAt: new Date('2026-01-01'),
      pinnedAchievements: [] as string[],
      ...extra,
    });
    function boardTx(options: {
      enabled?: boolean;
      top?: ReturnType<typeof person>[];
      me?: ReturnType<typeof person> | null;
      ahead?: number;
      owned?: unknown[];
      departmentId?: string | null;
      active?: number;
      deptSizes?: Record<string, number>;
      // Moduły katalogu i ukończone (userId, courseId) - bez powtórzeń, jak z `distinct`.
      catalog?: string[];
      completedModules?: { userId: string; courseId: string }[];
      // Okres (D-346): ukończenia i 100% per osoba oraz odznaki z XP.
      completions?: Record<string, number>;
      perfect?: Record<string, number>;
      unlocked?: { userId: string; badge: { xpReward: number } }[];
    }) {
      const counts = (byUser: Record<string, number> = {}) => Object.entries(byUser).map(([userId, n]) => ({ userId, _count: { _all: n } }));
      return {
        organization: { findUniqueOrThrow: jest.fn().mockResolvedValue({ leaderboardEnabled: options.enabled ?? true, timezone: 'Europe/Warsaw' }) },
        user: {
          findMany: jest.fn().mockResolvedValue(options.top ?? []),
          // findFirst: dział pytającego (scope=department, select tylko departmentId) albo pytający spoza listy.
          findFirst: jest.fn(({ select }: { select: Record<string, unknown> }) =>
            Promise.resolve(Object.keys(select).length === 1 ? { departmentId: options.departmentId ?? null } : (options.me ?? null)),
          ),
          // count wg warunku: xp > X - wyprzedzający pytającego; inaczej - aktywne konta organizacji (próg D-309).
          count: jest.fn(({ where }: { where: Record<string, unknown> }) => Promise.resolve('xp' in where ? (options.ahead ?? 0) : (options.active ?? 12))),
          groupBy: jest.fn().mockResolvedValue(Object.entries(options.deptSizes ?? {}).map(([id, n]) => ({ departmentId: id, _count: { _all: n } }))),
        },
        department: {
          findMany: jest.fn(({ where }: { where: { id: { in: string[] } } }) => Promise.resolve(where.id.in.map((id) => ({ id, name: `Dział ${id}` })))),
        },
        courseAssignment: {
          findMany: jest.fn().mockResolvedValue(options.completedModules ?? []),
          groupBy: jest.fn(({ where }: { where: Record<string, unknown> }) => Promise.resolve(counts('score' in where ? options.perfect : options.completions))),
        },
        course: { findMany: jest.fn().mockResolvedValue((options.catalog ?? []).map((id) => ({ id }))) },
        // unlockedAt w warunku - odznaki z okresu; inaczej - przypięte przy nazwisku.
        userBadge: {
          findMany: jest.fn(({ where }: { where: Record<string, unknown> }) => Promise.resolve('unlockedAt' in where ? (options.unlocked ?? []) : (options.owned ?? []))),
        },
      };
    }
    const UNAVAILABLE = { total: 0, departments: [], top: [], me: null };
    const run = (tx: unknown) => runInOrgContext.mockImplementation((_orgId: string, fn: (t: unknown) => unknown) => fn(tx));

    it('filtruje WYŁĄCZNIE po organizationId przekazanym z JWT (scope=organization); pierwsza dwudziestka', async () => {
      const tx = boardTx({});
      run(tx);
      await service.getLeaderboard('org-1', 'user-1', 'organization');
      expect(tx.organization.findUniqueOrThrow).toHaveBeenCalledWith({ where: { id: 'org-1' }, select: { leaderboardEnabled: true, timezone: true } });
      // Tylko konta aktywne, bez operatorów platformy (ta sama grupa co próg); pełny porządek (xp, data konta, id).
      expect(tx.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId: 'org-1', status: 'ACTIVE', role: { not: 'SUPER_ADMIN' } },
          orderBy: [{ xp: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
          take: 20,
        }),
      );
    });

    it('ranking wyłączony przez admina: bez wpisów i bez zapytań o użytkowników', async () => {
      const tx = boardTx({ enabled: false });
      run(tx);
      expect(await service.getLeaderboard('org-1', 'user-1', 'organization')).toEqual({ enabled: false, available: false, ...UNAVAILABLE });
      expect(tx.user.findMany).not.toHaveBeenCalled();
    });

    it('organizacja poniżej 5 aktywnych osób (D-309): ranking niedostępny, bez listy osób; od 5 - dostępny', async () => {
      const small = boardTx({ active: 4, top: [person('user-1', 10)] });
      run(small);
      expect(await service.getLeaderboard('org-1', 'user-1', 'organization')).toEqual({ enabled: true, available: false, ...UNAVAILABLE });
      // Operatorzy platformy nie dobijają do progu.
      expect(small.user.count).toHaveBeenCalledWith({ where: { organizationId: 'org-1', status: 'ACTIVE', role: { not: 'SUPER_ADMIN' } } });
      expect(small.user.findMany).not.toHaveBeenCalled();

      run(boardTx({ active: 5, top: [person('user-1', 10)] }));
      expect(await service.getLeaderboard('org-1', 'user-1', 'organization')).toMatchObject({ enabled: true, available: true, top: [{ userId: 'user-1' }] });
    });

    it('remis XP = to samo miejsce („1, 2, 2, 4”), także dla pytającego w dziesiątce', async () => {
      run(boardTx({ top: [person('a', 50), person('b', 40), person('c', 40), person('d', 30)] }));
      const board = await service.getLeaderboard('org-1', 'c', 'organization');
      expect(board.top.map((entry) => entry.rank)).toEqual([1, 2, 2, 4]);
      expect(board.me).toMatchObject({ userId: 'c', rank: 2 });
    });

    it('pytający spoza listy w remisie z ostatnim miejscem - to samo miejsce co ostatni', async () => {
      // Lista: 9 osób z większym XP, 10. z XP 5; pytający (XP 5) za nią w porządku daty konta.
      const top = [...Array.from({ length: 9 }, (_, i) => person(`p${i}`, 100 - i)), person('tenth', 5)];
      run(boardTx({ top, me: person('user-me', 5), ahead: 9 }));
      const board = await service.getLeaderboard('org-1', 'user-me', 'organization');
      expect(board.top[9]).toMatchObject({ userId: 'tenth', rank: 10 });
      expect(board.me).toMatchObject({ userId: 'user-me', rank: 10 });
    });

    it('nazwa działu przy wpisie (bez id) tylko dla działu od 5 aktywnych osób; bez działu - null', async () => {
      const tx = boardTx({
        top: [
          person('a', 50, { departmentId: 'd-it', department: { name: 'IT' } }),
          person('b', 40, { departmentId: null, department: null }),
          person('c', 30, { departmentId: 'd-small', department: { name: 'Zarząd' } }),
        ],
        deptSizes: { 'd-it': 5, 'd-small': 2 },
      });
      run(tx);
      const board = await service.getLeaderboard('org-1', 'a', 'organization');
      expect(board.top.map((entry) => entry.department)).toEqual(['IT', null, null]);
      expect(JSON.stringify(board)).not.toMatch(/departmentId|d-small|Zarząd/);
      // Lista do filtra: tylko działy od progu; wszystkie osoby organizacji w „z N”.
      expect(board.departments).toEqual([{ id: 'd-it', name: 'Dział d-it' }]);
      expect(board.total).toBe(12);
      expect(tx.user.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({ where: { organizationId: 'org-1', status: 'ACTIVE', role: { not: 'SUPER_ADMIN' }, departmentId: { not: null } } }),
      );
      expect(tx.department.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-1', id: { in: ['d-it'] } } }));
    });

    it('filtr działu (D-346): dział z listy zawęża ranking i „z N”; cudzy, nieistniejący i za mały - ta sama odpowiedź bez wpisów', async () => {
      const ok = boardTx({ top: [person('a', 50)], deptSizes: { 'd-it': 6, 'd-small': 2 } });
      run(ok);
      const board = await service.getLeaderboard('org-1', 'a', 'organization', undefined, { departmentId: 'd-it' });
      expect(board).toMatchObject({ available: true, total: 6, me: { userId: 'a', rank: 1 } });
      expect(ok.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { organizationId: 'org-1', status: 'ACTIVE', role: { not: 'SUPER_ADMIN' }, departmentId: 'd-it' } }),
      );

      for (const departmentId of ['d-small', 'dzial-innej-organizacji', '']) {
        const tx = boardTx({ top: [person('a', 50)], deptSizes: { 'd-it': 6, 'd-small': 2 } });
        run(tx);
        expect(await service.getLeaderboard('org-1', 'a', 'organization', undefined, { departmentId })).toEqual({
          enabled: true,
          available: false,
          ...UNAVAILABLE,
          departments: [{ id: 'd-it', name: 'Dział d-it' }],
        });
        expect(tx.user.findMany).not.toHaveBeenCalled();
      }
    });

    it('moduły przy wpisie: ukończone z całego katalogu (mianownik wspólny); czyta wyłącznie UKOŃCZONE przypisania, nie liczbę przypisań', async () => {
      const tx = boardTx({
        top: [person('a', 50), person('b', 0)],
        catalog: ['c1', 'c2', 'c3'],
        completedModules: [
          { userId: 'a', courseId: 'c1' },
          { userId: 'a', courseId: 'c2' },
        ],
      });
      run(tx);
      const board = await service.getLeaderboard('org-1', 'a', 'organization');
      expect(board.top.map((entry) => entry.modules)).toEqual([
        { completed: 2, total: 3 },
        { completed: 0, total: 3 },
      ]);
      // Przypisanie po kliknięciu w symulację (PHISHING_CLICK) nie może zmienić wpisu (D-247): warunek bierze tylko COMPLETED.
      expect(tx.courseAssignment.findMany).toHaveBeenCalledWith({
        where: { organizationId: 'org-1', userId: { in: ['a', 'b'] }, courseId: { in: ['c1', 'c2', 'c3'] }, status: 'COMPLETED' },
        select: { userId: true, courseId: true },
        distinct: ['userId', 'courseId'],
      });
    });

    describe('okres (D-346)', () => {
      // Wtorek 15.12.2026, 12:00 w Warszawie (zima, UTC+1).
      const now = new Date('2026-12-15T11:00:00.000Z');

      it('tydzień od poniedziałku, miesiąc od 1. dnia - północ w strefie organizacji (także niedziela i zmiana czasu)', () => {
        expect(leaderboardPeriodStart('week', now, 'Europe/Warsaw').toISOString()).toBe('2026-12-13T23:00:00.000Z');
        expect(leaderboardPeriodStart('month', now, 'Europe/Warsaw').toISOString()).toBe('2026-11-30T23:00:00.000Z');
        // Niedziela 23:30 w Warszawie należy do tygodnia od poprzedniego poniedziałku.
        expect(leaderboardPeriodStart('week', new Date('2026-12-20T22:30:00.000Z'), 'Europe/Warsaw').toISOString()).toBe('2026-12-13T23:00:00.000Z');
        // Niedziela zmiany czasu (25.10.2026): tydzień zaczął się jeszcze w czasie letnim.
        expect(leaderboardPeriodStart('week', new Date('2026-10-25T12:00:00.000Z'), 'Europe/Warsaw').toISOString()).toBe('2026-10-18T22:00:00.000Z');
      });

      it('XP okresu = ukończenia + premie za 100% + odznaki; porządek po XP okresu, nie po łącznym; bez osób z zerem', async () => {
        const tx = boardTx({
          top: [person('old', 9000), person('a', 300), person('b', 200)],
          completions: { a: 1, b: 2 },
          perfect: { b: 1 },
          unlocked: [{ userId: 'a', badge: { xpReward: 50 } }],
        });
        tx.user.findMany.mockImplementation(({ where }: { where: { id: { in: string[] } } }) =>
          Promise.resolve([person('old', 9000), person('a', 300), person('b', 200)].filter((user) => where.id.in.includes(user.id))),
        );
        run(tx);
        const board = await service.getLeaderboard('org-1', 'old', 'organization', undefined, { period: 'week', now });
        expect(board.top.map((entry) => [entry.userId, entry.rank, entry.xp])).toEqual([
          ['b', 1, 250],
          ['a', 2, 150],
        ]);
        // Pytający bez XP w okresie nie ma miejsca.
        expect(board.me).toBeNull();
        expect(board.total).toBe(12);

        // Jawny filtr organizacji i ta sama grupa osób w każdym źródle XP.
        const since = new Date('2026-12-13T23:00:00.000Z');
        const people = { organizationId: 'org-1', status: 'ACTIVE', role: { not: 'SUPER_ADMIN' } };
        for (const [call] of tx.courseAssignment.groupBy.mock.calls) {
          expect(call.where).toMatchObject({ organizationId: 'org-1', user: people, status: 'COMPLETED', completedAt: { gte: since } });
        }
        expect(tx.userBadge.findMany).toHaveBeenCalledWith(
          expect.objectContaining({ where: { organizationId: 'org-1', user: people, unlockedAt: { gte: since }, badge: { xpReward: { gt: 0 } } } }),
        );
      });

      it('pytający spoza dwudziestki okresu: miejsce = osoby z większym XP okresu + 1; lista ma 20 osób', async () => {
        const ids = Array.from({ length: 24 }, (_, i) => `p${i}`);
        const tx = boardTx({ me: person('me', 5), completions: { ...Object.fromEntries(ids.map((id) => [id, 2])), me: 1 } });
        // Najstarsze konto ma p23, najmłodsze p0: o miejscu na liście przy remisie decyduje data konta, nie kolejność z bazy.
        const createdAt = (id: string) => new Date(Date.UTC(2026, 0, 60 - Number(id.slice(1))));
        tx.user.findMany.mockImplementation(({ where }: { where: { id: { in: string[] } } }) =>
          Promise.resolve(where.id.in.map((id) => person(id, 1, { createdAt: createdAt(id) }))),
        );
        run(tx);
        const board = await service.getLeaderboard('org-1', 'me', 'organization', undefined, { period: 'month', now });
        expect(board.top.map((entry) => entry.userId)).toEqual(Array.from({ length: 20 }, (_, i) => `p${23 - i}`));
        // Pełne dane tylko dla dwudziestki; kandydaci remisu - samo id i data konta.
        expect(tx.user.findMany.mock.calls[0][0].select).toEqual({ id: true, createdAt: true });
        expect(tx.user.findMany.mock.calls[1][0].where.id.in).toHaveLength(20);
        expect(board.top.every((entry) => entry.rank === 1 && entry.xp === 200)).toBe(true);
        expect(board.me).toMatchObject({ userId: 'me', rank: 25, xp: 100 });
      });

      it('nikt nie zdobył XP: ranking dostępny, pusta lista', async () => {
        const tx = boardTx({});
        run(tx);
        expect(await service.getLeaderboard('org-1', 'a', 'organization', undefined, { period: 'week', now })).toEqual({
          enabled: true,
          available: true,
          total: 12,
          departments: [],
          top: [],
          me: null,
        });
        expect(tx.user.findMany).not.toHaveBeenCalled();
      });
    });

    it('scope=department w dziale poniżej 5 aktywnych osób - ranking niedostępny', async () => {
      const tx = boardTx({ departmentId: 'dept-1', deptSizes: { 'dept-1': 3 } });
      run(tx);
      expect(await service.getLeaderboard('org-1', 'user-1', 'department')).toEqual({ enabled: true, available: false, ...UNAVAILABLE });
      expect(tx.user.findMany).not.toHaveBeenCalled();
      // Dział pytającego z jawnym filtrem organizacji (nie tylko RLS).
      expect(tx.user.findFirst).toHaveBeenCalledWith({ where: { organizationId: 'org-1', id: 'user-1' }, select: { departmentId: true } });
    });

    it('scope=department: dział REQUESTERA; brak działu - pusty ranking (nie błąd)', async () => {
      const noDept = boardTx({ departmentId: null });
      run(noDept);
      expect(await service.getLeaderboard('org-1', 'user-1', 'department')).toEqual({ enabled: true, available: true, ...UNAVAILABLE });
      expect(noDept.user.findMany).not.toHaveBeenCalled();

      const withDept = boardTx({ departmentId: 'dept-1', deptSizes: { 'dept-1': 5 } });
      run(withDept);
      await service.getLeaderboard('org-1', 'user-1', 'department');
      expect(withDept.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-1', status: 'ACTIVE', role: { not: 'SUPER_ADMIN' }, departmentId: 'dept-1' } }));
    });

    it('imię i pełne nazwisko (D-346), bez e-maila; konto bez nazwiska - inicjały z e-maila i lastName null', async () => {
      run(boardTx({ top: [person('user-1', 10), person('jan.kowalski', 5, { firstName: null, lastName: null })] }));
      const board = await service.getLeaderboard('org-1', 'user-1', 'organization');
      expect(board.top[0]).toMatchObject({ rank: 1, firstName: 'Anna', lastName: 'Nowak', lastInitial: 'N' });
      expect(board.top[1]).toMatchObject({ rank: 2, firstName: 'J', lastName: null, lastInitial: 'K' });
      expect(JSON.stringify(board)).not.toContain('@');
      expect(board.me).toMatchObject({ userId: 'user-1', rank: 1 });
    });

    it('pytający spoza listy: jego miejsce = liczba osób z WIĘKSZYM XP + 1 (remis - to samo miejsce, D-309)', async () => {
      const me = person('user-me', 3, { createdAt: new Date('2026-02-01') });
      const tx = boardTx({ top: [person('a', 100)], me, ahead: 14 });
      run(tx);
      const board = await service.getLeaderboard('org-1', 'user-me', 'organization');
      expect(board.me).toMatchObject({ userId: 'user-me', rank: 15 });
      expect(tx.user.count).toHaveBeenLastCalledWith({ where: { organizationId: 'org-1', status: 'ACTIVE', role: { not: 'SUPER_ADMIN' }, xp: { gt: 3 } } });
    });

    it('przypięte przy nazwisku: tylko nadal zdobyte, w kolejności z profilu (maks. 3)', async () => {
      const tx = boardTx({
        top: [person('user-1', 10, { pinnedAchievements: ['flawless-case', 'curious-detective', 'first-case-closed'] })],
        owned: [
          { userId: 'user-1', badge: { code: 'first-case-closed', title: 'First Case Closed', icon: 'p', rank: 'MILESTONE', hidden: false } },
          { userId: 'user-1', badge: { code: 'flawless-case', title: 'Flawless Case', icon: 'f', rank: 'LEGENDARY', hidden: false } },
        ],
      });
      run(tx);
      const board = await service.getLeaderboard('org-1', 'user-1', 'organization');
      expect(board.top[0].pinned.map((p) => p.code)).toEqual(['flawless-case', 'first-case-closed']);
      expect(tx.userBadge.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-1' }) }));
    });

    it('przypięte TAJNE: po nazwie widzi je tylko oglądający, który sam je zdobył; reszta - „Tajne osiągnięcie” bez kodu i grafiki', async () => {
      const secret = { code: 'curious-detective', title: 'Curious Detective', icon: 'osiagniecie-ciekawski-detektyw', rank: 'SECRET', hidden: true };
      const top = [person('owner', 50, { pinnedAchievements: ['curious-detective'] }), person('viewer', 10), person('fan', 5)];
      const owned = [
        { userId: 'owner', badge: secret },
        { userId: 'fan', badge: secret },
      ];
      run(boardTx({ top, owned }));
      const forViewer = await service.getLeaderboard('org-1', 'viewer', 'organization', 'pl-PL');
      expect(forViewer.top[0].pinned).toEqual([{ code: 'secret-1', title: 'Tajne osiągnięcie', icon: 'pl/osiagniecie-tajne-zablokowane', rank: 'SECRET' }]);
      expect(JSON.stringify(forViewer)).not.toMatch(/curious|ciekawsk/i);

      run(boardTx({ top, owned }));
      const forFan = await service.getLeaderboard('org-1', 'fan', 'organization', 'pl-PL');
      expect(forFan.top[0].pinned).toEqual([{ code: 'curious-detective', title: 'Ciekawski detektyw', icon: 'pl/osiagniecie-ciekawski-detektyw-4409e316', rank: 'SECRET' }]);

      // Przeglądarka po angielsku (bez ustawienia konta) - nazwy i grafiki EN (poprawki m3, pkt c).
      run(boardTx({ top, owned }));
      const forViewerEn = await service.getLeaderboard('org-1', 'viewer', 'organization', 'en-GB');
      expect(forViewerEn.top[0].pinned).toEqual([{ code: 'secret-1', title: 'Secret achievement', icon: 'en/osiagniecie-tajne-zablokowane', rank: 'SECRET' }]);
    });
  });

  describe('getDepartmentLeaderboard (D-309): liga działów dla pracownika', () => {
    const NOW = new Date('2026-12-11T12:00:00.000Z');
    function leagueTx(options: { enabled?: boolean; requesterDept?: string | null } = {}) {
      const members = [
        ...Array.from({ length: 5 }, (_, i) => ({ id: `it-${i}`, departmentId: 'd-it' })),
        ...Array.from({ length: 6 }, (_, i) => ({ id: `hr-${i}`, departmentId: 'd-hr' })),
        ...Array.from({ length: 2 }, (_, i) => ({ id: `small-${i}`, departmentId: 'd-small' })),
      ];
      return {
        organization: { findUniqueOrThrow: jest.fn().mockResolvedValue({ leaderboardEnabled: options.enabled ?? true, timezone: 'Europe/Warsaw' }) },
        user: {
          findMany: jest.fn().mockResolvedValue(members),
          findFirst: jest.fn().mockResolvedValue({ departmentId: options.requesterDept === undefined ? 'd-it' : options.requesterDept }),
        },
        department: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'd-it', name: 'IT' },
            { id: 'd-hr', name: 'HR' },
            { id: 'd-small', name: 'Mały' },
          ]),
        },
        // Liczby ukończeń na osobę z bazy (B-227): it-0 dwa razy - 300 pkt IT / 5 osób = 60.
        courseAssignment: {
          groupBy: jest.fn().mockResolvedValue([
            { userId: 'it-0', _count: { _all: 2 } },
            { userId: 'it-1', _count: { _all: 1 } },
            { userId: 'hr-0', _count: { _all: 1 } },
            { userId: 'small-0', _count: { _all: 1 } },
          ]),
        },
      };
    }
    const run = (tx: unknown) => runInOrgContext.mockImplementation((_orgId: string, fn: (t: unknown) => unknown) => fn(tx));

    it('punkty na osobę (100 za ukończenie), działy od 5 osób, „Twój dział”; bez id w odpowiedzi; kwartał w strefie organizacji', async () => {
      const tx = leagueTx();
      run(tx);
      const board = await service.getDepartmentLeaderboard('org-1', 'it-0', 'quarter', NOW);
      expect(board).toEqual({
        enabled: true,
        period: 'quarter',
        quarter: { label: 'Q4', year: 2026 },
        departments: [
          { name: 'IT', people: 5, pointsPerPerson: 60, mine: true },
          { name: 'HR', people: 6, pointsPerPerson: 17, mine: false },
        ],
      });
      expect(JSON.stringify(board)).not.toMatch(/d-it|it-0/);
      // Jedno zapytanie zagregowane po osobie (B-227), nie lista ukończeń.
      const args = tx.courseAssignment.groupBy.mock.calls[0][0];
      expect(args).toMatchObject({ by: ['userId'], _count: { _all: true } });
      expect(args.where).toMatchObject({ organizationId: 'org-1', status: 'COMPLETED', completedAt: { gte: expect.any(Date), lt: expect.any(Date) } });
      expect(tx.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-1', status: 'ACTIVE' }) }));
      // Filtr organizacji jawnie w każdym zapytaniu (nie tylko RLS).
      expect(tx.department.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-1' } }));
      expect(tx.user.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-1', id: 'it-0' } }));
      expect(tx.organization.findUniqueOrThrow).toHaveBeenCalledWith({ where: { id: 'org-1' }, select: { leaderboardEnabled: true, timezone: true } });
    });

    it('cały czas: wszystkie ukończenia; ranking wyłączony - pusto bez zapytań o osoby', async () => {
      const tx = leagueTx();
      run(tx);
      await service.getDepartmentLeaderboard('org-1', 'it-0', 'all', NOW);
      expect(tx.courseAssignment.groupBy.mock.calls[0][0].where.completedAt).toEqual({ not: null });

      const off = leagueTx({ enabled: false });
      run(off);
      expect(await service.getDepartmentLeaderboard('org-1', 'it-0', 'all', NOW)).toMatchObject({ enabled: false, departments: [] });
      expect(off.user.findMany).not.toHaveBeenCalled();
    });

    it('pytający bez działu - żaden dział nie jest „Twój”', async () => {
      run(leagueTx({ requesterDept: null }));
      const board = await service.getDepartmentLeaderboard('org-1', 'x', 'quarter', NOW);
      expect(board.departments.every((row) => !row.mine)).toBe(true);
    });
  });

  describe('setPinnedAchievements (D-112): walidacja przypięć', () => {
    function pinTx(ownedCodes: string[]) {
      return {
        userBadge: {
          findMany: jest.fn(({ where }: { where: { badge: { code: { in: string[] } } } }) =>
            where.badge.code.in.filter((code) => ownedCodes.includes(code)).map((code) => ({ badge: { code } })),
          ),
        },
        user: { update: jest.fn().mockResolvedValue({}) },
      };
    }

    it('zapisuje zdobyte w podanej kolejności (przypięcie, zmiana kolejności, odpięcie to ten sam zapis)', async () => {
      const tx = pinTx(['first-case-closed', 'flawless-case']);
      runInOrgContext.mockImplementation((_orgId: string, fn: (t: unknown) => unknown) => fn(tx));
      expect(await service.setPinnedAchievements('org-1', 'user-1', ['flawless-case', 'first-case-closed'])).toEqual({ pinned: ['flawless-case', 'first-case-closed'] });
      expect(tx.user.update).toHaveBeenCalledWith({ where: { id: 'user-1' }, data: { pinnedAchievements: ['flawless-case', 'first-case-closed'] } });
      expect(tx.userBadge.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-1', userId: 'user-1' }) }));
      expect(await service.setPinnedAchievements('org-1', 'user-1', [])).toEqual({ pinned: [] });
    });

    it('czwarta odznaka: „Możesz przypiąć maksymalnie 3 odznaki.” (bez zapisu)', async () => {
      await expect(service.setPinnedAchievements('org-1', 'user-1', ['a', 'b', 'c', 'd'])).rejects.toThrow('Możesz przypiąć maksymalnie 3 odznaki.');
      expect(runInOrgContext).not.toHaveBeenCalled();
    });

    it('duplikat i niezdobyte / nieistniejące / cudze - odrzucone, bez zapisu', async () => {
      await expect(service.setPinnedAchievements('org-1', 'user-1', ['flawless-case', 'flawless-case'])).rejects.toThrow('Osiągnięcie jest już przypięte.');
      const tx = pinTx(['first-case-closed']);
      runInOrgContext.mockImplementation((_orgId: string, fn: (t: unknown) => unknown) => fn(tx));
      for (const codes of [['flawless-case'], ['first-case-closed', 'nie-ma-takiego']]) {
        await expect(service.setPinnedAchievements('org-1', 'user-1', codes)).rejects.toThrow('Możesz przypiąć tylko zdobyte osiągnięcia.');
      }
      expect(tx.user.update).not.toHaveBeenCalled();
    });
  });
});
