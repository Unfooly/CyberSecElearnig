import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { zonedDateKey } from '../src/common/zoned-day';
import { InsightsService } from '../src/dashboard/insights.service';
import { PhishingResultsService } from '../src/phishing/results/phishing-results.service';
import { EmailService } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

const DAY = 24 * 3_600_000;
const JUSTIFICATION = 'Wskazanie osób do dodatkowego szkolenia po wynikach symulacji.';

// GET /dashboard/insights (dashboard etap B1, D-239): grupy ryzyka (liczby od progu 3), kalendarz symulacji bieżącego miesiąca w strefie
// organizacji, zgłoszenia od zespołu bez danych osobowych; GET /dashboard/risk-groups/people - tylko przy włączonych wynikach osobowych,
// każdy odczyt w dzienniku (zakres RISK_GROUPS). Walidacja okresu, role, izolacja A/B.
describe('Karty dashboardu B1 /dashboard/insights (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domainSuffix = 'dashboard-insights-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;
  let courseId: string;

  interface Org {
    organizationId: string;
    adminToken: string;
    users: Record<string, string>;
    departmentId: string;
  }
  let orgA: Org;
  let orgB: Org;
  let employeeToken: string;
  let managerToken: string;
  let superAdminToken: string;
  // Wysyłka „przed chwilą” - dzień kalendarza w strefie organizacji (domyślnie Europe/Warsaw).
  const sentNow = new Date(Date.now() - 60_000);
  const scheduledSoon = new Date(Date.now() + 3_600_000);
  let simulationRecipientA: string;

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

    courseId = (
      await prisma.course.create({
        data: { title: `Grupy ryzyka ${suffix}`, category: 'EMAIL_SECURITY', durationMinutes: 5, mandatory: true, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
      })
    ).id;

    // A: admin (bez działu, aktywowany teraz) + 5 pracowników w jednym dziale. e1-e3 aktywowani dawno, e4-e5 niedawno.
    //  - kampania „teraz”: e1-e4 kliknęli (4 dostarczone => dzień z kliknięciami), kampania sprzed 40 dni: e1-e3 kliknęli
    //    => powtórne kliknięcie: 3 osoby; pierwsze kliknięcie: tylko e4 (1 => poniżej progu, null);
    //  - zaległe szkolenia: e1, e2, e3, e5 (4); e4 - termin w przyszłości;
    //  - nowi pracownicy: admin, e4, e5 (3);
    //  - kampania zaplanowana za godzinę do e1 i e5 (najbliższa kampania);
    //  - zgłoszenia: prawdziwe NEW (e1), prawdziwe THREAT (e2, temat po retencji), symulacja (e3), stare prawdziwe sprzed 60 dni.
    orgA = await newOrg('a');
    for (const label of ['a-e1', 'a-e2', 'a-e3']) await addUser(orgA, label, { verifiedAt: new Date(Date.now() - 100 * DAY), firstName: `Jan${label.slice(-1)}`, lastName: 'Kowalski' });
    for (const label of ['a-e4', 'a-e5']) await addUser(orgA, label, { verifiedAt: new Date(Date.now() - 2 * DAY) });
    const now = await createCampaign(orgA, 'Kampania teraz', 'COMPLETED');
    const old = await createCampaign(orgA, 'Kampania stara', 'COMPLETED');
    for (const label of ['a-e1', 'a-e2', 'a-e3', 'a-e4']) {
      const id = await addRecipient(orgA, now, label, { sentAt: sentNow, clicked: true });
      if (label === 'a-e3') simulationRecipientA = id;
    }
    for (const label of ['a-e1', 'a-e2', 'a-e3']) await addRecipient(orgA, old, label, { sentAt: new Date(Date.now() - 40 * DAY), clicked: true });
    const planned = await createCampaign(orgA, 'Kampania grudniowa', 'SCHEDULED');
    await addRecipient(orgA, planned, 'a-e1', { scheduledAt: scheduledSoon });
    await addRecipient(orgA, planned, 'a-e5', { scheduledAt: scheduledSoon });
    for (const label of ['a-e1', 'a-e2', 'a-e3', 'a-e5']) await assign(orgA, label, new Date(Date.now() - 3 * DAY));
    await assign(orgA, 'a-e4', new Date(Date.now() + 10 * DAY));
    await report(orgA, 'a-e1', { kind: 'REAL', status: 'NEW', subject: 'Faktura do zapłaty', createdAt: new Date(Date.now() - 3 * 3_600_000) });
    await report(orgA, 'a-e2', { kind: 'REAL', status: 'THREAT', subject: null, purged: true, createdAt: new Date(Date.now() - 2 * 3_600_000) });
    await report(orgA, 'a-e3', { kind: 'SIMULATION', status: 'NEW', subject: 'Wpisany temat', recipientId: simulationRecipientA, createdAt: new Date(Date.now() - 90 * 60_000) });
    await report(orgA, 'a-e1', { kind: 'REAL', status: 'NEW', subject: 'Stare zgłoszenie', createdAt: new Date(Date.now() - 60 * DAY) });

    // B: admin + 2 pracowników w małym dziale; kampania „teraz” do 2 osób (1 kliknięcie) => dzień neutralny; jedno zgłoszenie.
    orgB = await newOrg('b');
    await addUser(orgB, 'b-e1', { verifiedAt: new Date(Date.now() - 100 * DAY), firstName: 'Bartek', lastName: 'Bezpieczny' });
    await addUser(orgB, 'b-e2', { verifiedAt: new Date(Date.now() - 100 * DAY) });
    const campaignB = await createCampaign(orgB, 'Kampania B', 'COMPLETED');
    await addRecipient(orgB, campaignB, 'b-e1', { sentAt: sentNow, clicked: true });
    await addRecipient(orgB, campaignB, 'b-e2', { sentAt: sentNow });
    await report(orgB, 'b-e1', { kind: 'REAL', status: 'IN_REVIEW', subject: 'Temat B', createdAt: new Date(Date.now() - 2 * 3_600_000) });
    // Kampania do JEDNEJ osoby i jej zgłoszenie (symulacja): tylko w liczbie wszystkich - temat i czas wskazałyby tę osobę.
    const single = await createCampaign(orgB, 'Kampania jednoosobowa', 'COMPLETED');
    const singleRecipient = await addRecipient(orgB, single, 'b-e2', { sentAt: new Date(Date.now() - 2 * DAY) });
    await report(orgB, 'b-e2', { kind: 'SIMULATION', status: 'NEW', subject: 'Zgłoszona symulacja', recipientId: singleRecipient, createdAt: new Date(Date.now() - 2 * 3_600_000) });
    await addUser(orgB, 'b-super', { role: 'SUPER_ADMIN' });

    employeeToken = await signToken({ sub: orgA.users['a-e1'], organizationId: orgA.organizationId, role: 'EMPLOYEE', email: email('a-e1') });
    managerToken = await signToken({ sub: orgA.users['a-e1'], organizationId: orgA.organizationId, role: 'DEPARTMENT_MANAGER', email: email('a-e1') });
    superAdminToken = await signToken({ sub: orgB.users['b-super'], organizationId: orgB.organizationId, role: 'SUPER_ADMIN', email: email('b-super') });
  }, 90_000);

  afterAll(async () => {
    // Najpierw organizacje (kasują przypisania kaskadowo), potem kurs (RESTRICT, B-032).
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

  async function addUser(org: Org, label: string, options: { role?: 'EMPLOYEE' | 'SUPER_ADMIN'; verifiedAt?: Date; firstName?: string; lastName?: string } = {}) {
    const role = options.role ?? 'EMPLOYEE';
    const user = await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.user.create({
        data: {
          organizationId: org.organizationId,
          email: email(label),
          passwordHash: 'unused-in-tests',
          role,
          status: 'ACTIVE',
          emailVerifiedAt: options.verifiedAt ?? new Date(Date.now() - 100 * DAY),
          createdAt: new Date(Date.now() - 200 * DAY),
          firstName: options.firstName ?? null,
          lastName: options.lastName ?? null,
          departmentId: role === 'EMPLOYEE' ? org.departmentId : null,
        },
      }),
    );
    org.users[label] = user.id;
  }

  async function createCampaign(org: Org, name: string, status: 'COMPLETED' | 'SCHEDULED'): Promise<string> {
    const campaign = await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaign.create({
        data: {
          organizationId: org.organizationId,
          name,
          status,
          audienceType: 'ALL',
          templateName: 'Kurier',
          subject: `Temat ${name}`,
          bodyHtml: '<p><a href="{{trackingLink}}">x</a></p>',
          lessonHtml: '<p>l</p>',
          senderName: 'Kurier',
          senderLocalPart: 'kurier',
          windowStart: status === 'SCHEDULED' ? scheduledSoon : new Date(Date.now() - 50 * DAY),
          windowEnd: status === 'SCHEDULED' ? new Date(scheduledSoon.getTime() + DAY) : new Date(Date.now() + DAY),
          createdByEmail: email('a'),
        },
      }),
    );
    return campaign.id;
  }

  async function addRecipient(org: Org, campaignId: string, label: string, state: { sentAt?: Date; clicked?: boolean; scheduledAt?: Date }): Promise<string> {
    const recipient = await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaignRecipient.create({
        data: {
          organizationId: org.organizationId,
          campaignId,
          userId: org.users[label],
          departmentId: org.departmentId,
          departmentName: `Dział ${label.split('-')[0]}`,
          scheduledAt: state.scheduledAt ?? state.sentAt ?? new Date(),
          claimedAt: state.sentAt ?? null,
          tokenHash: state.sentAt ? `insights-${label}-${campaignId}-${suffix}` : null,
          sentAt: state.sentAt ?? null,
          clickedAt: state.clicked && state.sentAt ? new Date(state.sentAt.getTime() + 30_000) : null,
        },
      }),
    );
    return recipient.id;
  }

  async function assign(org: Org, label: string, dueDate: Date) {
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.courseAssignment.create({ data: { organizationId: org.organizationId, userId: org.users[label], courseId, mandatory: true, status: 'NOT_STARTED', dueDate } }),
    );
  }

  async function report(
    org: Org,
    label: string,
    state: { kind: 'REAL' | 'SIMULATION'; status: 'NEW' | 'IN_REVIEW' | 'THREAT' | 'SAFE'; subject: string | null; createdAt: Date; purged?: boolean; recipientId?: string },
  ) {
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.threatReport.create({
        data: {
          organizationId: org.organizationId,
          reporterUserId: org.users[label],
          reporterDepartmentId: org.departmentId,
          kind: state.kind,
          status: state.status,
          subject: state.subject,
          senderText: state.kind === 'REAL' && !state.purged ? `nadawca-${suffix}@zly.test` : null,
          body: state.kind === 'REAL' && !state.purged ? 'Treść maila z danymi' : null,
          matchedRecipientId: state.recipientId ?? null,
          matchMethod: state.kind === 'SIMULATION' ? 'TOKEN' : null,
          contentPurgedAt: state.purged ? new Date() : null,
          createdAt: state.createdAt,
        },
      }),
    );
  }

  const get = (token: string, path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);
  const enable = (org: Org, enabled = true) =>
    request(app.getHttpServer())
      .post('/phishing/results/settings/personal-results')
      .set('Authorization', `Bearer ${org.adminToken}`)
      .send(enabled ? { enabled: true, justification: JUSTIFICATION } : { enabled: false });
  const auditRows = (org: Org) =>
    tenantPrisma.runInOrgContext(org.organizationId, (tx) => tx.phishingResultVisibilityAudit.findMany({ where: { organizationId: org.organizationId, filter: 'RISK_GROUPS' } }));

  it('organizacja A (30 dni): grupy ryzyka po progu, kalendarz z kliknięciami i zaplanowaną kampanią, zgłoszenia bez danych osobowych', async () => {
    const { body } = await get(orgA.adminToken, '/dashboard/insights?days=30').expect(200);

    expect(body).toMatchObject({ periodDays: 30, timezone: 'Europe/Warsaw' });
    expect(body.riskGroups).toEqual({
      people: 6,
      minCount: 3,
      groups: [
        { kind: 'FIRST_CLICK', available: true, unavailableReason: null, count: null },
        { kind: 'REPEAT_CLICK', available: true, unavailableReason: null, count: 3 },
        { kind: 'OVERDUE_TRAINING', available: true, unavailableReason: null, count: 4 },
        { kind: 'NEW_EMPLOYEES', available: true, unavailableReason: null, count: 3 },
        // Bez wskazanej ścieżki NIS2 dla zarządu (D-241) - wskazówka zamiast liczby.
        { kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_BOARD_PATH', count: null },
      ],
    });

    const { calendar } = body;
    expect(calendar.month).toBe(zonedDateKey(new Date(), 'Europe/Warsaw').slice(0, 7));
    expect(calendar.today).toBe(zonedDateKey(new Date(), 'Europe/Warsaw'));
    const sentKey = zonedDateKey(sentNow, 'Europe/Warsaw');
    if (sentKey.startsWith(calendar.month)) {
      expect(calendar.days.find((day: { date: string }) => day.date === sentKey).sent).toBe('CLICKS');
    }
    const plannedKey = zonedDateKey(scheduledSoon, 'Europe/Warsaw');
    if (plannedKey.startsWith(calendar.month)) {
      expect(calendar.days.find((day: { date: string }) => day.date === plannedKey).scheduled).toBe(true);
    }
    expect(calendar.nextCampaign).toEqual({
      campaignId: expect.any(String),
      name: 'Kampania grudniowa',
      sendAt: scheduledSoon.toISOString(),
      departments: ['Dział a'],
      moreDepartments: 0,
      withoutDepartment: false,
      people: 2,
    });

    expect(calendar.minCount).toBe(3);
    expect(body.visibilityDelayMinutes).toBe(0); // NODE_ENV=test - opóźnienie wyłączone (test opóźnienia niżej)

    // Okres 30 dni: 3 zgłoszenia (stare sprzed 60 dni poza okresem); na liście tylko 2 PRAWDZIWE - symulacja tylko w liczbie wszystkich.
    expect(body.reports).toMatchObject({ total: 3, realThreats: 1, awaitingReview: 1 });
    expect(body.reports.recent).toEqual([
      { id: expect.any(String), status: 'THREAT', subject: null, contentPurged: true, createdAt: expect.any(String) },
      { id: expect.any(String), status: 'TO_REVIEW', subject: 'Faktura do zapłaty', contentPurged: false, createdAt: expect.any(String) },
    ]);
    // Filtry listy (D-350): osobno nieocenione i zagrożenia z tego samego okresu.
    expect(body.reports.recentToReview.map((report: { subject: string | null }) => report.subject)).toEqual(['Faktura do zapłaty']);
    expect(body.reports.recentThreats.map((report: { status: string }) => report.status)).toEqual(['THREAT']);
    // „Czeka teraz” (D-280) niezależnie od okresu: zgłoszenie sprzed 60 dni, nadal nieocenione, liczy się przy okresie 30 dni - najstarsze
    // pierwsze; symulacja i ocenione poza.
    expect(body.reports.toReviewNow.count).toBe(2);
    expect(body.reports.toReviewNow.oldest.map((report: { subject: string | null }) => report.subject)).toEqual(['Stare zgłoszenie', 'Faktura do zapłaty']);

    // Bez danych osobowych: żadnych e-maili, imion, identyfikatorów osób, nadawców, treści zgłoszeń, działu zgłaszającego ani tematów symulacji.
    const json = JSON.stringify(body);
    expect(json).not.toMatch(/@|Kowalski|Treść maila|Wpisany temat|Temat Kampania|departmentKind/);
    for (const userId of Object.values(orgA.users)) expect(json).not.toContain(userId);
  });

  it('okres 365 dni obejmuje starsze zgłoszenie; domyślnie 90 dni', async () => {
    const year = await get(orgA.adminToken, '/dashboard/insights?days=365').expect(200);
    expect(year.body.reports.total).toBe(4);
    expect(year.body.reports.recent.map((report: { subject: string | null }) => report.subject)).toEqual([null, 'Faktura do zapłaty', 'Stare zgłoszenie']);
    const fallback = await get(orgA.adminToken, '/dashboard/insights').expect(200);
    expect(fallback.body.periodDays).toBe(90);
    expect(fallback.body.reports.total).toBe(4);
  });

  it('izolacja A/B i progi: B widzi tylko swoje; 2 wysłane => dzień neutralny; zgłoszenie symulacji z kampanii do 1 osoby tylko w liczbie', async () => {
    const { body } = await get(orgB.adminToken, '/dashboard/insights?days=30').expect(200);

    // Admin + 2 pracowników (SUPER_ADMIN nie jest liczony); kliknięcie 1 osoby => poniżej progu.
    expect(body.riskGroups.people).toBe(3);
    expect(body.riskGroups.groups.map((group: { count: number | null }) => group.count)).toEqual([null, 0, 0, null, null]);
    const sentKey = zonedDateKey(sentNow, 'Europe/Warsaw');
    if (sentKey.startsWith(body.calendar.month)) {
      expect(body.calendar.days.find((day: { date: string }) => day.date === sentKey).sent).toBe('NEUTRAL');
    }
    expect(body.calendar.days.some((day: { scheduled: boolean }) => day.scheduled)).toBe(false);
    expect(body.calendar.nextCampaign).toBeNull();
    // Zgłoszenie symulacji (kampania do jednej osoby) podnosi `total`, ale nie trafia na listę - ani temat, ani czas.
    expect(body.reports).toMatchObject({ total: 2, realThreats: 0, awaitingReview: 1 });
    expect(body.reports.recent).toEqual([{ id: expect.any(String), subject: 'Temat B', contentPurged: false, createdAt: expect.any(String), status: 'TO_REVIEW' }]);
    expect(body.reports.recentToReview).toEqual(body.reports.recent);
    expect(body.reports.recentThreats).toEqual([]);
    // „Czeka teraz” też tylko z B (zgłoszenia A sprzed 60 dni i z okresu nie przeciekają).
    expect(body.reports.toReviewNow).toEqual({
      count: 1,
      oldest: [{ id: expect.any(String), subject: 'Temat B', contentPurged: false, createdAt: expect.any(String), status: 'TO_REVIEW' }],
    });

    const json = JSON.stringify(body);
    expect(json).not.toMatch(/Kampania grudniowa|Faktura|Dział a|Dział b|Kampania teraz|Zgłoszona symulacja|jednoosobowa/);
  });

  it('opóźnienie widoczności (RESULTS_CACHE_TTL_SECONDS=3600): kliknięcia i zgłoszenia z ostatniej godziny jeszcze się nie liczą', async () => {
    // Jak w threat-report-inbox.e2e: serwis z konfiguracją z opóźnieniem (w NODE_ENV=test domyślnie wyłączone).
    const delayed = new InsightsService(tenantPrisma, app.get(PhishingResultsService), {
      get: (key: string) => (key === 'RESULTS_CACHE_TTL_SECONDS' ? '3600' : undefined),
    } as never);
    // Świeże prawdziwe zgłoszenie w B (5 minut temu).
    await report(orgB, 'b-e1', { kind: 'REAL', status: 'NEW', subject: 'Świeże zgłoszenie', createdAt: new Date(Date.now() - 5 * 60_000) });

    const a = await delayed.getInsights(orgA.organizationId, 30);
    expect(a.visibilityDelayMinutes).toBe(60);
    // Kliknięcia sprzed minuty (kampania „teraz”) niewidoczne: e1-e3 mają tylko kampanię sprzed 40 dni => pierwsze kliknięcie, nie powtórne.
    expect(a.riskGroups.groups.slice(0, 2)).toEqual([
      { kind: 'FIRST_CLICK', available: true, unavailableReason: null, count: 3 },
      { kind: 'REPEAT_CLICK', available: true, unavailableReason: null, count: 0 },
    ]);
    const sentKey = zonedDateKey(sentNow, 'Europe/Warsaw');
    if (sentKey.startsWith(a.calendar.month)) {
      expect(a.calendar.days.find((day) => day.date === sentKey)?.sent).toBe('NO_CLICKS');
    }
    expect(a.reports.total).toBe(3);

    const b = await delayed.getInsights(orgB.organizationId, 30);
    expect(b.reports.total).toBe(2);
    expect(b.reports.recent.map((row) => row.subject)).toEqual(['Temat B']);
    // „Czeka teraz” też z opóźnieniem: świeże zgłoszenie jeszcze nie czeka.
    expect(b.reports.toReviewNow.oldest.map((row) => row.subject)).toEqual(['Temat B']);
    expect(b.reports.toReviewNow.count).toBe(1);
    // Bez opóźnienia (konfiguracja testowa) świeże zgłoszenie już jest.
    const { body } = await get(orgB.adminToken, '/dashboard/insights?days=30').expect(200);
    expect(body.reports.total).toBe(3);
    expect(body.reports.recent[0].subject).toBe('Świeże zgłoszenie');
  });

  it('nieobsługiwany okres => 400', async () => {
    await get(orgA.adminToken, '/dashboard/insights?days=7').expect(400);
    await get(orgA.adminToken, '/dashboard/insights?days=abc').expect(400);
  });

  describe('kalendarz wskazanego miesiąca /dashboard/calendar (D-350)', () => {
    const today = zonedDateKey(new Date(), 'Europe/Warsaw');
    // Kampania „stara” (wysłana 40 dni temu) jest zawsze w innym miesiącu niż bieżący.
    const oldMonth = zonedDateKey(new Date(sentNow.getTime() - 40 * DAY), 'Europe/Warsaw').slice(0, 7);
    const withSent = (days: { date: string; sent: string | null }[]) => days.filter((day) => day.sent !== null).map((day) => day.sent);

    it('A: dzień z kliknięciami w dawnym miesiącu, no-store; B w tym samym miesiącu nie widzi wysyłek ani kampanii A', async () => {
      const a = await get(orgA.adminToken, `/dashboard/calendar?month=${oldMonth}`).expect(200);
      expect(a.headers['cache-control']).toBe('no-store');
      expect(a.body).toMatchObject({ month: oldMonth, today, minCount: 3 });
      expect(withSent(a.body.days)).toEqual(['CLICKS']);
      expect(a.body.nextCampaign).toMatchObject({ name: 'Kampania grudniowa', people: 2 });

      const b = await get(orgB.adminToken, `/dashboard/calendar?month=${oldMonth}`).expect(200);
      expect(withSent(b.body.days)).toEqual([]);
      expect(b.body.nextCampaign).toBeNull();
      expect(JSON.stringify(b.body)).not.toMatch(/Kampania|Dział a/);
      for (const userId of Object.values(orgA.users)) expect(JSON.stringify(a.body)).not.toContain(userId);
    });

    it('bieżący miesiąc = ten sam kalendarz co w insights', async () => {
      const month = today.slice(0, 7);
      const { body } = await get(orgA.adminToken, `/dashboard/calendar?month=${month}`).expect(200);
      const insights = await get(orgA.adminToken, '/dashboard/insights?days=30').expect(200);
      expect(body).toEqual(insights.body.calendar);
    });

    it('brak miesiąca, zły format i miesiąc poza zakresem => 400; pracownik, kierownik działu i SUPER_ADMIN => 403; bez tokenu 401', async () => {
      const year = Number(today.slice(0, 4));
      for (const query of ['', '?month=2026-13', '?month=grudzien', `?month=${year + 2}-12`, `?month=${year - 2}-01`]) {
        await get(orgA.adminToken, `/dashboard/calendar${query}`).expect(400);
      }
      for (const token of [employeeToken, managerToken, superAdminToken]) await get(token, `/dashboard/calendar?month=${oldMonth}`).expect(403);
      await request(app.getHttpServer()).get(`/dashboard/calendar?month=${oldMonth}`).expect(401);
    });
  });

  it('pracownik, kierownik działu i SUPER_ADMIN => 403 na obu endpointach', async () => {
    for (const token of [employeeToken, managerToken, superAdminToken]) {
      await get(token, '/dashboard/insights').expect(403);
      await get(token, '/dashboard/risk-groups/people').expect(403);
    }
  });

  describe('osoby w grupach ryzyka (wyniki osobowe)', () => {
    it('DOMYŚLNIE wyłączone wyniki osobowe: 403 PERSONAL_RESULTS_DISABLED, bez danych i bez wpisu w dzienniku', async () => {
      const response = await get(orgA.adminToken, '/dashboard/risk-groups/people').expect(403);
      expect(response.body.code).toBe('PERSONAL_RESULTS_DISABLED');
      expect(JSON.stringify(response.body)).not.toMatch(/Kowalski|@/);
      expect(await auditRows(orgA)).toEqual([]);
    });

    it('po włączeniu: osoby w każdej grupie, no-store, wpis VIEWED z zakresem RISK_GROUPS i liczbą pozycji', async () => {
      await enable(orgA).expect(200);

      const response = await get(orgA.adminToken, '/dashboard/risk-groups/people').expect(200);

      expect(response.headers['cache-control']).toBe('no-store');
      const byKind = Object.fromEntries(response.body.groups.map((group: { kind: string; total: number; people: { userId: string }[] }) => [group.kind, group]));
      const ids = (kind: string) => byKind[kind].people.map((person: { userId: string }) => person.userId).sort();
      expect(ids('FIRST_CLICK')).toEqual([orgA.users['a-e4']]);
      expect(ids('REPEAT_CLICK')).toEqual(['a-e1', 'a-e2', 'a-e3'].map((label) => orgA.users[label]).sort());
      expect(ids('OVERDUE_TRAINING')).toEqual(['a-e1', 'a-e2', 'a-e3', 'a-e5'].map((label) => orgA.users[label]).sort());
      expect(byKind.NEW_EMPLOYEES.total).toBe(3);
      expect(response.body.limit).toBe(50);
      // Minimalizacja: imię i nazwisko, e-mail tylko bez nich.
      expect(byKind.REPEAT_CLICK.people[0]).toMatchObject({ name: 'Jan1 Kowalski', email: null, departmentName: 'Dział a' });
      expect(byKind.FIRST_CLICK.people[0]).toMatchObject({ name: null, email: email('a-e4') });

      const audit = await auditRows(orgA);
      expect(audit).toEqual([expect.objectContaining({ action: 'VIEWED', campaignId: null, rowCount: 1 + 3 + 4 + 3, actorEmail: email('a') })]);
    });

    it('izolacja: B (z własną flagą) widzi tylko swoje osoby', async () => {
      await enable(orgB).expect(200);

      const response = await get(orgB.adminToken, '/dashboard/risk-groups/people').expect(200);

      const body = JSON.stringify(response.body);
      expect(body).toContain('Bartek Bezpieczny');
      expect(body).not.toMatch(/Kowalski/);
      for (const label of ['a-e1', 'a-e2', 'a-e3', 'a-e4', 'a-e5', 'a']) expect(body).not.toContain(email(label));
      for (const userId of Object.values(orgA.users)) expect(body).not.toContain(userId);
    });

    it('wyłączenie flagi działa od razu', async () => {
      await enable(orgA, false).expect(200);
      const response = await get(orgA.adminToken, '/dashboard/risk-groups/people').expect(403);
      expect(response.body.code).toBe('PERSONAL_RESULTS_DISABLED');
    });
  });
});
