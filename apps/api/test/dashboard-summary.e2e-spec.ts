import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

const DAY = 24 * 3_600_000;
const PROMPT = 'Którą wiadomość zgłosisz jako podejrzaną?';

// GET /dashboard/summary (dashboard etap A2): KPI z poprzednim okresem i mini wykresami, moduły, najtrudniejsze pytanie,
// rekomendacje - same agregaty organizacji z JWT; progi prywatności phishingu; walidacja okresu; role; izolacja A/B.
describe('Podsumowanie dashboardu /dashboard/summary (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domainSuffix = 'dashboard-summary-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;

  let courseId: string;
  let versionId: string;

  interface Org {
    organizationId: string;
    adminToken: string;
    users: Record<string, string>;
    departmentId: string;
  }
  let orgA: Org;
  let orgB: Org;
  let employeeToken: string;
  let superAdminToken: string;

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

    // Katalog kursów jest globalny. Wersja z pytaniem QUIZ - jej `prompt` to jedyna treść, która może wyjść w podsumowaniu.
    courseId = (
      await prisma.course.create({
        data: {
          title: `Podsumowanie kurs ${suffix}`,
          category: 'EMAIL_SECURITY',
          durationMinutes: 5,
          mandatory: true,
          contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }],
        },
      })
    ).id;
    versionId = (
      await prisma.courseVersion.create({
        data: {
          courseId,
          version: 1,
          schemaVersion: 6,
          contentHash: `summary-${suffix}`,
          blockCount: 1,
          contentBlocks: [
            {
              id: 'q1',
              type: 'QUIZ',
              prompt: { pl: PROMPT, en: 'Which message do you report?' },
              options: [
                { text: { pl: 'Fakturę' }, correct: true, feedback: { pl: 'SEKRET-DOBRZE' } },
                { text: { pl: 'Newsletter' }, correct: false, feedback: { pl: 'SEKRET-ZLE' } },
              ],
            },
          ],
        },
      })
    ).id;

    // A: 5 pracowników z obowiązkowym kursem - 3 ukończone (wyniki 80/90/100 - nie wychodzą w odpowiedzi; 10/20/30 min), 1 w toku,
    // 1 po terminie (3 dni). Odpowiedzi na q1: 5, z czego 1 poprawna => 20% (zaokrąglone do 10). Kampania: 4 dostarczone, 1 kliknięcie, 3 zgłoszenia (5/7/60 min).
    orgA = await newOrg('a');
    for (const label of ['a-e1', 'a-e2', 'a-e3', 'a-e4', 'a-e5']) await addUser(orgA, label);
    const started = new Date(Date.now() - 2 * DAY);
    // 30 min to dokładnie limit przerwy (ACTIVE_GAP_LIMIT_MINUTES, odstęp ≤ limit liczy się) - mediana 20 zależy od tej granicy.
    const minutesAfterStart = (minutes: number) => new Date(started.getTime() + minutes * 60_000);
    await assign(orgA, 'a-e1', { status: 'COMPLETED', startedAt: started, completedAt: minutesAfterStart(10), score: 80, correct: true });
    await assign(orgA, 'a-e2', { status: 'COMPLETED', startedAt: started, completedAt: minutesAfterStart(20), score: 90, correct: false });
    await assign(orgA, 'a-e3', { status: 'COMPLETED', startedAt: started, completedAt: minutesAfterStart(30), score: 100, correct: false });
    await assign(orgA, 'a-e4', { status: 'IN_PROGRESS', startedAt: started, correct: false });
    await assign(orgA, 'a-e5', { status: 'NOT_STARTED', dueDate: new Date(Date.now() - 3 * DAY - 3_600_000), correct: false });
    const campaignA = await createCampaign(orgA);
    const sentA = new Date(Date.now() - 2 * DAY);
    await addRecipient(orgA, campaignA, 'a-e1', sentA, { clicked: true });
    await addRecipient(orgA, campaignA, 'a-e2', sentA, { reportedAfterMinutes: 5 });
    await addRecipient(orgA, campaignA, 'a-e3', sentA, { reportedAfterMinutes: 7 });
    await addRecipient(orgA, campaignA, 'a-e4', sentA, { reportedAfterMinutes: 60 });

    // B: 2 pracowników, bez przypisań; kampania z 2 dostarczonymi (poniżej progu 3 => procenty null). SUPER_ADMIN w B nie jest
    // liczony do osób organizacji.
    orgB = await newOrg('b');
    await addUser(orgB, 'b-e1');
    await addUser(orgB, 'b-e2');
    const campaignB = await createCampaign(orgB);
    const sentB = new Date(Date.now() - DAY);
    await addRecipient(orgB, campaignB, 'b-e1', sentB, { clicked: true });
    await addRecipient(orgB, campaignB, 'b-e2', sentB, { clicked: true });
    await addUser(orgB, 'b-super', 'SUPER_ADMIN');

    employeeToken = await signToken({ sub: orgA.users['a-e1'], organizationId: orgA.organizationId, role: 'EMPLOYEE', email: email('a-e1') });
    superAdminToken = await signToken({ sub: orgB.users['b-super'], organizationId: orgB.organizationId, role: 'SUPER_ADMIN', email: email('b-super') });
  }, 90_000);

  afterAll(async () => {
    // Najpierw organizacje (kasują przypisania kaskadowo), potem kurs: kurs i wersja z przypisaniami są chronione (RESTRICT, B-032).
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await app.close();
  });

  beforeEach(() => {
    const storage = app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> };
    storage.storage?.clear();
  });

  async function newOrg(label: string): Promise<Org> {
    const credentials = { email: email(label), password: DEFAULT_TEST_PASSWORD };
    const { body } = await registerVerified(app, tenantPrisma, credentials);
    const admin = await tenantPrisma.runAuthLookup({ email: credentials.email });
    const organizationId = admin!.organizationId;
    const department = await tenantPrisma.runInOrgContext(organizationId, (tx) => tx.department.create({ data: { organizationId, name: `Dział ${label}` } }));
    return { organizationId, adminToken: body.accessToken, users: {}, departmentId: department.id };
  }

  async function addUser(org: Org, label: string, role: 'EMPLOYEE' | 'SUPER_ADMIN' = 'EMPLOYEE') {
    const user = await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.user.create({
        data: {
          organizationId: org.organizationId,
          email: email(label),
          passwordHash: 'unused-in-tests',
          role,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
          departmentId: role === 'EMPLOYEE' ? org.departmentId : null,
        },
      }),
    );
    org.users[label] = user.id;
  }

  async function assign(
    org: Org,
    label: string,
    state: { status: 'COMPLETED' | 'IN_PROGRESS' | 'NOT_STARTED'; startedAt?: Date; completedAt?: Date; score?: number; dueDate?: Date; correct: boolean },
  ) {
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.courseAssignment.create({
        data: {
          organizationId: org.organizationId,
          userId: org.users[label],
          courseId,
          courseVersionId: versionId,
          mandatory: true,
          status: state.status,
          startedAt: state.startedAt ?? null,
          completedAt: state.completedAt ?? null,
          score: state.score ?? null,
          dueDate: state.dueDate ?? null,
          progress: {
            v: 2,
            // Blok ukończony w chwili ukończenia modułu - typowy czas = aktywny czas od startu (poprawka „1440 min”).
            blocks: { q1: { type: 'QUIZ', done: true, answeredAt: (state.completedAt ?? new Date()).toISOString(), weight: 1, points: state.correct ? 1 : 0, correct: state.correct, answer: state.correct ? 0 : 1 } },
            notes: [],
          },
        },
      }),
    );
  }

  async function createCampaign(org: Org): Promise<string> {
    const now = Date.now();
    const campaign = await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaign.create({
        data: {
          organizationId: org.organizationId,
          name: 'Kampania podsumowania',
          status: 'COMPLETED',
          audienceType: 'ALL',
          templateName: 'Kurier',
          subject: 'Paczka',
          bodyHtml: '<p><a href="{{trackingLink}}">x</a></p>',
          lessonHtml: '<p>l</p>',
          senderName: 'Kurier',
          senderLocalPart: 'kurier',
          windowStart: new Date(now - 3 * DAY),
          windowEnd: new Date(now - DAY / 2),
          createdByEmail: email('a'),
        },
      }),
    );
    return campaign.id;
  }

  async function addRecipient(org: Org, campaignId: string, label: string, sentAt: Date, state: { clicked?: boolean; reportedAfterMinutes?: number }) {
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaignRecipient.create({
        data: {
          organizationId: org.organizationId,
          campaignId,
          userId: org.users[label],
          departmentId: org.departmentId,
          departmentName: 'Dział',
          scheduledAt: sentAt,
          claimedAt: sentAt,
          tokenHash: `summary-${label}-${suffix}`,
          sentAt,
          clickedAt: state.clicked ? new Date(sentAt.getTime() + 60_000) : null,
          reportedAt: state.reportedAfterMinutes === undefined ? null : new Date(sentAt.getTime() + state.reportedAfterMinutes * 60_000),
        },
      }),
    );
  }

  const get = (token: string, path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);

  it('organizacja A (30 dni): KPI, moduły, najtrudniejsze pytanie bez klucza odpowiedzi i rekomendacje', async () => {
    const { body } = await get(orgA.adminToken, '/dashboard/summary?days=30').expect(200);

    expect(body).toMatchObject({ periodDays: 30, people: 6, departmentsCount: 1 });
    const { kpis } = body;
    // 3 z 5 obowiązkowych ukończone; na początku okresu przypisań jeszcze nie było.
    expect(kpis.mandatoryCompletion).toMatchObject({ value: 60, previous: null });
    expect(kpis.mandatoryCompletion.series).toHaveLength(6);
    expect(kpis.mandatoryCompletion.series[5]).toBe(60);
    // Bez przypisań na początek okresu - brak porównania, nie 0 (D-305); to samo dla zaległych.
    expect(kpis.activeUsers).toMatchObject({ value: 4, previous: null, total: 6 });
    expect(kpis.overdue.previous).toBeNull();
    expect(kpis.overdue).toMatchObject({ value: 1, oldestDays: 3, mandatory: { count: 1, people: 1, oldestDays: 3 } });
    expect(kpis.clickRate).toMatchObject({ value: 25, previous: null, submitRate: 0 });
    expect(kpis.reportRate).toMatchObject({ value: 75, previous: null, target: 50 });
    expect(kpis.medianReportMinutes).toMatchObject({ value: 7, previous: null });
    expect(kpis.clickRate.series).toHaveLength(6);
    expect(body.trainingTrend).toHaveLength(12);
    expect(body.phishingTrend).toHaveLength(12);
    // Miesiąc wysyłki (2 dni temu - na początku miesiąca to jeszcze poprzedni miesiąc).
    const sentMonth = new Date(Date.now() - 2 * DAY).toISOString().slice(0, 7);
    expect(body.phishingTrend.find((point: { month: string }) => point.month === sentMonth)).toEqual({ month: sentMonth, clickRate: 25, reportRate: 75 });

    expect(body.modules).toEqual([
      {
        courseId,
        title: `Podsumowanie kurs ${suffix}`,
        category: 'EMAIL_SECURITY',
        assigned: 5,
        completed: 3,
        completionRate: 60,
        medianMinutes: 20,
      },
    ]);
    // Bez wyników quizów (averageScore) i bez liczby odpowiedzi - ryzyko różnicowe (decyzja właściciela „Bez wyników w modułach”).
    expect(body.modules[0]).not.toHaveProperty('averageScore');
    expect(body.hardestQuestion).toEqual({ courseTitle: `Podsumowanie kurs ${suffix}`, prompt: PROMPT, correctRate: 20 });

    // 1 osoba po terminie od 3 dni (priorytet 2) i ukończenie 60% (< 70).
    expect(body.recommendations).toEqual([
      { kind: 'OVERDUE', priority: 2, value: 1, detailValue: 3 },
      { kind: 'LOW_COMPLETION', priority: 3, value: 60, detailValue: null },
    ]);

    // Same agregaty: żadnych e-maili, identyfikatorów osób ani pól sekretnych treści.
    const json = JSON.stringify(body);
    expect(json).not.toMatch(/@|SEKRET|"correct"|feedback|Which message/);
    for (const userId of Object.values(orgA.users)) expect(json).not.toContain(userId);
  });

  it('domyślny okres to 90 dni (13 punktów), 365 dni => 12 punktów', async () => {
    const ninety = await get(orgA.adminToken, '/dashboard/summary').expect(200);
    expect(ninety.body.periodDays).toBe(90);
    expect(ninety.body.kpis.reportRate.series).toHaveLength(13);

    const year = await get(orgA.adminToken, '/dashboard/summary?days=365').expect(200);
    expect(year.body.periodDays).toBe(365);
    expect(year.body.kpis.overdue.series).toHaveLength(12);
  });

  it('izolacja A/B i próg prywatności: B widzi tylko swoje dane; 2 dostarczone symulacje => procenty null; SUPER_ADMIN nie jest liczony', async () => {
    const { body } = await get(orgB.adminToken, '/dashboard/summary?days=30').expect(200);

    expect(body).toMatchObject({ people: 3, departmentsCount: 1 });
    expect(body.kpis.mandatoryCompletion).toMatchObject({ value: null, previous: null });
    expect(body.kpis.activeUsers).toMatchObject({ value: 0, total: 3 });
    expect(body.kpis.overdue).toMatchObject({ value: 0, oldestDays: null, mandatory: { count: 0, people: 0, oldestDays: null } });
    expect(body.kpis.clickRate).toMatchObject({ value: null, submitRate: null });
    expect(body.kpis.clickRate.series.every((point: number | null) => point === null)).toBe(true);
    expect(body.kpis.reportRate.value).toBeNull();
    expect(body.kpis.medianReportMinutes.value).toBeNull();
    expect(body.phishingTrend.every((point: { clickRate: number | null }) => point.clickRate === null)).toBe(true);
    expect(body.modules).toEqual([]);
    expect(body.hardestQuestion).toBeNull();
    // 3 osoby (admin + 2 pracowników), żadnych obowiązkowych przypisań => nie ALL_GOOD, tylko zachęta do przypisania szkoleń.
    expect(body.recommendations).toEqual([{ kind: 'NO_MANDATORY_TRAINING', priority: 2, value: null, detailValue: null }]);
    expect(JSON.stringify(body)).not.toContain(courseId);
  });

  it('nieobsługiwany okres => 400', async () => {
    await get(orgA.adminToken, '/dashboard/summary?days=7').expect(400);
    await get(orgA.adminToken, '/dashboard/summary?days=abc').expect(400);
  });

  it('pracownik i kierownik działu => 403', async () => {
    await get(employeeToken, '/dashboard/summary').expect(403);
    // Kierownik działu nie widzi podsumowania organizacji (RolesGuard czyta rolę z tokenu).
    const managerToken = await signToken({ sub: orgA.users['a-e1'], organizationId: orgA.organizationId, role: 'DEPARTMENT_MANAGER', email: email('a-e1') });
    await get(managerToken, '/dashboard/summary').expect(403);
  });

  it('SUPER_ADMIN => 403 (endpoint tylko dla ORG_ADMIN)', async () => {
    await get(superAdminToken, '/dashboard/summary').expect(403);
  });
});
