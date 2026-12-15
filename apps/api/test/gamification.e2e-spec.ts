import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { registerVerified } from './helpers/auth';

describe('Grywalizacja: XP, odznaki, leaderboard, avatar (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;

  const uniqueSuffix = Date.now();
  // orgAUser1Email/orgBUserEmail idą przez /auth/register - osobne domeny,
  // bo organizations.name jest teraz unikalne (nazwa = domena). orgAUser2Email
  // jest tworzony bezpośrednio w bazie (nie przez register), więc może zostać
  // na domenie organizacji A bez kolizji.
  const orgAUser1Email = `gami-a1-${uniqueSuffix}@org-a.gami-e2e-test.test`;
  const orgAUser2Email = `gami-a2-${uniqueSuffix}@org-a.gami-e2e-test.test`;
  const orgBUserEmail = `gami-b1-${uniqueSuffix}@org-b.gami-e2e-test.test`;

  let orgAId: string;
  let orgAUser1Id: string;
  let orgAUser1Token: string;
  let orgBToken: string;
  let departmentId: string;
  let firstStepCourseId: string;
  // Kurs ligi działów (D-309) - sprzątany w afterAll po organizacjach.
  let leagueCourseId: string | null = null;
  let perfectScoreCourseId: string;
  // Moduł 1 (osiągnięcia D-111): kurs po slugu - tworzony tu tylko, jeśli nie ma go w bazie; własna wersja testowa zawsze.
  let module1CourseId: string;
  let module1CreatedHere = false;
  let module1VersionId: string | undefined;

  // Katalog osiągnięć (D-111) wstawia migracja 20260928200000_achievements - test NIE zależy od `npm run seed:badges`.

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    // listen(0), nie init(): test idempotencji wysyła równoległe żądania (CLAUDE.md, reguła 9).
    await app.listen(0);

    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);

    const orgAUser1Response = await registerVerified(app, tenantPrisma, {
        email: orgAUser1Email,
        password: 'SuperSecret123!',
      });
    orgAUser1Token = orgAUser1Response.body.accessToken;

    const orgBResponse = await registerVerified(app, tenantPrisma, {
        email: orgBUserEmail,
        password: 'SuperSecret123!',
      });
    orgBToken = orgBResponse.body.accessToken;

    const orgAUser1 = await tenantPrisma.runAuthLookup({ email: orgAUser1Email });
    orgAId = orgAUser1!.organizationId;
    orgAUser1Id = orgAUser1!.id;

    // Drugi user w organizacji A - zarejestrowany bezpośrednio w bazie (nie
    // przez /auth/register, który zawsze tworzy NOWĄ organizację jako
    // ORG_ADMIN) - potrzebny do testu leaderboardu z więcej niż jednym
    // wpisem i do testu scope=department.
    const department = await tenantPrisma.runInOrgContext(orgAId, (tx) =>
      tx.department.create({ data: { organizationId: orgAId, name: `Dział Testowy ${uniqueSuffix}` } }),
    );
    departmentId = department.id;

    // orgAUser2 istnieje wyłącznie jako fixture do testów leaderboardu
    // (drugi wpis w rankingu, wyższe xp) - nigdy się nie loguje w tym
    // teście, więc passwordHash to celowo nieużywalny placeholder.
    await tenantPrisma.runInOrgContext(orgAId, (tx) =>
      tx.user.create({
        data: {
          organizationId: orgAId,
          email: orgAUser2Email,
          passwordHash: 'nieużywany-placeholder-nikt-się-tym-userem-nie-loguje',
          departmentId,
          xp: 500,
          level: 3,
        },
      }),
    );

    // Ranking osób od 5 AKTYWNYCH kont w organizacji (D-309): A ma 2 konta, B jedno - dopełniamy kontami bez XP (na końcu rankingu,
    // remis na 0 XP), które się nie logują. Sprzątanie organizacji kasuje je kaskadowo.
    const orgBForFillers = (await tenantPrisma.runAuthLookup({ email: orgBUserEmail }))!.organizationId;
    for (const [orgId, count, tag] of [
      [orgAId, 3, 'a'],
      [orgBForFillers, 4, 'b'],
    ] as const) {
      for (let i = 0; i < count; i += 1) {
        await tenantPrisma.runInOrgContext(orgId, (tx) =>
          tx.user.create({
            data: { organizationId: orgId, email: `gami-filler-${tag}${i}-${uniqueSuffix}@org-${tag}.gami-e2e-test.test`, passwordHash: 'nieużywany-placeholder', xp: 0, level: 1 },
          }),
        );
      }
    }

    // Kurs 1: pojedynczy blok VIDEO (bez oceny) - ukończenie daje osiągnięcie
    // First Case Closed, bez bonusu za perfect score (score zostaje null).
    const firstStepCourse = await prisma.course.create({
      data: {
        title: `Kurs FIRST_STEP ${uniqueSuffix}`,
        category: 'GENERAL_AWARENESS',
        durationMinutes: 2,
        contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/gami-1.mp4' }],
      },
    });
    firstStepCourseId = firstStepCourse.id;

    // Kurs 2: pojedynczy QUIZ z jedną poprawną odpowiedzią - odpowiedź
    // poprawna daje score=100 -> bonus +50 XP (bez osiągnięcia: to nie moduł 1).
    const perfectScoreCourse = await prisma.course.create({
      data: {
        title: `Kurs PERFECT_SCORE ${uniqueSuffix}`,
        category: 'GENERAL_AWARENESS',
        durationMinutes: 2,
        contentBlocks: [
          {
            type: 'QUIZ',
            prompt: 'Pytanie testowe',
            options: [
              { text: 'Zła odpowiedź', correct: false },
              { text: 'Dobra odpowiedź', correct: true },
            ],
          },
        ],
      },
    });
    perfectScoreCourseId = perfectScoreCourse.id;

    await tenantPrisma.runInOrgContext(orgAId, (tx) =>
      tx.courseAssignment.create({
        data: { organizationId: orgAId, userId: orgAUser1Id, courseId: firstStepCourseId },
      }),
    );
    await tenantPrisma.runInOrgContext(orgAId, (tx) =>
      tx.courseAssignment.create({
        data: { organizationId: orgAId, userId: orgAUser1Id, courseId: perfectScoreCourseId },
      }),
    );
  });

  // Globalny limit 20 żądań/min na adres (ThrottlerModule) - plik robi więcej żądań z jednego adresu (liga działów, D-309); każdy test
  // zaczyna z czystym licznikiem, jak w address-claims/achievements-module2.
  beforeEach(() => {
    (app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> }).storage?.clear();
  });

  afterAll(async () => {
    await prisma.userBadge.deleteMany({ where: { organizationId: orgAId } });
    // Kursy na końcu: przypisania znikają kaskadowo z użytkownikami/organizacjami (mają FORCE RLS, więc deleteMany bez kontekstu
    // organizacji ich nie widzi), a kurs z przypisaniami jest chroniony (RESTRICT, B-032).
    await prisma.user.deleteMany({ where: { email: { endsWith: 'gami-e2e-test.test' } } });
    await prisma.department.deleteMany({ where: { name: { startsWith: 'Dział Testowy' } } });
    await prisma.organization.deleteMany({ where: { name: { endsWith: 'gami-e2e-test.test' } } });
    await prisma.course.deleteMany({ where: { id: { in: [firstStepCourseId, perfectScoreCourseId, ...(leagueCourseId ? [leagueCourseId] : [])] } } });
    if (module1VersionId) await prisma.courseVersion.deleteMany({ where: { id: module1VersionId } });
    if (module1CreatedHere) await prisma.course.deleteMany({ where: { id: module1CourseId } });
    await app.close();
  });

  describe('Auth', () => {
    it('odrzuca wszystkie nowe endpointy bez tokena', async () => {
      await request(app.getHttpServer()).get('/gamification/badges').expect(401);
      await request(app.getHttpServer()).get('/gamification/leaderboard').expect(401);
      await request(app.getHttpServer()).get('/users/me/gamification').expect(401);
      await request(app.getHttpServer()).patch('/users/me/avatar').send({ avatarUrl: 'fox' }).expect(401);
    });
  });

  describe('Happy path: ukończenie kursu -> XP, level, osiągnięcie (D-111)', () => {
    it('ukończenie pierwszego kursu (bez oceny) daje +100 XP i osiągnięcie First Case Closed (+50 XP)', async () => {
      await request(app.getHttpServer())
        .post(`/courses/${firstStepCourseId}/start`)
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);

      const progressResponse = await request(app.getHttpServer())
        .post(`/courses/${firstStepCourseId}/progress`)
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .send({ blockIndex: 0 })
        .expect(200);

      // Odpowiedź /progress sama niesie wynik grywalizacji (dla modala
      // nagrody na froncie), nie tylko GET /users/me/gamification osobno.
      expect(progressResponse.body.gamification).toEqual({
        xpGained: 150,
        newLevel: 2,
        previousLevel: 1,
        leveledUp: true,
        unlockedBadges: [
          // Bez Accept-Language i ustawienia konta - język szkoleń EN (D-133), grafika z public/achievements/en (poprawki m3, pkt c).
          { code: 'first-case-closed', title: 'First Case Closed', icon: 'en/osiagniecie-pierwsza-sprawa', xpReward: 50, rank: 'MILESTONE' },
        ],
        // Konto zaczyna od 0 XP/poziom 1: 0% postępu SPRZED tego ukończenia; awans na poziom 2, więc pasek "przed
        // -> po" (SummaryScreen) kończy się na 100% (przycięty - sam awans/nowy poziom pokazuje osobny komunikat).
        levelProgressBeforePercent: 0,
        levelProgressAfterPercent: 100,
        // B-153: postęp w NOWYM poziomie (2, próg 100..400): 150 XP = 50/300 = 17%.
        levelProgressNewPercent: 17,
        // B-211: XP gracza po tym ukończeniu (konto od 0) - to samo, co GET /users/me/gamification niżej.
        totalXp: 150,
      });

      const summary = await request(app.getHttpServer())
        .get('/users/me/gamification')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);

      // +100 (ukończenie) +50 (xpReward osiągnięcia First Case Closed) = 150
      expect(summary.body.xp).toBe(150);
      expect(summary.body.level).toBe(2); // floor(sqrt(150/100))+1 = 2
      expect(summary.body.badges).toContainEqual(
        expect.objectContaining({ code: 'first-case-closed' }),
      );
    });

    it('GET /gamification/badges: osiągnięcia w kolejności katalogu (moduł 1, potem moduł 2 - D-124), bez wycofanych odznak; tajne niezdobyte bez nazwy', async () => {
      const response = await request(app.getHttpServer())
        .get('/gamification/badges')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);

      expect(response.body.map((b: { code: string }) => b.code)).toEqual([
        'first-case-closed',
        'flawless-case',
        'secret-3',
        'dead-air',
        'perfect-pitch',
        'full-transcript',
        'secret-7',
        // D-202 (migracja 20261122200000): moduł 4 na 100% i postęp w całym kursie.
        'ask-it-first',
        'three-cases',
        'all-cases',
      ]);
      expect(response.body[7]).toMatchObject({ title: 'Ask IT First', rank: 'LEGENDARY', xpReward: 50, icon: 'en/osiagniecie-najpierw-pytam-it', isUnlocked: false });
      expect(response.body[8]).toMatchObject({ title: 'Three Cases', rank: 'MILESTONE', xpReward: 50, conditionText: 'Complete three different trainings.' });
      expect(response.body[9]).toMatchObject({ title: 'Full Set', rank: 'LEGENDARY', xpReward: 100 });
      // Moduł 2 (D-124, migracja 20260929200100): ranga RARE, tajne Off the Record bez nazwy i z neutralną grafiką.
      expect(response.body[3]).toMatchObject({ title: 'Dead Air', rank: 'RARE', xpReward: 25, isUnlocked: false });
      expect(response.body[4]).toMatchObject({ title: 'Perfect Pitch', rank: 'RARE' });
      expect(response.body[5]).toMatchObject({ title: 'Full Transcript', rank: 'LEGENDARY' });
      expect(response.body[6]).toMatchObject({ title: null, rank: 'SECRET', icon: 'en/osiagniecie-tajne-zablokowane', xpReward: 0 });
      expect(JSON.stringify(response.body[6])).not.toMatch(/off-the-record|webinar|record/i);
      expect(response.body[0]).toMatchObject({ title: 'First Case Closed', rank: 'MILESTONE', isUnlocked: true, conditionText: 'Complete any training.' });
      expect(response.body[1]).toMatchObject({ title: 'Flawless Case', rank: 'LEGENDARY', isUnlocked: false, unlockedAt: null });
      expect(response.body[2]).toMatchObject({
        title: null,
        description: null,
        conditionText: null,
        rank: 'SECRET',
        hidden: true,
        icon: 'en/osiagniecie-tajne-zablokowane',
        lockedIcon: 'en/osiagniecie-tajne-zablokowane',
        xpReward: 0,
        isUnlocked: false,
      });
      // Nic w odpowiedzi nie zdradza tajnego osiągnięcia - także nazwa pliku grafiki (neutralna).
      expect(JSON.stringify(response.body[2])).not.toMatch(/curious|ciekawsk|detekty|gr[ęa]/i);

      // Przeglądarka po polsku (poprawki m3, pkt c): nazwy, warunki i grafiki PL; tajne niezdobyte nadal bez nazwy.
      const polish = await request(app.getHttpServer())
        .get('/gamification/badges')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .set('Accept-Language', 'pl-PL,pl;q=0.9')
        .expect(200);
      expect(polish.body[0]).toMatchObject({ title: 'Pierwszy moduł ukończony', conditionText: 'Ukończ dowolne szkolenie.', icon: 'pl/osiagniecie-pierwsza-sprawa' });
      expect(polish.body[3]).toMatchObject({ title: 'Cisza na linii' });
      expect(polish.body[2]).toMatchObject({ title: null, icon: 'pl/osiagniecie-tajne-zablokowane' });
      // Tajność (D-111) także w tekstach PL: nic o grze z pulpitu ani o webinarze.
      expect(JSON.stringify(polish.body[2])).not.toMatch(/ciekawsk|detekty|curious|gr[ęa]/i);
      expect(JSON.stringify(polish.body[6])).not.toMatch(/protok|webinar|record/i);
    });

    it('ukończenie drugiego kursu ze 100% wyniku dolicza bonus 100%, bez nowego osiągnięcia (to nie moduł 1)', async () => {
      await request(app.getHttpServer())
        .post(`/courses/${perfectScoreCourseId}/start`)
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);

      const response = await request(app.getHttpServer())
        .post(`/courses/${perfectScoreCourseId}/progress`)
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .send({ blockIndex: 0, answer: 1 })
        .expect(200);
      expect(response.body.score).toBe(100);

      const summary = await request(app.getHttpServer())
        .get('/users/me/gamification')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);

      // 150 (z poprzedniego testu) + 100 (ukończenie) + 50 (bonus 100%) = 300; First Case Closed już zdobyte (bez drugiego XP).
      expect(response.body.gamification.unlockedBadges).toEqual([]);
      expect(summary.body.xp).toBe(300);
      expect(summary.body.badges.map((b: { code: string }) => b.code)).toEqual(['first-case-closed']);
    });

    it('UserBadge zapisuje prawidłowe organizationId (nie null, zgodne z organizacją usera)', async () => {
      const badges = await tenantPrisma.runInOrgContext(orgAId, (tx) =>
        tx.userBadge.findMany({ where: { userId: orgAUser1Id } }),
      );
      expect(badges).toHaveLength(1);
      for (const badge of badges) {
        expect(badge.organizationId).toBe(orgAId);
      }
    });
  });

  describe('Osiągnięcia: przyznanie wsteczne, idempotencja, izolacja A/B (D-111)', () => {
    let orgBId: string;
    let orgBUserId: string;
    const completedAt = new Date('2026-09-01T10:00:00.000Z');
    const easterEggAt = '2026-09-01T09:50:00.000Z';

    beforeAll(async () => {
      // Moduł 1 rozpoznajemy po slugu (D-062). W bazie deweloperskiej może już być zaimportowany - wtedy dokładamy tylko
      // własną wersję testową (sprzątana na końcu), inaczej tworzymy kurs.
      const existing = await prisma.course.findUnique({ where: { slug: 'wyludzone-haslo' } });
      if (existing) {
        module1CourseId = existing.id;
      } else {
        module1CourseId = (
          await prisma.course.create({
            data: { title: 'Wyłudzone hasło', slug: 'wyludzone-haslo', category: 'PHISHING_SOCIAL_ENGINEERING', durationMinutes: 12, contentBlocks: [] },
          })
        ).id;
        module1CreatedHere = true;
      }
      const lastVersion = await prisma.courseVersion.findFirst({ where: { courseId: module1CourseId }, orderBy: { version: 'desc' } });
      const blocks = [
        {
          id: 'scena',
          type: 'SCENE_HOTSPOTS',
          hotspots: [{ id: 'dowod', evidence: true, note: { text: 'Ślad' } }],
        },
      ];
      module1VersionId = (
        await prisma.courseVersion.create({
          data: {
            courseId: module1CourseId,
            version: (lastVersion?.version ?? 0) + 1,
            schemaVersion: 5,
            contentHash: `gami-e2e-${uniqueSuffix}`,
            contentBlocks: blocks,
            blockCount: blocks.length,
          },
        })
      ).id;

      const orgBUser = await tenantPrisma.runAuthLookup({ email: orgBUserEmail });
      orgBId = orgBUser!.organizationId;
      orgBUserId = orgBUser!.id;
      // Stan sprzed wdrożenia osiągnięć: sprawa zamknięta na 100%, komplet dowodów, easter egg znaleziony (wyróżnienie z Q).
      await tenantPrisma.runInOrgContext(orgBId, (tx) =>
        tx.courseAssignment.create({
          data: {
            organizationId: orgBId,
            userId: orgBUserId,
            courseId: module1CourseId,
            courseVersionId: module1VersionId,
            status: 'COMPLETED',
            score: 100,
            currentBlockIndex: 1,
            completedAt,
            progress: {
              v: 2,
              blocks: { scena: { type: 'SCENE_HOTSPOTS', done: true, answeredAt: easterEggAt, weight: 0, easterEggs: ['ciekawski-detektyw'] } },
              notes: ['scena.dowod'],
            },
          },
        }),
      );
    });

    // Sprzątanie wersji i kursu: w afterAll całego pliku, PO organizacjach (przypisania znikają z nimi kaskadowo, a wersja
    // z przypisaniem jest chroniona - RESTRICT).
    it('przyznanie wsteczne: kto spełnił warunki wcześniej, dostaje wszystkie trzy, z datą spełnienia warunku i bez XP', async () => {
      const xpBefore = (await tenantPrisma.runInOrgContext(orgBId, (tx) => tx.user.findUniqueOrThrow({ where: { id: orgBUserId } }))).xp;
      const response = await request(app.getHttpServer())
        .get('/gamification/badges')
        .set('Authorization', `Bearer ${orgBToken}`)
        .set('Accept-Language', 'pl-PL')
        .expect(200);

      expect(response.body).toEqual([
        expect.objectContaining({ code: 'first-case-closed', isUnlocked: true, unlockedAt: completedAt.toISOString() }),
        expect.objectContaining({ code: 'flawless-case', isUnlocked: true, unlockedAt: completedAt.toISOString() }),
        expect.objectContaining({
          code: 'curious-detective',
          title: 'Ciekawski detektyw',
          description: 'Otworzyłeś podejrzaną grę na służbowym pulpicie. Na szczęście tylko w ćwiczeniu.',
          icon: 'pl/osiagniecie-ciekawski-detektyw-4409e316',
          isUnlocked: true,
          unlockedAt: easterEggAt,
        }),
        // Moduł 2 (D-124): B nie ma podejścia do modułu 2 - backfill v2 nic tu nie przyznał; tajne Off the Record bez nazwy.
        expect.objectContaining({ code: 'dead-air', isUnlocked: false }),
        expect.objectContaining({ code: 'perfect-pitch', isUnlocked: false }),
        expect.objectContaining({ code: 'full-transcript', isUnlocked: false }),
        expect.objectContaining({ code: 'secret-7', title: null, isUnlocked: false }),
        // D-202: B ma jedno ukończenie (moduł 1) - bez Najpierw pytam IT, Trzech spraw i Kompletu (komplet wymaga też trzech modułów).
        expect.objectContaining({ code: 'ask-it-first', isUnlocked: false }),
        expect.objectContaining({ code: 'three-cases', isUnlocked: false }),
        expect.objectContaining({ code: 'all-cases', isUnlocked: false }),
      ]);
      const xpAfter = (await tenantPrisma.runInOrgContext(orgBId, (tx) => tx.user.findUniqueOrThrow({ where: { id: orgBUserId } }))).xp;
      expect(xpAfter).toBe(xpBefore);
    });

    it('idempotentne: kolejne (także równoległe) wejścia nie dublują osiągnięć', async () => {
      const results = await Promise.allSettled(
        [1, 2, 3].map(() => request(app.getHttpServer()).get('/gamification/badges').set('Authorization', `Bearer ${orgBToken}`)),
      );
      for (const result of results) expect(result.status === 'fulfilled' && result.value.status).toBe(200);
      const rows = await tenantPrisma.runInOrgContext(orgBId, (tx) => tx.userBadge.findMany({ where: { userId: orgBUserId } }));
      expect(rows).toHaveLength(3);
    });

    it('izolacja A/B: osiągnięcia użytkownika B są wyłącznie w organizacji B; A ich nie dostaje i nie widzi', async () => {
      const inOrgA = await tenantPrisma.runInOrgContext(orgAId, (tx) => tx.userBadge.findMany({ where: { userId: orgBUserId } }));
      expect(inOrgA).toEqual([]);
      const orgBRows = await tenantPrisma.runInOrgContext(orgBId, (tx) => tx.userBadge.findMany({ where: { userId: orgBUserId } }));
      expect(orgBRows.every((row) => row.organizationId === orgBId)).toBe(true);

      const orgA = await request(app.getHttpServer()).get('/gamification/badges').set('Authorization', `Bearer ${orgAUser1Token}`).expect(200);
      expect(orgA.body.filter((b: { isUnlocked: boolean }) => b.isUnlocked).map((b: { code: string }) => b.code)).toEqual(['first-case-closed']);
      expect(orgA.body[2].code).toBe('secret-3');
    });

    // X, część 3 (D-112): przypinanie - użytkownik B ma już trzy osiągnięcia (przyznanie wsteczne wyżej). Testy poniżej zależą od
    // stanu z poprzednich `it` (kolejność w pliku, --runInBand): osiągnięcia B i przypięcia są budowane krok po kroku.
    const pin = (token: string, codes: string[]) =>
      request(app.getHttpServer()).put('/gamification/pinned').set('Authorization', `Bearer ${token}`).send({ codes });
    // Przeglądarka po polsku - nazwy przypiętych osiągnięć i „Tajne osiągnięcie” w języku szkoleń PL (poprawki m3, pkt c).
    const board = (token: string) =>
      request(app.getHttpServer()).get('/gamification/leaderboard').set('Authorization', `Bearer ${token}`).set('Accept-Language', 'pl-PL');

    it('przypięcie dwóch zdobytych -> widać je przy nazwisku w rankingu (w kolejności przypięcia) i na profilu', async () => {
      await pin(orgBToken, ['flawless-case', 'first-case-closed']).expect(200, { pinned: ['flawless-case', 'first-case-closed'] });

      const ranking = await board(orgBToken).expect(200);
      expect(ranking.body.enabled).toBe(true);
      const mine = ranking.body.top.find((entry: { userId: string }) => entry.userId === orgBUserId);
      expect(mine.pinned).toEqual([
        { code: 'flawless-case', title: 'Moduł bez skazy', icon: 'pl/osiagniecie-perfekcyjne-sledztwo', rank: 'LEGENDARY' },
        { code: 'first-case-closed', title: 'Pierwszy moduł ukończony', icon: 'pl/osiagniecie-pierwsza-sprawa', rank: 'MILESTONE' },
      ]);
      expect(ranking.body.me).toMatchObject({ userId: orgBUserId, rank: mine.rank });

      const profile = await request(app.getHttpServer()).get('/gamification/badges').set('Authorization', `Bearer ${orgBToken}`).expect(200);
      expect(profile.body.map((b: { code: string; pinned: number | null }) => [b.code, b.pinned])).toEqual([
        ['first-case-closed', 2],
        ['flawless-case', 1],
        ['curious-detective', null],
        ['dead-air', null],
        ['perfect-pitch', null],
        ['full-transcript', null],
        ['secret-7', null],
        ['ask-it-first', null],
        ['three-cases', null],
        ['all-cases', null],
      ]);
    });

    it('czwarta odznaka odrzucona („Możesz przypiąć maksymalnie 3 odznaki.”); lista bez zmian', async () => {
      const response = await pin(orgBToken, ['flawless-case', 'first-case-closed', 'curious-detective', 'inny']).expect(400);
      expect(JSON.stringify(response.body)).toContain('Możesz przypiąć maksymalnie 3 odznaki.');
      const ranking = await board(orgBToken).expect(200);
      expect(ranking.body.me.pinned.map((p: { code: string }) => p.code)).toEqual(['flawless-case', 'first-case-closed']);
    });

    it('niezdobyte (także tajne) i duplikaty odrzucone; zmiana kolejności i odpięcie to ten sam zapis', async () => {
      // Użytkownik A ma tylko First Case Closed.
      await pin(orgAUser1Token, ['flawless-case']).expect(400);
      await pin(orgAUser1Token, ['curious-detective']).expect(400);
      await pin(orgAUser1Token, ['first-case-closed', 'first-case-closed']).expect(400);
      await pin(orgAUser1Token, ['first-case-closed']).expect(200);

      await pin(orgBToken, ['first-case-closed', 'curious-detective', 'flawless-case']).expect(200);
      expect((await board(orgBToken)).body.me.pinned.map((p: { code: string }) => p.code)).toEqual(['first-case-closed', 'curious-detective', 'flawless-case']);
      await pin(orgBToken, []).expect(200, { pinned: [] });
      expect((await board(orgBToken)).body.me.pinned).toEqual([]);
      await pin(orgBToken, ['flawless-case', 'first-case-closed']).expect(200);
    });

    it('izolacja A/B: ranking organizacji A nie pokazuje użytkownika B ani jego przypięć; B nie widzi A', async () => {
      const orgA = await board(orgAUser1Token).expect(200);
      const orgB = await board(orgBToken).expect(200);
      expect(JSON.stringify(orgA.body)).not.toContain(orgBUserId);
      expect(JSON.stringify(orgA.body)).not.toContain('flawless-case');
      expect(JSON.stringify(orgB.body)).not.toContain(orgAUser1Id);
      // Wpis A ma swoje przypięcie (First Case Closed) - tylko w rankingu A.
      expect(orgA.body.me).toMatchObject({ userId: orgAUser1Id, pinned: [expect.objectContaining({ code: 'first-case-closed' })] });
    });

    it('admin organizacji wyłącza ranking: ranking B bez wpisów, ranking A bez zmian; ponowne włączenie przywraca', async () => {
      await request(app.getHttpServer()).patch('/organization/settings').set('Authorization', `Bearer ${orgBToken}`).send({ leaderboardEnabled: false }).expect(200);
      expect((await board(orgBToken).expect(200)).body).toEqual({ enabled: false, available: false, total: 0, departments: [], top: [], me: null });
      expect((await board(orgAUser1Token).expect(200)).body.enabled).toBe(true);
      const settings = await request(app.getHttpServer()).get('/organization/me').set('Authorization', `Bearer ${orgBToken}`).expect(200);
      expect(settings.body.leaderboardEnabled).toBe(false);
      await request(app.getHttpServer()).patch('/organization/settings').set('Authorization', `Bearer ${orgBToken}`).send({ leaderboardEnabled: true }).expect(200);
      expect((await board(orgBToken).expect(200)).body.enabled).toBe(true);
    });

    describe('rola EMPLOYEE i tajne osiągnięcie w rankingu', () => {
      let employeeToken: string;
      let employeeId: string;

      beforeAll(async () => {
        // orgAUser2 (EMPLOYEE, ACTIVE; fixture z beforeAll pliku) - token podpisany jak w course-catalog.e2e-spec.ts, bo konto
        // nie ma hasła. Dostaje tajne osiągnięcie (jakby znalazł easter egga) w kontekście SWOJEJ organizacji.
        const employee = await tenantPrisma.runInOrgContext(orgAId, (tx) => tx.user.findFirstOrThrow({ where: { email: orgAUser2Email } }));
        employeeId = employee.id;
        employeeToken = await app.get(JwtService).signAsync(
          { sub: employee.id, organizationId: orgAId, role: employee.role, email: employee.email },
          { secret: app.get(ConfigService).get<string>('JWT_SECRET'), expiresIn: '15m' },
        );
        const secret = await prisma.badge.findUniqueOrThrow({ where: { code: 'curious-detective' } });
        await tenantPrisma.runInOrgContext(orgAId, (tx) => tx.userBadge.create({ data: { userId: employee.id, badgeId: secret.id, organizationId: orgAId } }));
      });

      it('EMPLOYEE przypina swoje zdobyte (happy path głównej grupy użytkowników)', async () => {
        await pin(employeeToken, ['curious-detective']).expect(200, { pinned: ['curious-detective'] });
      });

      it('przypięte tajne: współpracownik, który go nie zdobył, widzi „Tajne osiągnięcie” bez kodu i grafiki; właściciel - pełne', async () => {
        const forColleague = await board(orgAUser1Token).expect(200);
        const employeeRow = forColleague.body.top.find((entry: { userId: string }) => entry.userId === employeeId);
        expect(employeeRow.pinned).toEqual([{ code: 'secret-1', title: 'Tajne osiągnięcie', icon: 'pl/osiagniecie-tajne-zablokowane', rank: 'SECRET' }]);
        expect(JSON.stringify(forColleague.body)).not.toMatch(/curious|ciekawsk/i);

        const forOwner = await board(employeeToken).expect(200);
        expect(forOwner.body.me.pinned).toEqual([
          { code: 'curious-detective', title: 'Ciekawski detektyw', icon: 'pl/osiagniecie-ciekawski-detektyw-4409e316', rank: 'SECRET' },
        ]);
      });

      it('EMPLOYEE nie wyłączy rankingu (403), stan bez zmian', async () => {
        await request(app.getHttpServer()).patch('/organization/settings').set('Authorization', `Bearer ${employeeToken}`).send({ leaderboardEnabled: false }).expect(403);
        expect((await board(orgAUser1Token).expect(200)).body.enabled).toBe(true);
      });
    });

    it('bez tokena - 401; pola spoza DTO odrzucone (userId nie da się podrzucić)', async () => {
      await request(app.getHttpServer()).put('/gamification/pinned').send({ codes: [] }).expect(401);
      await request(app.getHttpServer()).put('/gamification/pinned').set('Authorization', `Bearer ${orgBToken}`).send({ codes: [], userId: orgAUser1Id }).expect(400);
    });
  });

  describe('Avatar', () => {
    it('akceptuje preset z listy dozwolonych avatarów', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .send({ avatarUrl: 'fox' })
        .expect(200);
      expect(response.body.avatarUrl).toBe('fox');
    });

    // D-067 (B-075): zewnętrzne adresy nie są już przyjmowane - CSP i tak nie pozwalała ich
    // wyświetlić, a obcy serwer widział adresy IP oglądających. Własne zdjęcie idzie uploadem.
    it('odrzuca zewnętrzny adres https (tylko presety albo wgrany plik)', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .send({ avatarUrl: 'https://example.test/custom-avatar.png' })
        .expect(400);
    });

    it('odrzuca podszycie się pod znacznik wgranego obrazka (upload: ustawia wyłącznie serwer)', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .send({ avatarUrl: 'upload:deadbeefdeadbeef' })
        .expect(400);
    });

    it('odrzuca wartość, która nie jest ani presetem, ani poprawnym URL', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .send({ avatarUrl: 'nie-preset-i-nie-url' })
        .expect(400);
    });

    it('odrzuca protokół inny niż http/https (np. javascript:)', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .send({ avatarUrl: 'javascript:alert(1)' })
        .expect(400);
    });
  });

  // Własne zdjęcie (D-067): obraz jest kodowany od nowa po stronie API i trzymany w bazie
  // (tabela z organizationId i RLS), a nie w zewnętrznym magazynie.
  describe('Własny avatar z pliku', () => {
    // Najmniejszy poprawny PNG (1x1) - wystarcza, żeby sharp miał co zdekodować.
    const onePixelPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );

    it('wgrywa plik, ustawia znacznik upload:<hash> i serwuje obrazek jako webp', async () => {
      const upload = await request(app.getHttpServer())
        .post('/users/me/avatar/image')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .attach('file', onePixelPng, { filename: 'avatar.png', contentType: 'image/png' })
        .expect(200);
      expect(upload.body.avatarUrl).toMatch(/^upload:[0-9a-f]{16}$/);

      const image = await request(app.getHttpServer())
        .get(`/users/${orgAUser1Id}/avatar/image`)
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);
      expect(image.headers['content-type']).toBe('image/webp');
      expect(image.headers['x-content-type-options']).toBe('nosniff');
      expect(image.body.length).toBeGreaterThan(0);

      // Avatar pojawia się też w zwykłym GET /users/me/avatar (Topbar).
      const own = await request(app.getHttpServer())
        .get('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);
      expect(own.body.avatarUrl).toBe(upload.body.avatarUrl);
    });

    it('izolacja tenantów: użytkownik organizacji B nie pobierze avatara użytkownika organizacji A', async () => {
      await request(app.getHttpServer())
        .post('/users/me/avatar/image')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .attach('file', onePixelPng, { filename: 'avatar.png', contentType: 'image/png' })
        .expect(200);

      await request(app.getHttpServer())
        .get(`/users/${orgAUser1Id}/avatar/image`)
        .set('Authorization', `Bearer ${orgBToken}`)
        .expect(404);
    });

    it('odrzuca plik, który nie jest obrazem (np. SVG ze skryptem)', async () => {
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'utf8');
      await request(app.getHttpServer())
        .post('/users/me/avatar/image')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .attach('file', svg, { filename: 'avatar.svg', contentType: 'image/svg+xml' })
        .expect(400);
    });

    it('odrzuca plik podszywający się pod obraz nagłówkiem Content-Type', async () => {
      await request(app.getHttpServer())
        .post('/users/me/avatar/image')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .attach('file', Buffer.from('to nie jest obraz', 'utf8'), { filename: 'avatar.png', contentType: 'image/png' })
        .expect(400);
    });

    it('usunięcie zdjęcia czyści avatar i obrazek przestaje być dostępny', async () => {
      await request(app.getHttpServer())
        .post('/users/me/avatar/image')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .attach('file', onePixelPng, { filename: 'avatar.png', contentType: 'image/png' })
        .expect(200);

      await request(app.getHttpServer())
        .delete('/users/me/avatar/image')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);

      const own = await request(app.getHttpServer())
        .get('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);
      expect(own.body.avatarUrl).toBeNull();

      await request(app.getHttpServer())
        .get(`/users/${orgAUser1Id}/avatar/image`)
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(404);
    });

    it('wybór presetu kasuje wcześniej wgrany obrazek (bez osieroconych danych osobowych)', async () => {
      await request(app.getHttpServer())
        .post('/users/me/avatar/image')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .attach('file', onePixelPng, { filename: 'avatar.png', contentType: 'image/png' })
        .expect(200);

      await request(app.getHttpServer())
        .patch('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .send({ avatarUrl: 'owl' })
        .expect(200);

      await request(app.getHttpServer())
        .get(`/users/${orgAUser1Id}/avatar/image`)
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(404);

      const stored = await tenantPrisma.runInOrgContext(orgAId, (tx) =>
        tx.userAvatarImage.findMany({ where: { userId: orgAUser1Id } }),
      );
      expect(stored).toHaveLength(0);
    });

    it('bez tokena nie da się ani wgrać, ani pobrać obrazka', async () => {
      await request(app.getHttpServer())
        .post('/users/me/avatar/image')
        .attach('file', onePixelPng, { filename: 'avatar.png', contentType: 'image/png' })
        .expect(401);
      await request(app.getHttpServer()).get(`/users/${orgAUser1Id}/avatar/image`).expect(401);
    });
  });

  describe('Leaderboard', () => {
    it('scope=organization zwraca ranking posortowany malejąco po XP, wyłącznie z własnej organizacji', async () => {
      const response = await request(app.getHttpServer())
        .get('/gamification/leaderboard')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);

      const userIds = response.body.top.map((entry: { userId: string }) => entry.userId);
      expect(userIds).toContain(orgAUser1Id);

      // orgAUser2 ma xp=500 (ustawione w fixture), więc powinien być przed
      // orgAUser1 (300 XP w tym momencie) w rankingu malejącym po XP.
      const ranks = new Map(response.body.top.map((e: { userId: string; rank: number }) => [e.userId, e.rank]));
      const user2Entry = response.body.top.find((e: { xp: number }) => e.xp === 500);
      expect(user2Entry).toBeDefined();
      expect(ranks.get(user2Entry.userId)).toBeLessThan(ranks.get(orgAUser1Id) as number);
      // D-309, D-346: imię i pełne nazwisko, nazwa działu (bez id), moduły; bez e-maila.
      for (const entry of response.body.top) {
        expect(Object.keys(entry).sort()).toEqual(['avatarUrl', 'department', 'firstName', 'lastInitial', 'lastName', 'level', 'modules', 'pinned', 'rank', 'userId', 'xp']);
      }
      expect(JSON.stringify(response.body)).not.toContain('@');
      // 2 konta z testu + 3 uzupełniające. Mianownik modułów (katalog) ten sam dla wszystkich.
      expect(response.body.total).toBe(5);
      expect(new Set(response.body.top.map((e: { modules: { total: number } }) => e.modules.total)).size).toBe(1);
      // „Dział Testowy” ma jedną osobę - poniżej progu 5 nazwa działu nie jest pokazywana (jak w lidze działów).
      expect(user2Entry.department).toBeNull();
      // Konta uzupełniające (0 XP) - remis, to samo miejsce (D-309).
      const zeroRanks = new Set(response.body.top.filter((e: { xp: number }) => e.xp === 0).map((e: { rank: number }) => e.rank));
      expect(zeroRanks.size).toBe(1);
      expect(response.body.me).toMatchObject({ userId: orgAUser1Id, rank: ranks.get(orgAUser1Id) });
    });

    it('izolacja tenantów: leaderboard organizacji B nigdy nie zawiera userów organizacji A', async () => {
      const orgAResponse = await request(app.getHttpServer())
        .get('/gamification/leaderboard')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);
      const orgBResponse = await request(app.getHttpServer())
        .get('/gamification/leaderboard')
        .set('Authorization', `Bearer ${orgBToken}`)
        .expect(200);

      const orgAUserIds = orgAResponse.body.top.map((e: { userId: string }) => e.userId);
      const orgBUserIds = orgBResponse.body.top.map((e: { userId: string }) => e.userId);

      expect(orgAUserIds).toContain(orgAUser1Id);
      expect(orgBUserIds).not.toContain(orgAUser1Id);
      expect(orgAUserIds.some((id: string) => orgBUserIds.includes(id))).toBe(false);
    });

    it('scope=department zwraca tylko userów z działu requestera', async () => {
      // orgAUser1 nie ma przypisanego działu - pusty ranking, nie błąd.
      const noDeptResponse = await request(app.getHttpServer())
        .get('/gamification/leaderboard?scope=department')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(200);
      expect(noDeptResponse.body).toEqual({ enabled: true, available: true, total: 0, departments: [], top: [], me: null });
    });

    it('organizacja poniżej 5 aktywnych osób (D-309): ranking niedostępny; ranking działów pusty', async () => {
      const small = await registerVerified(app, tenantPrisma, { email: `gami-small-${uniqueSuffix}@org-small.gami-e2e-test.test`, password: 'SuperSecret123!' });
      const token = small.body.accessToken;
      const board = await request(app.getHttpServer()).get('/gamification/leaderboard').set('Authorization', `Bearer ${token}`).expect(200);
      expect(board.body).toEqual({ enabled: true, available: false, total: 0, departments: [], top: [], me: null });
      const departments = await request(app.getHttpServer()).get('/gamification/departments').set('Authorization', `Bearer ${token}`).expect(200);
      expect(departments.body).toMatchObject({ enabled: true, period: 'quarter', departments: [] });
    });

    it('ranking działów (D-309): działy od 5 osób, punkty na osobę, „Twój dział”; izolacja A/B; okres; obce parametry 400', async () => {
      // Organizacja A: dwa działy po 5 aktywnych osób; jedno ukończenie w dziale „Alfa” w bieżącym kwartale.
      const [alfa, beta] = await tenantPrisma.runInOrgContext(orgAId, async (tx) => [
        await tx.department.create({ data: { organizationId: orgAId, name: `Alfa ${uniqueSuffix}` } }),
        await tx.department.create({ data: { organizationId: orgAId, name: `Beta ${uniqueSuffix}` } }),
      ]);
      const alfaIds: string[] = [];
      for (const [dept, tag] of [
        [alfa, 'alfa'],
        [beta, 'beta'],
      ] as const) {
        for (let i = 0; i < 5; i += 1) {
          const user = await tenantPrisma.runInOrgContext(orgAId, (tx) =>
            tx.user.create({ data: { organizationId: orgAId, email: `gami-${tag}${i}-${uniqueSuffix}@org-a.gami-e2e-test.test`, passwordHash: 'x', departmentId: dept.id } }),
          );
          if (tag === 'alfa') alfaIds.push(user.id);
        }
      }
      const course = await prisma.course.create({ data: { title: `Liga ${uniqueSuffix}`, category: 'GENERAL_AWARENESS', durationMinutes: 5, contentBlocks: [] } });
      leagueCourseId = course.id;
      await tenantPrisma.runInOrgContext(orgAId, (tx) =>
        tx.courseAssignment.create({ data: { organizationId: orgAId, userId: alfaIds[0], courseId: course.id, status: 'COMPLETED', completedAt: new Date() } }),
      );
      const alfaToken = await app.get(JwtService).signAsync(
        { sub: alfaIds[1], organizationId: orgAId, role: 'EMPLOYEE', email: `gami-alfa1-${uniqueSuffix}@org-a.gami-e2e-test.test` },
        { secret: app.get(ConfigService).get<string>('JWT_SECRET'), expiresIn: '15m' },
      );

      const quarter = await request(app.getHttpServer()).get('/gamification/departments?period=quarter').set('Authorization', `Bearer ${alfaToken}`).expect(200);
      const rows = quarter.body.departments.filter((row: { name: string }) => row.name.endsWith(String(uniqueSuffix)));
      expect(rows).toEqual([
        { name: `Alfa ${uniqueSuffix}`, people: 5, pointsPerPerson: 20, mine: true },
        { name: `Beta ${uniqueSuffix}`, people: 5, pointsPerPerson: 0, mine: false },
      ]);
      expect(JSON.stringify(quarter.body)).not.toContain(alfa.id);
      expect(quarter.body.quarter).toEqual({ label: expect.stringMatching(/^Q[1-4]$/), year: expect.any(Number) });
      const all = await request(app.getHttpServer()).get('/gamification/departments?period=all').set('Authorization', `Bearer ${alfaToken}`).expect(200);
      expect(all.body.period).toBe('all');

      // Ranking osób: dział od 5 osób ma nazwę przy wpisie; scope=department działa od progu.
      const people = await request(app.getHttpServer()).get('/gamification/leaderboard').set('Authorization', `Bearer ${alfaToken}`).expect(200);
      expect(people.body.me).toMatchObject({ userId: alfaIds[1], department: `Alfa ${uniqueSuffix}` });
      const inDept = await request(app.getHttpServer()).get('/gamification/leaderboard?scope=department').set('Authorization', `Bearer ${alfaToken}`).expect(200);
      expect(inDept.body.available).toBe(true);
      expect(inDept.body.top.every((entry: { department: string }) => entry.department === `Alfa ${uniqueSuffix}`)).toBe(true);

      // Filtr działu i okres (D-346): lista działów od progu; ukończenie z tego tygodnia daje 100 XP w „Ten tydzień”, choć konto ma 0 XP.
      const boardOf = (token: string, query: string) =>
        request(app.getHttpServer()).get(`/gamification/leaderboard?${query}`).set('Authorization', `Bearer ${token}`);
      expect(people.body.departments).toEqual(expect.arrayContaining([expect.objectContaining({ id: alfa.id }), expect.objectContaining({ id: beta.id })]));
      // „Dział Testowy” (jedna osoba) nie trafia do filtra, a jego id nic nie zdradza.
      expect(JSON.stringify(people.body.departments)).not.toContain(departmentId);
      const tooSmall = await boardOf(alfaToken, `departmentId=${departmentId}`).expect(200);
      expect(tooSmall.body).toMatchObject({ enabled: true, available: false, total: 0, top: [], me: null });
      const alfaBoard = await boardOf(alfaToken, `departmentId=${alfa.id}`).expect(200);
      expect(alfaBoard.body).toMatchObject({ available: true, total: 5 });
      expect(alfaBoard.body.top.map((entry: { userId: string }) => entry.userId).sort()).toEqual([...alfaIds].sort());
      for (const period of ['week', 'month']) {
        const inPeriod = await boardOf(alfaToken, `period=${period}&departmentId=${alfa.id}`).expect(200);
        expect(inPeriod.body.top).toEqual([expect.objectContaining({ userId: alfaIds[0], rank: 1, xp: 100 })]);
        expect(inPeriod.body.me).toBeNull();
      }
      // D-247: przypisanie dołożone po kliknięciu w symulację niczego nie zmienia we wpisie widocznym dla współpracowników.
      const entryOf = async (userId: string) =>
        (await boardOf(alfaToken, `departmentId=${alfa.id}`).expect(200)).body.top.find((entry: { userId: string }) => entry.userId === userId);
      const beforeClick = await entryOf(alfaIds[2]);
      expect(beforeClick).toBeDefined();
      await tenantPrisma.runInOrgContext(orgAId, (tx) =>
        tx.courseAssignment.create({ data: { organizationId: orgAId, userId: alfaIds[2], courseId: module1CourseId, source: 'PHISHING_CLICK' } }),
      );
      expect(await entryOf(alfaIds[2])).toEqual(beforeClick);
      // Dopiero ukończenie modułu z katalogu podnosi licznik; mianownik (katalog) zostaje.
      expect(beforeClick.modules.completed).toBe(0);
      await tenantPrisma.runInOrgContext(orgAId, (tx) =>
        tx.courseAssignment.updateMany({
          where: { organizationId: orgAId, userId: alfaIds[2], courseId: module1CourseId },
          data: { status: 'COMPLETED', completedAt: new Date() },
        }),
      );
      expect((await entryOf(alfaIds[2])).modules).toEqual({ completed: 1, total: beforeClick.modules.total });
      // Izolacja A/B: B z id działu A dostaje to samo co dla nieistniejącego działu; XP z okresu A nie widać w B.
      const foreign = await boardOf(orgBToken, `departmentId=${alfa.id}`).expect(200);
      const unknownId = 'brak';
      const missing = await boardOf(orgBToken, `departmentId=${unknownId}`).expect(200);
      expect(foreign.body).toEqual(missing.body);
      expect(foreign.body).toMatchObject({ available: false, top: [], me: null });
      const orgBWeek = await boardOf(orgBToken, 'period=week').expect(200);
      expect(JSON.stringify(orgBWeek.body)).not.toContain(alfaIds[0]);
      await boardOf(alfaToken, 'period=rok').expect(400);
      await boardOf(alfaToken, 'departmentId=').expect(400);

      // Izolacja: organizacja B nie widzi działów A.
      const orgB = await request(app.getHttpServer()).get('/gamification/departments').set('Authorization', `Bearer ${orgBToken}`).expect(200);
      expect(JSON.stringify(orgB.body)).not.toContain(String(uniqueSuffix));
      await request(app.getHttpServer()).get('/gamification/departments?period=rok').set('Authorization', `Bearer ${alfaToken}`).expect(400);
      await request(app.getHttpServer()).get(`/gamification/departments?organizationId=${orgAId}`).set('Authorization', `Bearer ${orgBToken}`).expect(400);
      await request(app.getHttpServer()).get('/gamification/departments').expect(401);
    });

    it('ignoruje/odrzuca zmanipulowane organizationId w query - liczy się WYŁĄCZNIE JWT', async () => {
      // DTO (LeaderboardQueryDto) deklaruje tylko `scope` - globalny
      // ValidationPipe (forbidNonWhitelisted) odrzuca każde dodatkowe pole,
      // w tym próbę przemycenia organizationId/userId przez query.
      await request(app.getHttpServer())
        .get('/gamification/leaderboard?scope=organization&organizationId=cudza-organizacja')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(400);
    });

    it('odrzuca nieprawidłową wartość scope', async () => {
      await request(app.getHttpServer())
        .get('/gamification/leaderboard?scope=cala-platforma')
        .set('Authorization', `Bearer ${orgAUser1Token}`)
        .expect(400);
    });
  });
});
