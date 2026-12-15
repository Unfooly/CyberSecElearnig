import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

// Licznik „dni nauki z rzędu” (D-345): GET /gamification/streak zwraca same liczby własnego profilu; dzień nauki zapisuje zapis postępu
// bloku (w strefie organizacji, raz na dzień, odpornie na wyścig); izolacja organizacji A/B i osób w organizacji; RLS bez UPDATE/DELETE.
describe('Licznik dni nauki /gamification/streak (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let gamification: GamificationService;

  const suffix = Date.now();
  const domainSuffix = 'gami-streak-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;

  let courseId: string;
  interface Org {
    organizationId: string;
    adminId: string;
    adminToken: string;
  }
  let orgA: Org;
  let orgB: Org;
  let pending: Org;
  let colleagueId: string;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    gamification = app.get(GamificationService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);

    courseId = (
      await prisma.course.create({
        data: {
          title: `Seria kurs ${suffix}`,
          category: 'EMAIL_SECURITY',
          durationMinutes: 5,
          contentBlocks: [
            { type: 'VIDEO', url: 'https://example.test/1.mp4' },
            { type: 'VIDEO', url: 'https://example.test/2.mp4' },
            { type: 'VIDEO', url: 'https://example.test/3.mp4' },
          ],
        },
      })
    ).id;

    orgA = await newOrg('a');
    orgB = await newOrg('b');
    pending = await newOrg('p', false);
    colleagueId = await tenantPrisma.runInOrgContext(orgA.organizationId, async (tx) =>
      (await tx.user.create({ data: { organizationId: orgA.organizationId, email: email('a-kolega'), passwordHash: 'unused-in-tests', role: 'EMPLOYEE', status: 'ACTIVE' } })).id,
    );
    await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) =>
      tx.courseAssignment.create({ data: { organizationId: orgA.organizationId, userId: orgA.adminId, courseId } }),
    );
  });

  afterAll(async () => {
    // Najpierw organizacje (kasują przypisania i dni nauki kaskadowo), potem kurs (RESTRICT, B-032).
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await app.close();
  });

  beforeEach(() => {
    const storage = app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> };
    storage.storage?.clear();
  });

  async function newOrg(label: string, activateOrganization = true): Promise<Org> {
    const credentials = { email: email(label), password: DEFAULT_TEST_PASSWORD };
    const { body } = await registerVerified(app, tenantPrisma, credentials, { activateOrganization });
    const admin = await tenantPrisma.runAuthLookup({ email: credentials.email });
    return { organizationId: admin!.organizationId, adminId: admin!.id, adminToken: body.accessToken };
  }

  const day = (key: string) => new Date(`${key}T00:00:00.000Z`);
  const addDays = (org: Org, userId: string, keys: string[]) =>
    tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.userLearningDay.createMany({ data: keys.map((key) => ({ organizationId: org.organizationId, userId, day: day(key) })), skipDuplicates: true }),
    );
  const countDays = (org: Org, userId: string) =>
    tenantPrisma.runInOrgContext(org.organizationId, (tx) => tx.userLearningDay.count({ where: { organizationId: org.organizationId, userId } }));
  const get = (token: string, path = '/gamification/streak') => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);

  it('bez dni nauki: same zera; odpowiedź to wyłącznie trzy pola', async () => {
    const { body } = await get(orgB.adminToken).expect(200);
    expect(body).toEqual({ current: 0, longest: 0, learnedToday: false });
  });

  it('bez sesji - 401; organizacja niezweryfikowana - 403 (guard PENDING)', async () => {
    await request(app.getHttpServer()).get('/gamification/streak').expect(401);
    const response = await get(pending.adminToken);
    expect([response.status, response.body.code]).toEqual([403, 'ORGANIZATION_PENDING_DOMAIN_VERIFICATION']);
  });

  it('zapis postępu bloku zapisuje dzisiejszy dzień nauki raz - kolejne bloki tego samego dnia nic nie dodają', async () => {
    expect(await countDays(orgA, orgA.adminId)).toBe(0);
    await request(app.getHttpServer()).post(`/courses/${courseId}/start`).set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
    // Samo otwarcie modułu to jeszcze nie dzień nauki.
    expect(await countDays(orgA, orgA.adminId)).toBe(0);

    await request(app.getHttpServer()).post(`/courses/${courseId}/progress`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ blockIndex: 0 }).expect(200);
    await request(app.getHttpServer()).post(`/courses/${courseId}/progress`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ blockIndex: 1 }).expect(200);
    expect(await countDays(orgA, orgA.adminId)).toBe(1);

    const { body } = await get(orgA.adminToken).expect(200);
    expect(body).toEqual({ current: 1, longest: 1, learnedToday: true });
    // Kolega z tej samej organizacji i organizacja B niczego nie zyskały.
    expect(await countDays(orgA, colleagueId)).toBe(0);
    expect((await get(orgB.adminToken).expect(200)).body).toEqual({ current: 0, longest: 0, learnedToday: false });
  });

  it('dzień liczony w strefie organizacji (Europe/Warsaw): 23:30 UTC to już następny dzień; równoległe i powtórne zapisy - jeden wiersz', async () => {
    // Zamrożony zegar podany wprost do serwisu: 2026-06-10 23:30 UTC = 2026-06-11 01:30 w Warszawie.
    const lateEvening = new Date('2026-06-10T23:30:00.000Z');
    const before = await countDays(orgB, orgB.adminId);
    await Promise.allSettled(
      Array.from({ length: 5 }, () => tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => gamification.recordLearningDay(tx, orgB.organizationId, orgB.adminId, lateEvening))),
    );
    await tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => gamification.recordLearningDay(tx, orgB.organizationId, orgB.adminId, lateEvening));
    expect(await countDays(orgB, orgB.adminId)).toBe(before + 1);
    const rows = await tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => tx.userLearningDay.findMany({ where: { userId: orgB.adminId }, select: { day: true } }));
    expect(rows.map((row) => row.day.toISOString().slice(0, 10))).toEqual(['2026-06-11']);
  });

  it('seria z zamrożonym zegarem: weekend nie przerywa, dzień roboczy bez nauki przerywa, najdłuższa zostaje; tylko własne dni', async () => {
    // Kolega (A): pon.-pt. 2026-11-02..06 i pon. 09 (seria 6), potem przerwa i wt.-śr. 2026-12-15..16.
    await addDays(orgA, colleagueId, ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-09', '2026-12-15', '2026-12-16']);
    // Środa 2026-12-16 w południe (Warszawa).
    expect(await gamification.getLearningStreak(orgA.organizationId, colleagueId, new Date('2026-12-16T11:00:00.000Z'))).toEqual({ current: 2, longest: 6, learnedToday: true });
    // Czwartek rano, jeszcze bez nauki - seria żyje; piątek (czwartek minął bez nauki) - przerwana.
    expect((await gamification.getLearningStreak(orgA.organizationId, colleagueId, new Date('2026-12-17T07:00:00.000Z'))).current).toBe(2);
    expect(await gamification.getLearningStreak(orgA.organizationId, colleagueId, new Date('2026-12-18T07:00:00.000Z'))).toEqual({ current: 0, longest: 6, learnedToday: false });
    // Granica doby w strefie: 2026-12-16 23:30 UTC to w Warszawie już czwartek 17.12 - „dziś” bez nauki.
    expect((await gamification.getLearningStreak(orgA.organizationId, colleagueId, new Date('2026-12-16T23:30:00.000Z'))).learnedToday).toBe(false);

    // Dni kolegi nie wchodzą do serii administratora A ani nikogo z B.
    expect((await get(orgA.adminToken).expect(200)).body.longest).toBe(1);
    expect(await gamification.getLearningStreak(orgB.organizationId, colleagueId, new Date('2026-12-16T11:00:00.000Z'))).toEqual({ current: 0, longest: 0, learnedToday: false });
  });

  it('obce parametry nie zmieniają odbiorcy: ?userId= kolegi dalej zwraca własny licznik', async () => {
    const own = (await get(orgA.adminToken).expect(200)).body;
    const withParam = (await get(orgA.adminToken, `/gamification/streak?userId=${colleagueId}`).expect(200)).body;
    expect(withParam).toEqual(own);
    expect(withParam.longest).toBe(1);
  });

  it('RLS: organizacja B nie widzi ani nie zapisze dni A; aplikacja nie zmieni ani nie skasuje dnia nauki', async () => {
    const seenByB = await tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => tx.userLearningDay.count({ where: { userId: { in: [orgA.adminId, colleagueId] } } }));
    expect(seenByB).toBe(0);

    // Zapis wiersza organizacji A w kontekście B - odrzucony polityką INSERT (WITH CHECK).
    await expect(
      tenantPrisma.runInOrgContext(orgB.organizationId, (tx) =>
        tx.userLearningDay.create({ data: { organizationId: orgA.organizationId, userId: orgA.adminId, day: day('2026-01-05') } }),
      ),
    ).rejects.toThrow();
    // Użytkownik z A podpięty pod organizację B - odrzucony złożonym kluczem obcym.
    await expect(
      tenantPrisma.runInOrgContext(orgB.organizationId, (tx) =>
        tx.userLearningDay.create({ data: { organizationId: orgB.organizationId, userId: orgA.adminId, day: day('2026-01-05') } }),
      ),
    ).rejects.toThrow();

    // Tylko dopisywanie: rola aplikacji nie ma uprawnień UPDATE/DELETE (ani polityk) - także we własnej organizacji obie operacje są odrzucane.
    const total = await countDays(orgA, colleagueId);
    await expect(
      tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.userLearningDay.updateMany({ where: { userId: colleagueId }, data: { day: day('2020-01-01') } })),
    ).rejects.toThrow();
    await expect(tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.userLearningDay.deleteMany({ where: { userId: colleagueId } }))).rejects.toThrow();
    expect(await countDays(orgA, colleagueId)).toBe(total);
  });

  it('usunięcie konta kasuje jego dni nauki (kaskada)', async () => {
    const tempId = await tenantPrisma.runInOrgContext(orgB.organizationId, async (tx) =>
      (await tx.user.create({ data: { organizationId: orgB.organizationId, email: email('b-temp'), passwordHash: 'unused-in-tests', role: 'EMPLOYEE', status: 'ACTIVE' } })).id,
    );
    await addDays(orgB, tempId, ['2026-12-14', '2026-12-15']);
    expect(await countDays(orgB, tempId)).toBe(2);
    await tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => tx.user.delete({ where: { id: tempId } }));
    expect(await countDays(orgB, tempId)).toBe(0);
  });
});
