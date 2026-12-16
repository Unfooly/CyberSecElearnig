import { randomBytes } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { quarterRange } from '../src/dashboard/dashboard-standing';
import { StandingService } from '../src/dashboard/standing.service';
import { EmailService } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

const DAY = 24 * 3_600_000;

// GET /dashboard/standing (liga działów + zgodność) i GET /dashboard/evidence (pakiet dowodów) - dashboard etap B2, D-240.
// Liga: punkty z kwartału na osobę, działy od 5 AKTYWNYCH osób, z poszanowaniem leaderboardEnabled; zgodność: % osób z ukończonymi
// wymaganymi szkoleniami; pakiet: ukończenia z okresu, agregaty kampanii od 3 dostarczonych (z opóźnieniem widoczności), ścieżki (liczby).
// Role, walidacja okresu, izolacja A/B.
describe('Dashboard B2 /dashboard/standing i /dashboard/evidence (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domainSuffix = 'dashboard-standing-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;
  const courseIds: string[] = [];
  let badgeIds: string[] = [];

  interface Org {
    organizationId: string;
    adminToken: string;
    users: Record<string, string>;
    departments: Record<string, string>;
  }
  let orgA: Org;
  let orgB: Org;
  let employeeToken: string;
  let managerToken: string;
  let superAdminToken: string;

  // Chwila w bieżącym kwartale (strefa domyślna organizacji: Europe/Warsaw) i chwila w poprzednim kwartale.
  const quarter = quarterRange(new Date(), 'Europe/Warsaw');
  const inQuarter = new Date(Math.max(quarter.from.getTime() + 1_000, Date.now() - 60_000));
  const previousQuarter = new Date(quarter.from.getTime() - DAY);

  const signToken = (payload: { sub: string; organizationId: string; role: string; email: string }) =>
    jwtService.signAsync(payload, { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' });

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jwtService = app.get(JwtService);
    configService = app.get(ConfigService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);

    for (const title of ['Wyłudzone hasło', 'Na skróty']) {
      const course = await prisma.course.create({
        data: { title: `${title} ${suffix}`, category: 'EMAIL_SECURITY', durationMinutes: 5, mandatory: true, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
      });
      courseIds.push(course.id);
    }
    // Katalog osiągnięć jest globalny (bez organizationId) - własne wpisy testu, usuwane w afterAll.
    const normal = await prisma.badge.create({ data: { code: `standing-normal-${suffix}`, title: 'Normal', description: 'x', icon: 'x', xpReward: 50 } });
    const secret = await prisma.badge.create({ data: { code: `standing-secret-${suffix}`, title: 'Secret', description: 'x', icon: 'x', xpReward: 0, hidden: true, rank: 'SECRET' } });
    badgeIds = [normal.id, secret.id];
    // Osiągnięcie za wynik 100% (katalog z migracji 20260928200000_achievements) - poza kafelkami ligi; utworzone tylko, gdyby go brakowało.
    let flawless = await prisma.badge.findUnique({ where: { code: 'flawless-case' } });
    if (!flawless) {
      flawless = await prisma.badge.create({ data: { code: 'flawless-case', title: 'Flawless Case', description: 'x', icon: 'x' } });
      badgeIds.push(flawless.id);
    }

    // A: admin (bez działu) + „Duży” 8 osób, „Mały” 5 aktywnych (+1 zaproszona), „Mini” 3 osoby (poza ligą).
    orgA = await newOrg('a', ['Duży', 'Mały', 'Mini']);
    for (let i = 1; i <= 8; i++) await addUser(orgA, `a-big${i}`, 'Duży');
    for (let i = 1; i <= 5; i++) await addUser(orgA, `a-small${i}`, 'Mały', i === 1 ? { firstName: 'Ola', lastName: 'Mała' } : {});
    await addUser(orgA, 'a-invited', 'Mały', { status: 'INVITED' });
    for (let i = 1; i <= 3; i++) await addUser(orgA, `a-mini${i}`, 'Mini');

    // Liga: 100 pkt za każde ukończenie w kwartale (bez premii za wynik). Duży: 7 ukończeń = 700 pkt / 8 osób = 88 (więcej punktów łącznie);
    // Mały: 5 ukończeń = 500 pkt / 5 osób = 100 (wyżej na osobę). big3 ukończył kurs 0 w poprzednim kwartale (poza ligą), a kurs 1 w tym
    // kwartale w przypisaniu zarchiwizowanym po powtórce (liczy się - szkolenie ukończone).
    await assign(orgA, 'a-big1', 0, { completedAt: inQuarter, score: 80 });
    await assign(orgA, 'a-big1', 1, {}); // obowiązkowe nieukończone => big1 bez kompletu szkoleń wymaganych
    await assign(orgA, 'a-big2', 0, { completedAt: inQuarter, score: 80 });
    await assign(orgA, 'a-big3', 0, { completedAt: previousQuarter, score: 100 });
    await assign(orgA, 'a-big3', 1, { completedAt: inQuarter, score: 70, archivedAt: inQuarter });
    await assign(orgA, 'a-big4', 0, {});
    for (const label of ['a-big5', 'a-big6', 'a-big7', 'a-big8']) await assign(orgA, label, 0, { completedAt: inQuarter, score: 60 });
    // Mały: wyniki 100 nie dają premii; dwa ukończenia dobrowolne.
    for (const label of ['a-small1', 'a-small2', 'a-small3']) await assign(orgA, label, 0, { completedAt: inQuarter, score: 100 });
    for (const label of ['a-small4', 'a-small5']) await assign(orgA, label, 1, { completedAt: inQuarter, score: 50, mandatory: false });
    await unlock(orgA, 'a-small1', normal.id, inQuarter);
    await unlock(orgA, 'a-small4', secret.id, inQuarter);
    await unlock(orgA, 'a-small2', flawless.id, inQuarter); // osiągnięcia nie zmieniają ligi (B-228)
    await unlock(orgA, 'a-small5', normal.id, previousQuarter);
    // Mini (3 osoby - poza ligą); mini2 ukończył 200 dni temu (poza okresem 90 dni pakietu).
    await assign(orgA, 'a-mini1', 0, { completedAt: inQuarter, score: 100 });
    await assign(orgA, 'a-mini2', 0, { completedAt: new Date(Date.now() - 200 * DAY), score: 90 });
    // Konto zaproszone (nieaktywne): poza ligą i zakresem zgodności, ale jego ukończenie jest w pakiecie (dowód historyczny).
    await assign(orgA, 'a-invited', 0, { completedAt: inQuarter, score: 100 });

    // Kampanie A: 3 dostarczone (1 kliknięcie świeże, 1 zgłoszenie świeże), 2 dostarczone (poniżej progu), niewysłana (pomijana),
    // stara sprzed 400 dni (poza okresem).
    const three = await createCampaign(orgA, 'Kampania trzy', new Date(Date.now() - 10 * DAY));
    const fresh = new Date(Date.now() - 60_000);
    await addRecipient(orgA, three, 'a-big1', { sentAt: new Date(Date.now() - 120_000), clickedAt: fresh });
    await addRecipient(orgA, three, 'a-big2', { sentAt: new Date(Date.now() - 120_000), reportedAt: fresh });
    await addRecipient(orgA, three, 'a-big3', { sentAt: new Date(Date.now() - 120_000) });
    const two = await createCampaign(orgA, 'Kampania dwie', new Date(Date.now() - 5 * DAY));
    await addRecipient(orgA, two, 'a-small1', { sentAt: new Date(Date.now() - 5 * DAY), clickedAt: new Date(Date.now() - 5 * DAY + 60_000) });
    await addRecipient(orgA, two, 'a-small2', { sentAt: new Date(Date.now() - 5 * DAY) });
    const unsent = await createCampaign(orgA, 'Kampania niewysłana', new Date(Date.now() - DAY));
    await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) =>
      tx.phishingCampaignRecipient.create({ data: { organizationId: orgA.organizationId, campaignId: unsent, userId: orgA.users['a-big4'], scheduledAt: new Date(Date.now() + DAY) } }),
    );
    await createCampaign(orgA, 'Kampania archiwalna', new Date(Date.now() - 400 * DAY));

    // Ścieżka A: 2 zapisy, 1 ważny certyfikat, 1 unieważniony.
    const path = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.learningPath.create({ data: { organizationId: orgA.organizationId, name: 'Start w firmie' } }));
    for (const [label, invalidated] of [['a-small1', false], ['a-small2', true]] as const) {
      await tenantPrisma.runInOrgContext(orgA.organizationId, async (tx) => {
        const enrollment = await tx.learningPathEnrollment.create({
          data: { organizationId: orgA.organizationId, userId: orgA.users[label], pathId: path.id, pathName: path.name, courseIds: [courseIds[0]] },
        });
        await tx.certificate.create({
          data: {
            organizationId: orgA.organizationId,
            userId: orgA.users[label],
            enrollmentId: enrollment.id,
            number: `UNF-2026-${randomBytes(4).toString('hex').toUpperCase()}`,
            verificationCode: randomBytes(16).toString('base64url'),
            holderName: 'X',
            pathName: path.name,
            courses: [{ title: 'X', durationMinutes: 5 }],
            totalDurationMinutes: 5,
            organizationName: 'X',
            completedAt: new Date(),
            timeZone: 'Europe/Warsaw',
            invalidatedAt: invalidated ? new Date() : null,
          },
        });
      });
    }

    // B: ranking wyłączony w ustawieniach; 2 działy po 5 osób, ukończenie w kwartale; operator platformy (poza zakresem).
    orgB = await newOrg('b', ['Finanse', 'Logistyka']);
    for (let i = 1; i <= 5; i++) await addUser(orgB, `b-fin${i}`, 'Finanse', i === 1 ? { firstName: 'Bartek', lastName: 'Bezpieczny' } : {});
    for (let i = 1; i <= 5; i++) await addUser(orgB, `b-log${i}`, 'Logistyka');
    await assign(orgB, 'b-fin1', 0, { completedAt: inQuarter, score: 100 });
    await addUser(orgB, 'b-super', null, { role: 'SUPER_ADMIN' });
    // Ukończenie operatora platformy - nie trafia do pakietu (ani do zakresu zgodności).
    await assign(orgB, 'b-super', 0, { completedAt: inQuarter, score: 100 });
    await prisma.organization.update({ where: { id: orgB.organizationId }, data: { leaderboardEnabled: false } });

    employeeToken = await signToken({ sub: orgA.users['a-big1'], organizationId: orgA.organizationId, role: 'EMPLOYEE', email: email('a-big1') });
    managerToken = await signToken({ sub: orgA.users['a-big1'], organizationId: orgA.organizationId, role: 'DEPARTMENT_MANAGER', email: email('a-big1') });
    superAdminToken = await signToken({ sub: orgB.users['b-super'], organizationId: orgB.organizationId, role: 'SUPER_ADMIN', email: email('b-super') });
  }, 120_000);

  afterAll(async () => {
    // Najpierw organizacje (kasują przypisania, osiągnięcia osób i certyfikaty kaskadowo), potem kursy (RESTRICT, B-032) i katalog.
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
    await prisma.badge.deleteMany({ where: { id: { in: badgeIds } } });
    await app.close();
  });

  beforeEach(() => {
    const storage = app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> };
    storage.storage?.clear();
  });

  async function newOrg(label: string, departmentNames: string[]): Promise<Org> {
    const credentials = { email: email(label), password: DEFAULT_TEST_PASSWORD };
    const { body } = await registerVerified(app, tenantPrisma, credentials);
    const admin = await tenantPrisma.runAuthLookup({ email: credentials.email });
    const organizationId = admin!.organizationId;
    const departments: Record<string, string> = {};
    for (const name of departmentNames) {
      departments[name] = (await tenantPrisma.runInOrgContext(organizationId, (tx) => tx.department.create({ data: { organizationId, name } }))).id;
    }
    return { organizationId, adminToken: body.accessToken, users: {}, departments };
  }

  async function addUser(
    org: Org,
    label: string,
    department: string | null,
    options: { role?: 'EMPLOYEE' | 'SUPER_ADMIN'; status?: 'ACTIVE' | 'INVITED'; firstName?: string; lastName?: string } = {},
  ) {
    const user = await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.user.create({
        data: {
          organizationId: org.organizationId,
          email: email(label),
          passwordHash: 'unused-in-tests',
          role: options.role ?? 'EMPLOYEE',
          status: options.status ?? 'ACTIVE',
          emailVerifiedAt: new Date(Date.now() - 100 * DAY),
          firstName: options.firstName ?? null,
          lastName: options.lastName ?? null,
          departmentId: department ? org.departments[department] : null,
        },
      }),
    );
    org.users[label] = user.id;
  }

  async function assign(org: Org, label: string, course: number, state: { completedAt?: Date; score?: number; mandatory?: boolean; archivedAt?: Date }) {
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.courseAssignment.create({
        data: {
          organizationId: org.organizationId,
          userId: org.users[label],
          courseId: courseIds[course],
          mandatory: state.mandatory ?? true,
          status: state.completedAt ? 'COMPLETED' : 'NOT_STARTED',
          completedAt: state.completedAt ?? null,
          score: state.score ?? null,
          archivedAt: state.archivedAt ?? null,
        },
      }),
    );
  }

  async function unlock(org: Org, label: string, badgeId: string, unlockedAt: Date) {
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.userBadge.create({ data: { organizationId: org.organizationId, userId: org.users[label], badgeId, unlockedAt } }),
    );
  }

  async function createCampaign(org: Org, name: string, windowStart: Date): Promise<string> {
    const campaign = await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaign.create({
        data: {
          organizationId: org.organizationId,
          name,
          status: 'COMPLETED',
          audienceType: 'ALL',
          templateName: 'Kurier',
          subject: `Temat ${name}`,
          bodyHtml: '<p><a href="{{trackingLink}}">x</a></p>',
          lessonHtml: '<p>l</p>',
          senderName: 'Kurier',
          senderLocalPart: 'kurier',
          windowStart,
          windowEnd: new Date(windowStart.getTime() + 2 * DAY),
          createdByEmail: email('a'),
        },
      }),
    );
    return campaign.id;
  }

  async function addRecipient(org: Org, campaignId: string, label: string, state: { sentAt: Date; clickedAt?: Date; reportedAt?: Date }) {
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaignRecipient.create({
        data: {
          organizationId: org.organizationId,
          campaignId,
          userId: org.users[label],
          scheduledAt: state.sentAt,
          claimedAt: state.sentAt,
          tokenHash: `standing-${label}-${campaignId}-${suffix}`,
          sentAt: state.sentAt,
          clickedAt: state.clickedAt ?? null,
          reportedAt: state.reportedAt ?? null,
        },
      }),
    );
  }

  const get = (token: string, path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);

  it('A: liga po punktach na osobę - mniejszy dział z wyższą średnią przed większym; dział poniżej 5 aktywnych osób poza ligą', async () => {
    const { body } = await get(orgA.adminToken, '/dashboard/standing').expect(200);

    expect(body.timezone).toBe('Europe/Warsaw');
    expect(body.league).toMatchObject({
      quarter: { label: quarter.label, year: quarter.year, from: quarter.from.toISOString(), to: quarter.to.toISOString() },
      enabled: true,
      minDepartmentSize: 5,
      minDepartments: 2,
    });
    // 100 pkt za ukończenie, bez premii za wynik: Mały 500 / 5 = 100 przed Dużym 700 / 8 = 88 (więcej łącznie, mniej na osobę).
    expect(body.league.departments).toEqual([
      { departmentId: orgA.departments['Mały'], name: 'Mały', people: 5, pointsPerPerson: 100 },
      { departmentId: orgA.departments['Duży'], name: 'Duży', people: 8, pointsPerPerson: 88 },
    ]);
    // Osiągnięcia (także tajne i za wynik 100%) nie zmieniają ligi i nie ma ich liczników (D-313, B-228).
    expect(body.league).not.toHaveProperty('totals');

    // Zakres zgodności: admin + 16 aktywnych (zaproszona osoba poza zakresem) = 17; komplet obowiązkowych: big2, big3, big5-8, small1-3,
    // mini1, mini2 = 11 => 64% (zaokrąglenie w dół).
    expect(body.compliance).toMatchObject({ scopePeople: 17, covered: 11, rate: 64 });
    // Pasek postępu (D-350), suma = zakres: big1 ma jedno z dwóch ukończone, big4 nic nie zaczęła; reszta bez obowiązkowych.
    expect(body.compliance.progress).toEqual({ completed: 11, inProgress: 1, notStarted: 1, withoutMandatory: 4 });
    expect(body.compliance.norms.map((norm: { code: string; rate: number }) => [norm.code, norm.rate])).toEqual([
      ['NIS2', 64],
      ['RODO', 64],
      ['ISO27001', 64],
      ['DORA', 64],
      ['INTERNAL', 64],
    ]);

    // Bez osób: żadnych e-maili, imion ani identyfikatorów osób.
    const json = JSON.stringify(body);
    expect(json).not.toMatch(/@|Ola|Mała"/);
    for (const userId of Object.values(orgA.users)) expect(json).not.toContain(userId);
  });

  it('no-store na /dashboard/standing', async () => {
    const response = await get(orgA.adminToken, '/dashboard/standing').expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('B: ranking wyłączony w Ustawieniach => bez działów; izolacja - nic z organizacji A', async () => {
    const { body } = await get(orgB.adminToken, '/dashboard/standing').expect(200);
    expect(body.league).toMatchObject({ enabled: false, departments: [] });
    expect(body.league).not.toHaveProperty('totals');
    // Admin + 10 osób (operator platformy poza zakresem); komplet ma tylko fin1 (jedyne obowiązkowe przypisanie, ukończone).
    expect(body.compliance).toMatchObject({ scopePeople: 11, covered: 1, rate: 9 });
    expect(body.compliance.progress).toEqual({ completed: 1, inProgress: 0, notStarted: 0, withoutMandatory: 10 });
    expect(JSON.stringify(body)).not.toMatch(/Mały|Duży|Mini/);
  });

  it('pakiet dowodów A (domyślnie 365 dni): ukończenia z imieniem i nazwiskiem, kampanie od progu, ścieżki; no-store, bez wyników quizów', async () => {
    const response = await get(orgA.adminToken, '/dashboard/evidence').expect(200);
    const { body } = response;

    expect(response.headers['cache-control']).toBe('no-store');
    expect(body).toMatchObject({ periodDays: 365, timezone: 'Europe/Warsaw', visibilityDelayMinutes: 0, coverage: { scopePeople: 17, covered: 11, rate: 64 } });
    expect(body.organizationName).toEqual(expect.any(String));
    // Ukończenia (dowód historyczny): Duży 8 (w tym big3 z poprzedniego kwartału i z przypisania zarchiwizowanego), Mały 5, Mini 2 i konto
    // zaproszone 1 = 16.
    expect(body.completions).toMatchObject({ total: 16, truncated: false, limit: 5000 });
    expect(body.completions.rows).toHaveLength(16);
    expect(body.completions.rows).toContainEqual({ name: 'Ola Mała', departmentName: 'Mały', courseTitle: `Wyłudzone hasło ${suffix}`, completedAt: inQuarter.toISOString() });
    expect(body.completions.rows).toContainEqual(expect.objectContaining({ name: email('a-small4'), departmentName: 'Mały', courseTitle: `Na skróty ${suffix}` }));
    expect(body.completions.rows).toContainEqual(expect.objectContaining({ name: email('a-invited'), departmentName: 'Mały' }));
    expect(body.completions.rows).toContainEqual(expect.objectContaining({ name: email('a-big3'), courseTitle: `Na skróty ${suffix}`, completedAt: inQuarter.toISOString() }));

    // Kampanie z okresu (najnowsze pierwsze): „dwie” - poniżej progu, bez liczb; „trzy” - wskaźniki. Niewysłana pominięta, archiwalna
    // poza okresem.
    expect(body.campaigns.minDelivered).toBe(3);
    expect(body.campaigns.rows.map((row: { name: string }) => row.name)).toEqual(['Kampania dwie', 'Kampania trzy']);
    expect(body.campaigns.rows[0]).toMatchObject({ delivered: null, clickRate: null, submitRate: null, reportRate: null });
    expect(body.campaigns.rows[1]).toMatchObject({ delivered: 3, clickRate: 33.3, submitRate: 0, reportRate: 33.3 });
    expect(body.paths).toEqual([{ pathId: expect.any(String), name: 'Start w firmie', enrolled: 2, certificatesValid: 1 }]);

    expect(JSON.stringify(body)).not.toMatch(/score|"points"|Temat Kampania/);
  });

  it('okres 90 dni pomija starsze ukończenie; nieobsługiwany okres => 400', async () => {
    const { body } = await get(orgA.adminToken, '/dashboard/evidence?days=90').expect(200);
    expect(body.periodDays).toBe(90);
    // mini2 (200 dni temu) poza okresem; big3 (dzień przed początkiem kwartału) - poza okresem tylko pod koniec kwartału.
    const big3Outside = previousQuarter.getTime() < Date.now() - 90 * DAY ? 1 : 0;
    expect(body.completions.total).toBe(15 - big3Outside);
    expect(body.completions.rows.map((row: { name: string }) => row.name)).not.toContain(email('a-mini2'));
    await get(orgA.adminToken, '/dashboard/evidence?days=7').expect(400);
    await get(orgA.adminToken, '/dashboard/evidence?days=abc').expect(400);
  });

  it('opóźnienie widoczności (RESULTS_CACHE_TTL_SECONDS=3600): świeże kliknięcie i zgłoszenie jeszcze się nie liczą', async () => {
    const delayed = new StandingService(tenantPrisma, { get: (key: string) => (key === 'RESULTS_CACHE_TTL_SECONDS' ? '3600' : undefined) } as never);
    const evidence = await delayed.getEvidence(orgA.organizationId, 365);
    expect(evidence.visibilityDelayMinutes).toBe(60);
    expect(evidence.campaigns.rows.find((row) => row.name === 'Kampania trzy')).toMatchObject({ delivered: 3, clickRate: 0, reportRate: 0 });
  });

  it('izolacja A/B pakietu: B widzi tylko swoje ukończenia (bez operatora platformy), bez kampanii i ścieżek A', async () => {
    const { body } = await get(orgB.adminToken, '/dashboard/evidence').expect(200);
    // Ukończenie b-super (SUPER_ADMIN) nie trafia do pakietu.
    expect(JSON.stringify(body)).not.toContain(email('b-super'));
    expect(body.completions.rows).toEqual([{ name: 'Bartek Bezpieczny', departmentName: 'Finanse', courseTitle: `Wyłudzone hasło ${suffix}`, completedAt: inQuarter.toISOString() }]);
    expect(body.campaigns.rows).toEqual([]);
    expect(body.paths).toEqual([]);
    const json = JSON.stringify(body);
    expect(json).not.toMatch(/Ola|Mała|Kampania|Start w firmie/);
    for (const label of Object.keys(orgA.users)) expect(json).not.toContain(email(label));
  });

  it('pracownik, kierownik działu i SUPER_ADMIN => 403 na obu endpointach', async () => {
    for (const token of [employeeToken, managerToken, superAdminToken]) {
      await get(token, '/dashboard/standing').expect(403);
      await get(token, '/dashboard/evidence').expect(403);
    }
  });
});
