import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { MailOutcome, MailResult, SendEmailOptions } from '../src/email/interfaces/send-email-options.interface';
import { RiskGroupReactionsService } from '../src/dashboard/reactions/risk-group-reactions.service';
import { isMarkerKey } from '../src/dashboard/reactions/risk-group-reactions';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

const DAY = 24 * 3_600_000;
// Zamrożony zegar: 10.06.2030, 9:15 w Warszawie (UTC+2). Wszystkie dane względem NOW.
const NOW = new Date('2030-06-10T07:15:00Z');
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const later = (days: number) => new Date(NOW.getTime() + days * DAY);
// Termin z UI = koniec dnia w strefie organizacji (D-232): koniec dnia `days` dni przed NOW w Warszawie.
const dueEndOfDayAgo = (days: number) => new Date(Date.UTC(2030, 5, 10 - days, 21, 59, 59, 999));
// Termin kursu z reakcji: koniec dnia 14 dni po NOW (24.06.2030 23:59:59.999 w Warszawie).
const REACTION_DUE = new Date('2030-06-24T21:59:59.999Z');

type Group = 'FIRST_CLICK' | 'REPEAT_CLICK' | 'OVERDUE_TRAINING' | 'NEW_EMPLOYEES';

// Reakcje automatyczne grup ryzyka (D-244): endpointy (role, walidacja, izolacja A/B, dziennik zmian) i job `risk-group-reactions`
// z zamrożonym zegarem (raz na zdarzenie, równoległe biegi, nowe kliknięcie, opóźnienie widoczności, przypomnienia co 7 dni, ścieżka nowych
// pracowników, usunięty cel). Uwaga: e2e idzie wyłącznie na CI (CLAUDE.md, reguła 9).
describe('Reakcje automatyczne grup ryzyka (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;
  let reactions: RiskGroupReactionsService;

  const suffix = Date.now();
  const domainSuffix = 'risk-reactions-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;

  interface Org {
    id: string;
    adminToken: string;
    adminEmail: string;
    users: Record<string, string>;
    campaigns: Record<string, string>;
    pathId: string;
  }
  let orgA: Org;
  let orgB: Org;
  let employeeToken: string;
  let courseFirst: string;
  let courseRepeat: string;
  let courseOverdue: string;
  let coursePath: string;
  const courseIds: string[] = [];

  const sent: SendEmailOptions[] = [];
  let nextResult: MailResult = { status: 'SENT' };

  const signToken = (payload: { sub: string; organizationId: string; role: string; email: string }) =>
    jwtService.signAsync(payload, { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' });
  const server = () => app.getHttpServer();
  const get = (token: string, path: string) => request(server()).get(path).set('Authorization', `Bearer ${token}`);
  const put = (token: string, items: unknown) => request(server()).put('/dashboard/risk-groups/reactions').set('Authorization', `Bearer ${token}`).send({ items });

  async function createCourse(title: string): Promise<string> {
    const course = await prisma.course.create({
      data: { title: `${title} ${suffix}`, category: 'EMAIL_SECURITY', durationMinutes: 7, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
    });
    courseIds.push(course.id);
    return course.id;
  }

  async function newOrg(label: string): Promise<Org> {
    const adminEmail = email(`${label}-admin`);
    const { body } = await registerVerified(app, tenantPrisma, { email: adminEmail, password: DEFAULT_TEST_PASSWORD });
    const admin = await tenantPrisma.runAuthLookup({ email: adminEmail });
    const id = admin!.organizationId;
    const pathId = await tenantPrisma.runInOrgContext(id, async (tx) => {
      const path = await tx.learningPath.create({ data: { organizationId: id, name: `Start ${label}` } });
      await tx.learningPathCourse.create({ data: { organizationId: id, pathId: path.id, courseId: coursePath, position: 0, dueInDays: 10 } });
      return path.id;
    });
    return { id, adminToken: body.accessToken, adminEmail, users: { admin: admin!.id }, campaigns: {}, pathId };
  }

  async function addUser(org: Org, label: string, options: { status?: 'ACTIVE' | 'INVITED'; activatedDaysAgo?: number; firstName?: string; lastName?: string } = {}) {
    const status = options.status ?? 'ACTIVE';
    const activated = ago(options.activatedDaysAgo ?? 400);
    const user = await tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.user.create({
        data: {
          organizationId: org.id,
          email: email(label),
          passwordHash: 'unused-in-tests',
          role: 'EMPLOYEE',
          status,
          emailVerifiedAt: status === 'ACTIVE' ? activated : null,
          createdAt: activated,
          firstName: options.firstName ?? null,
          lastName: options.lastName ?? null,
        },
      }),
    );
    org.users[label] = user.id;
  }

  async function createCampaign(org: Org, key: string): Promise<string> {
    const campaign = await tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.phishingCampaign.create({
        data: {
          organizationId: org.id,
          name: `Kampania ${key}`,
          status: 'COMPLETED',
          audienceType: 'ALL',
          templateName: 'Kurier',
          subject: `Temat ${key}`,
          bodyHtml: '<p><a href="{{trackingLink}}">x</a></p>',
          lessonHtml: '<p>l</p>',
          senderName: 'Kurier',
          senderLocalPart: 'kurier',
          windowStart: ago(200),
          windowEnd: later(1),
          createdByEmail: org.adminEmail,
        },
      }),
    );
    org.campaigns[key] = campaign.id;
    return campaign.id;
  }

  async function addClick(org: Org, key: string, label: string, sentAt: Date, clickedAt: Date = new Date(sentAt.getTime() + 60_000)) {
    await tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.phishingCampaignRecipient.create({
        data: {
          organizationId: org.id,
          campaignId: org.campaigns[key],
          userId: org.users[label],
          scheduledAt: sentAt,
          claimedAt: sentAt,
          tokenHash: `reactions-${key}-${label}-${suffix}`,
          sentAt,
          clickedAt,
        },
      }),
    );
  }

  const settingsRows = (org: Org) => tenantPrisma.runInOrgContext(org.id, (tx) => tx.riskGroupReactionSetting.findMany({ where: { organizationId: org.id } }));
  const allRuns = (org: Org) =>
    tenantPrisma.runInOrgContext(org.id, (tx) => tx.riskGroupReactionRun.findMany({ where: { organizationId: org.id }, orderBy: [{ group: 'asc' }, { eventKey: 'asc' }] }));
  /** Zajęcia zdarzeń (bez znaczników: dzienny mail adminów, mail osoby - D-248; te sprawdza `markers`). */
  const runs = async (org: Org) => (await allRuns(org)).filter((row) => !isMarkerKey(row.eventKey));
  const markers = async (org: Org) => (await allRuns(org)).filter((row) => isMarkerKey(row.eventKey)).map((row) => [row.group, label(org, row.userId), row.eventKey]);
  /** Ostatni bieg okna danego dnia (17:15 w Warszawie) - wtedy idzie dzienny mail administratorów (D-248). */
  const lastRunOf = (day: number) => new Date(later(day).getTime() + 8 * 3_600_000);
  const assignmentsOf = (org: Org, courseId: string) =>
    tenantPrisma.runInOrgContext(org.id, (tx) => tx.courseAssignment.findMany({ where: { organizationId: org.id, courseId } }));
  const label = (org: Org, userId: string) => Object.entries(org.users).find(([, id]) => id === userId)?.[0];
  const assignedLabels = async (org: Org, courseId: string) => (await assignmentsOf(org, courseId)).map((row) => label(org, row.userId)).sort();
  const mailsTo = (label: string) => sent.filter((mail) => mail.to === email(label));

  /** Ustawienia wprost w bazie (szybciej niż przez API; zapis przez API sprawdzają osobne testy). */
  async function enable(org: Org, groups: Partial<Record<Group, { courseId?: string; pathId?: string }>>) {
    await tenantPrisma.runInOrgContext(org.id, async (tx) => {
      await tx.riskGroupReactionSetting.deleteMany({ where: { organizationId: org.id } });
      for (const [group, target] of Object.entries(groups)) {
        await tx.riskGroupReactionSetting.create({
          data: { organizationId: org.id, group: group as Group, enabled: true, courseId: target?.courseId ?? null, pathId: target?.pathId ?? null, changedByEmail: org.adminEmail },
        });
      }
    });
  }

  /** Imienne wyniki symulacji (bramka reakcji na kliknięcia, decyzja właściciela 2026-12-02). */
  const setPersonalResults = (org: Org, enabled: boolean) =>
    tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.phishingResultSettings.upsert({
        where: { organizationId: org.id },
        create: {
          organizationId: org.id,
          personalResultsEnabled: enabled,
          justification: enabled ? 'Uzasadnienie testowe reakcji automatycznych.' : null,
          changedByEmail: org.adminEmail,
        },
        update: { personalResultsEnabled: enabled, justification: enabled ? 'Uzasadnienie testowe reakcji automatycznych.' : null },
      }),
    );

  /** Zajęcie wprost w bazie (np. stare - test retencji). */
  const insertRun = (org: Org, userLabel: string, group: Group, eventKey: string, createdAt: Date) =>
    tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.riskGroupReactionRun.create({ data: { organizationId: org.id, userId: org.users[userLabel], group, eventKey, createdAt } }),
    );

  /**
   * Stan wyjściowy: bez reakcji, wykonanych reakcji, zapisów ścieżek i przypisań; zaległe przypisanie e5 (termin 8 dni temu); A - wyniki
   * osobowe włączone (reakcje na kliknięcia działają), B - wyłączone.
   */
  async function reset(org: Org) {
    await setPersonalResults(org, org === orgA);
    await tenantPrisma.runInOrgContext(org.id, async (tx) => {
      await tx.riskGroupReactionSetting.deleteMany({ where: { organizationId: org.id } });
      await tx.riskGroupReactionRun.deleteMany({ where: { organizationId: org.id } });
      await tx.learningPathEnrollment.deleteMany({ where: { organizationId: org.id } });
      await tx.courseAssignment.deleteMany({ where: { organizationId: org.id } });
      await tx.trainingReminderSettings.deleteMany({ where: { organizationId: org.id } });
      if (org.users.e5) {
        await tx.courseAssignment.create({
          data: { organizationId: org.id, userId: org.users.e5, courseId: courseOverdue, mandatory: true, dueDate: dueEndOfDayAgo(8) },
        });
      }
    });
  }

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    // Równoległe żądania - nasłuchujący serwer (CLAUDE.md, reguła 9).
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jwtService = app.get(JwtService);
    configService = app.get(ConfigService);
    reactions = app.get(RiskGroupReactionsService);

    jest.spyOn(app.get(EmailService), 'send').mockImplementation(async (options: SendEmailOptions, outcome?: MailOutcome) => {
      sent.push(options);
      if (outcome) outcome.result = nextResult;
      return nextResult.status === 'SENT';
    });

    courseFirst = await createCourse('Reakcja pierwsze kliknięcie');
    courseRepeat = await createCourse('Reakcja powtórne kliknięcie');
    courseOverdue = await createCourse('Zaległe szkolenie');
    coursePath = await createCourse('Kurs ścieżki startowej');

    // A: e1 - pierwsze kliknięcie (K1 sprzed 20 dni); e2 - powtórne (K0 sprzed 60 dni i K1); e3 - zaproszony (INVITED) z kliknięciem;
    // e4 - nowy pracownik (aktywowany 3 dni temu); e5 - zaległe szkolenie (termin 8 dni temu); e6 - bez niczego (do testu opóźnienia).
    orgA = await newOrg('a');
    await addUser(orgA, 'a-e1', { firstName: 'Jan', lastName: 'Kliknięty' });
    await addUser(orgA, 'a-e2', { firstName: 'Ewa', lastName: 'Powtórna' });
    await addUser(orgA, 'a-e3', { status: 'INVITED' });
    await addUser(orgA, 'a-e4', { activatedDaysAgo: 3, firstName: 'Nowa', lastName: 'Osoba' });
    await addUser(orgA, 'a-e5', { firstName: 'Zenon' });
    await addUser(orgA, 'a-e6');
    orgA.users.e5 = orgA.users['a-e5'];
    await createCampaign(orgA, 'K0');
    await createCampaign(orgA, 'K1');
    await createCampaign(orgA, 'K2');
    await createCampaign(orgA, 'K3');
    await addClick(orgA, 'K0', 'a-e2', ago(60));
    for (const user of ['a-e1', 'a-e2', 'a-e3']) await addClick(orgA, 'K1', user, ago(20));

    // B: b1 - pierwsze kliknięcie, b2 - nowy pracownik; bez włączonych reakcji (izolacja: job nic w B nie robi).
    orgB = await newOrg('b');
    await addUser(orgB, 'b-e1');
    await addUser(orgB, 'b-e2', { activatedDaysAgo: 3 });
    await createCampaign(orgB, 'KB');
    await addClick(orgB, 'KB', 'b-e1', ago(20));

    employeeToken = await signToken({ sub: orgA.users['a-e1'], organizationId: orgA.id, role: 'EMPLOYEE', email: email('a-e1') });
  }, 120_000);

  beforeEach(async () => {
    sent.length = 0;
    nextResult = { status: 'SENT' };
    reactions.visibilityDelayMs = 0;
    reactions.maxActionsPerOrganizationRun = 500;
    const storage = app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> };
    storage.storage?.clear();
    await reset(orgA);
    await reset(orgB);
  });

  afterAll(async () => {
    // Najpierw organizacje (kasują przypisania kaskadowo), potem kursy (RESTRICT, B-032).
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
    await app.close();
  });

  describe('endpointy', () => {
    it('tylko ORG_ADMIN: EMPLOYEE 403, bez tokenu 401 (GET, PUT, historia)', async () => {
      const results = await Promise.allSettled([
        get(employeeToken, '/dashboard/risk-groups/reactions'),
        put(employeeToken, [{ group: 'OVERDUE_TRAINING', enabled: true }]),
        get(employeeToken, '/dashboard/risk-groups/reactions/history'),
        request(server()).get('/dashboard/risk-groups/reactions'),
      ]);
      const statuses = results.map((result) => (result.status === 'fulfilled' ? result.value.status : 0));
      expect(statuses).toEqual([403, 403, 403, 401]);
      expect(await settingsRows(orgA)).toHaveLength(0);
    });

    it('domyślnie wszystko wyłączone; kursy z katalogu, ścieżki wyłącznie własnej organizacji', async () => {
      const { body } = await get(orgA.adminToken, '/dashboard/risk-groups/reactions').expect(200);
      expect(body.groups).toEqual([
        { group: 'FIRST_CLICK', enabled: false, courseId: null, pathId: null, needsTarget: false, updatedAt: null },
        { group: 'REPEAT_CLICK', enabled: false, courseId: null, pathId: null, needsTarget: false, updatedAt: null },
        { group: 'OVERDUE_TRAINING', enabled: false, courseId: null, pathId: null, needsTarget: false, updatedAt: null },
        { group: 'NEW_EMPLOYEES', enabled: false, courseId: null, pathId: null, needsTarget: false, updatedAt: null },
      ]);
      expect(body.courseDueDays).toBe(14);
      expect(body).toMatchObject({ personalResultsEnabled: true, remindersEnabled: true });
      expect(body.courses.map((course: { id: string }) => course.id)).toEqual(expect.arrayContaining([courseFirst, courseRepeat]));
      expect(body.paths).toEqual([{ id: orgA.pathId, name: 'Start a', courses: 1 }]);
      expect(JSON.stringify(body)).not.toContain(orgB.pathId);
    });

    it('walidacja zapisu: brak celu przy włączonej, cel w złej grupie, nieznany kurs, obca ścieżka (jak nieistniejąca), duplikat grupy', async () => {
      const cases: [unknown, RegExp | null][] = [
        [[{ group: 'FIRST_CLICK', enabled: true }], /Wybierz kurs/],
        [[{ group: 'NEW_EMPLOYEES', enabled: true }], /Wybierz ścieżkę/],
        [[{ group: 'OVERDUE_TRAINING', enabled: true, courseId: courseFirst }], /nie przypisuje kursu/],
        [[{ group: 'FIRST_CLICK', enabled: true, courseId: courseFirst, pathId: orgA.pathId }], /nie przypisuje ścieżki/],
        [[{ group: 'FIRST_CLICK', enabled: true, courseId: 'nieistniejacy-kurs' }], /Nieznany kurs/],
        [[{ group: 'NEW_EMPLOYEES', enabled: true, pathId: orgB.pathId }], /Nieznana ścieżka/],
        [[{ group: 'NEW_EMPLOYEES', enabled: true, pathId: 'nieistniejaca-sciezka' }], /Nieznana ścieżka/],
        [[{ group: 'FIRST_CLICK', enabled: false }, { group: 'FIRST_CLICK', enabled: true, courseId: courseFirst }], null],
        [[{ group: 'MANAGEMENT_NIS2', enabled: true }], null],
        [[{ group: 'FIRST_CLICK', enabled: true, courseId: '../x' }], null],
        [[], null],
      ];
      for (const [items, message] of cases) {
        const response = await put(orgA.adminToken, items);
        expect(response.status).toBe(400);
        if (message) expect(JSON.stringify(response.body.message)).toMatch(message);
      }
      // Obca ścieżka i nieistniejąca - identyczna odpowiedź (bez ujawniania, co istnieje w innej organizacji).
      const foreign = await put(orgA.adminToken, [{ group: 'NEW_EMPLOYEES', enabled: true, pathId: orgB.pathId }]);
      const missing = await put(orgA.adminToken, [{ group: 'NEW_EMPLOYEES', enabled: true, pathId: 'nieistniejaca-sciezka' }]);
      expect(foreign.body).toEqual(missing.body);
      expect(await settingsRows(orgA)).toHaveLength(0);
      expect(await settingsRows(orgB)).toHaveLength(0);
    });

    it('zapis w A: ustawienia, historia zmian (kto, co); B bez zmian - izolacja GET, PUT i historii', async () => {
      const response = await put(orgA.adminToken, [
        { group: 'FIRST_CLICK', enabled: true, courseId: courseFirst },
        { group: 'OVERDUE_TRAINING', enabled: true },
        { group: 'NEW_EMPLOYEES', enabled: true, pathId: orgA.pathId },
      ]).expect(200);
      expect(response.body.groups.filter((group: { enabled: boolean }) => group.enabled).map((group: { group: string }) => group.group)).toEqual([
        'FIRST_CLICK',
        'OVERDUE_TRAINING',
        'NEW_EMPLOYEES',
      ]);
      // Wyłączenie z zachowaniem kursu (pole pominięte = bez zmiany) i zapis bez zmian (bez wpisu w dzienniku).
      await put(orgA.adminToken, [{ group: 'FIRST_CLICK', enabled: false }, { group: 'OVERDUE_TRAINING', enabled: true }]).expect(200);
      const first = (await settingsRows(orgA)).find((row) => row.group === 'FIRST_CLICK');
      expect(first).toMatchObject({ enabled: false, courseId: courseFirst, changedByEmail: orgA.adminEmail });

      // Pierwszy zapis w historii A w tym pliku: 3 włączenia + 1 wyłączenie (OVERDUE bez zmiany nie trafia do dziennika); najnowszy pierwszy.
      const history = (await get(orgA.adminToken, '/dashboard/risk-groups/reactions/history').expect(200)).body;
      expect(history).toHaveLength(4);
      expect(history.map((entry: { group: string }) => entry.group).sort()).toEqual(['FIRST_CLICK', 'FIRST_CLICK', 'NEW_EMPLOYEES', 'OVERDUE_TRAINING']);
      expect(history[0]).toMatchObject({
        actorEmail: orgA.adminEmail,
        group: 'FIRST_CLICK',
        oldValue: { enabled: true, courseId: courseFirst, pathId: null },
        newValue: { enabled: false, courseId: courseFirst, pathId: null },
      });
      expect(history.find((entry: { group: string }) => entry.group === 'NEW_EMPLOYEES')).toMatchObject({
        oldValue: null,
        newValue: { enabled: true, courseId: null, pathId: orgA.pathId },
      });
      expect(JSON.stringify(history)).not.toMatch(/a-e1|Jan|Kliknięty/);

      // B: nic się nie zmieniło, historia B bez wpisów A.
      const b = (await get(orgB.adminToken, '/dashboard/risk-groups/reactions').expect(200)).body;
      expect(b.groups.every((group: { enabled: boolean }) => !group.enabled)).toBe(true);
      const historyB = (await get(orgB.adminToken, '/dashboard/risk-groups/reactions/history').expect(200)).body;
      expect(JSON.stringify(historyB)).not.toContain(orgA.adminEmail);
      expect(await settingsRows(orgB)).toHaveLength(0);

      // Karta dashboardu: znacznik „auto” tylko dla włączonych i kompletnych reakcji.
      const insights = (await get(orgA.adminToken, '/dashboard/insights?days=30').expect(200)).body;
      expect(insights.riskGroupReactions).toEqual(['OVERDUE_TRAINING', 'NEW_EMPLOYEES']);
      expect((await get(orgB.adminToken, '/dashboard/insights?days=30').expect(200)).body.riskGroupReactions).toEqual([]);
    });

    it('wyniki osobowe wyłączone (decyzja właściciela 2026-12-02): włączenie reakcji na kliknięcie - 400; wyłączenie i inne grupy - działa; job i znacznik bez kliknięć', async () => {
      // Reakcja na kliknięcie włączona, gdy flaga była jeszcze włączona; potem administrator wyłącza wyniki osobowe.
      await put(orgA.adminToken, [{ group: 'FIRST_CLICK', enabled: true, courseId: courseFirst }]).expect(200);
      await setPersonalResults(orgA, false);

      const { body } = await get(orgA.adminToken, '/dashboard/risk-groups/reactions').expect(200);
      expect(body.personalResultsEnabled).toBe(false);
      for (const items of [
        [{ group: 'FIRST_CLICK', enabled: true, courseId: courseRepeat }],
        [{ group: 'REPEAT_CLICK', enabled: true, courseId: courseRepeat }],
      ]) {
        const response = await put(orgA.adminToken, items);
        expect(response.status).toBe(400);
        expect(JSON.stringify(response.body.message)).toMatch(/imiennych wynikach symulacji/);
      }
      expect((await settingsRows(orgA)).find((row) => row.group === 'FIRST_CLICK')).toMatchObject({ enabled: true, courseId: courseFirst });
      // Znacznik „auto” - bez grupy kliknięć mimo włączonego wiersza.
      expect((await get(orgA.adminToken, '/dashboard/insights?days=30').expect(200)).body.riskGroupReactions).toEqual([]);

      // Job: włączony wiersz, ale flaga wyłączona - nic nie przypisuje i nic nie zajmuje.
      const result = await reactions.runForOrganization(orgA.id, NOW);
      expect(result.assigned).toBe(0);
      expect(await assignmentsOf(orgA, courseFirst)).toEqual([]);
      expect(await runs(orgA)).toEqual([]);
      expect(sent).toEqual([]);

      // Inne grupy i wyłączenie reakcji na kliknięcie - bez bramki.
      await put(orgA.adminToken, [{ group: 'FIRST_CLICK', enabled: false }, { group: 'OVERDUE_TRAINING', enabled: true }]).expect(200);
      expect((await settingsRows(orgA)).find((row) => row.group === 'FIRST_CLICK')).toMatchObject({ enabled: false });
    });

    it('dziennik zmian tylko do dopisywania: UPDATE i DELETE odrzucone dla roli aplikacji', async () => {
      await put(orgA.adminToken, [{ group: 'OVERDUE_TRAINING', enabled: true }]).expect(200);
      const row = await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.organizationSettingsAudit.findFirstOrThrow({ where: { organizationId: orgA.id } }));
      await expect(
        tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.organizationSettingsAudit.update({ where: { id: row.id }, data: { actorEmail: 'zmieniono@x.test' } })),
      ).rejects.toThrow(/permission denied/i);
      await expect(tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.organizationSettingsAudit.deleteMany({ where: { organizationId: orgA.id } }))).rejects.toThrow(
        /permission denied/i,
      );
      // Złożone FK: osoba i ścieżka z innej organizacji odrzucone przez bazę także z pominięciem API.
      await expect(
        tenantPrisma.runInOrgContext(orgA.id, (tx) =>
          tx.riskGroupReactionRun.create({ data: { organizationId: orgA.id, userId: orgB.users['b-e1'], group: 'FIRST_CLICK', eventKey: 'k' } }),
        ),
      ).rejects.toThrow();
      await expect(
        tenantPrisma.runInOrgContext(orgA.id, (tx) =>
          tx.riskGroupReactionSetting.create({ data: { organizationId: orgA.id, group: 'NEW_EMPLOYEES', pathId: orgB.pathId, changedByEmail: orgA.adminEmail } }),
        ),
      ).rejects.toThrow();
      // CHECK: kurs w grupie bez kursu.
      await expect(
        tenantPrisma.runInOrgContext(orgA.id, (tx) =>
          tx.riskGroupReactionSetting.create({ data: { organizationId: orgA.id, group: 'NEW_EMPLOYEES', courseId: courseFirst, changedByEmail: orgA.adminEmail } }),
        ),
      ).rejects.toThrow();
      // Wpisy A niewidoczne w kontekście B (RLS).
      const visibleInB = await tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.organizationSettingsAudit.findMany({ where: { id: row.id } }));
      expect(visibleInB).toEqual([]);
    });
  });

  describe('job', () => {
    it('domyślnie wyłączone - job nic nie robi', async () => {
      const result = await reactions.runForOrganization(orgA.id, NOW);
      expect(result).toMatchObject({ assigned: 0, reminders: 0 });
      expect(await runs(orgA)).toEqual([]);
      expect(await assignmentsOf(orgA, courseFirst)).toEqual([]);
      expect(sent).toEqual([]);
    });

    it('kurs raz na zdarzenie: pierwsze i powtórne kliknięcie, zaproszony pominięty, mail do adminów bez danych osób; drugi bieg bez zmian; B nietknięta', async () => {
      await enable(orgA, { FIRST_CLICK: { courseId: courseFirst }, REPEAT_CLICK: { courseId: courseRepeat } });

      const first = await reactions.run(NOW);
      expect(first.assigned).toBeGreaterThanOrEqual(2);
      expect(await assignedLabels(orgA, courseFirst)).toEqual(['a-e1']);
      expect(await assignedLabels(orgA, courseRepeat)).toEqual(['a-e2']);
      const assignment = (await assignmentsOf(orgA, courseFirst))[0];
      expect(assignment).toMatchObject({ mandatory: true, status: 'NOT_STARTED', archivedAt: null, source: 'AUTO_CLICK' });
      expect(assignment.dueDate?.toISOString()).toBe(REACTION_DUE.toISOString());
      expect((await runs(orgA)).map((row) => [row.group, label(orgA, row.userId), row.eventKey])).toEqual([
        ['FIRST_CLICK', 'a-e1', orgA.campaigns.K1],
        ['REPEAT_CLICK', 'a-e2', orgA.campaigns.K1],
      ]);

      // Mail do administratorów raz dziennie (D-248): w porannym biegu tylko znacznik, mail w ostatnim biegu okna (17:15).
      expect(sent).toEqual([]);
      expect(await markers(orgA)).toEqual([['REPEAT_CLICK', 'a-e2', `admin-mail-pending:${orgA.campaigns.K1}`]]);
      await reactions.runForOrganization(orgA.id, new Date(NOW.getTime() + 3 * 3_600_000)); // 12:15 - jeszcze nie
      expect(sent).toEqual([]);
      await reactions.runForOrganization(orgA.id, lastRunOf(0));
      expect(await markers(orgA)).toEqual([]);
      // Mail tylko do administratora A (powtórne kliknięcie): liczba i link, bez imion i e-maili pracowników.
      expect(sent.map((mail) => mail.to)).toEqual([orgA.adminEmail]);
      // 1 osoba - poniżej progu karty: bez dokładnej liczby („mniej niż 3 osoby”, decyzja właściciela 2026-12-02).
      expect(sent[0]).toMatchObject({ templateName: 'risk-group-reaction-admin', templateData: { count: null, minCount: 3 } });
      expect(JSON.stringify(sent[0])).not.toMatch(/a-e\d|Ewa|Powtórna|Jan|Kampania|Temat/);
      // Pracownicy nie dostają maila z wzmianką o symulacji (przypisanie bez maila, jak przypisanie przez administratora).
      expect(mailsTo('a-e1')).toEqual([]);

      // B bez włączonych reakcji - nic.
      expect(await runs(orgB)).toEqual([]);
      expect(await assignmentsOf(orgB, courseFirst)).toEqual([]);

      sent.length = 0;
      const second = await reactions.runForOrganization(orgA.id, later(1));
      expect(second.assigned).toBe(0);
      expect(await assignmentsOf(orgA, courseFirst)).toHaveLength(1);
      expect(await assignmentsOf(orgA, courseRepeat)).toHaveLength(1);
      expect(await runs(orgA)).toHaveLength(2);
      expect(sent).toEqual([]);
    });

    it('dwa równoległe biegi - bez duplikatów przypisań i wykonanych reakcji', async () => {
      await enable(orgA, { FIRST_CLICK: { courseId: courseFirst }, REPEAT_CLICK: { courseId: courseRepeat }, NEW_EMPLOYEES: { pathId: orgA.pathId } });
      const results = await Promise.allSettled([reactions.runForOrganization(orgA.id, NOW), reactions.runForOrganization(orgA.id, NOW)]);
      expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled']);
      // Bieg odłożony przez blokadę przypisań organizacji dokończy następny bieg - po nim stan kompletny i bez duplikatów.
      await reactions.runForOrganization(orgA.id, NOW);
      expect(await assignedLabels(orgA, courseFirst)).toEqual(['a-e1']);
      expect(await assignedLabels(orgA, courseRepeat)).toEqual(['a-e2']);
      expect(await assignedLabels(orgA, coursePath)).toEqual(['a-e4']);
      expect(await runs(orgA)).toHaveLength(3);
      // Dwa równoległe ostatnie biegi dnia - jeden dzienny mail (znaczniki usuwa jeden z nich).
      const lastRuns = await Promise.allSettled([reactions.runForOrganization(orgA.id, lastRunOf(0)), reactions.runForOrganization(orgA.id, lastRunOf(0))]);
      expect(lastRuns.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled']);
      expect(sent.filter((mail) => mail.templateName === 'risk-group-reaction-admin')).toHaveLength(1);
      await reactions.runForOrganization(orgA.id, lastRunOf(0));
      expect(sent.filter((mail) => mail.templateName === 'risk-group-reaction-admin')).toHaveLength(1);
    });

    it('nowe kliknięcie w innej kampanii - reakcja znowu (przejście do powtórnych); osoba z aktywnym kursem - bez duplikatu', async () => {
      await enable(orgA, { FIRST_CLICK: { courseId: courseFirst }, REPEAT_CLICK: { courseId: courseRepeat } });
      await reactions.runForOrganization(orgA.id, NOW);
      await reactions.runForOrganization(orgA.id, lastRunOf(0)); // dzienny mail za dzień 0
      // e1 i e2 klikają w K2 (wysłana 2 dni temu): e1 przechodzi do powtórnych (nowe zdarzenie K2 - kurs powtórnych), e2 - nowe zdarzenie,
      // ale kurs powtórnych już ma (aktywne przypisanie) - bez drugiego przypisania.
      await addClick(orgA, 'K2', 'a-e1', ago(2));
      await addClick(orgA, 'K2', 'a-e2', ago(2));
      try {
        sent.length = 0;
        await reactions.runForOrganization(orgA.id, later(1));
        expect(await assignedLabels(orgA, courseRepeat)).toEqual(['a-e1', 'a-e2']);
        expect(await assignmentsOf(orgA, courseRepeat)).toHaveLength(2);
        expect(await assignedLabels(orgA, courseFirst)).toEqual(['a-e1']);
        const campaignName = (id: string) => Object.entries(orgA.campaigns).find(([, campaignId]) => campaignId === id)?.[0];
        const keys = (await runs(orgA)).map((row) => `${row.group}:${label(orgA, row.userId)}:${campaignName(row.eventKey)}`);
        expect(keys.sort()).toEqual(['FIRST_CLICK:a-e1:K1', 'REPEAT_CLICK:a-e1:K2', 'REPEAT_CLICK:a-e2:K1', 'REPEAT_CLICK:a-e2:K2']);
        await reactions.runForOrganization(orgA.id, lastRunOf(1));
        // Dzienny mail do adminów za dzień 1: 1 osoba dostała kurs (e2 pominięta) - poniżej progu, bez liczby.
        expect(sent.filter((mail) => mail.templateName === 'risk-group-reaction-admin').map((mail) => mail.templateData.count)).toEqual([null]);
      } finally {
        await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.phishingCampaignRecipient.deleteMany({ where: { organizationId: orgA.id, campaignId: orgA.campaigns.K2 } }));
      }
    });

    it('opóźnienie widoczności: kliknięcie, którego administrator jeszcze nie widzi, nie wywołuje reakcji', async () => {
      await enable(orgA, { FIRST_CLICK: { courseId: courseFirst } });
      reactions.visibilityDelayMs = 3_600_000;
      // e6 kliknął 10 minut przed NOW (wysyłka 20 minut przed NOW).
      await addClick(orgA, 'K3', 'a-e6', new Date(NOW.getTime() - 20 * 60_000), new Date(NOW.getTime() - 10 * 60_000));
      try {
        await reactions.runForOrganization(orgA.id, NOW);
        expect(await assignedLabels(orgA, courseFirst)).toEqual(['a-e1']);
        // Po upływie opóźnienia - reakcja.
        await reactions.runForOrganization(orgA.id, new Date(NOW.getTime() + 2 * 3_600_000));
        expect(await assignedLabels(orgA, courseFirst)).toEqual(['a-e1', 'a-e6']);
      } finally {
        await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.phishingCampaignRecipient.deleteMany({ where: { organizationId: orgA.id, campaignId: orgA.campaigns.K3 } }));
      }
    });

    it('zaległe szkolenia: przypomnienie co 7 dni (od tygodnia po terminie), bez powtórek w tygodniu; ukończone i remindersEnabled=false - nic', async () => {
      await enable(orgA, { OVERDUE_TRAINING: {} });
      // Termin 8 dni temu: tydzień 1 - mail (neutralny szablon przypomnienia, bez wzmianki o symulacji).
      await reactions.runForOrganization(orgA.id, NOW);
      expect(mailsTo('a-e5')).toHaveLength(1);
      expect(mailsTo('a-e5')[0]).toMatchObject({ templateName: 'training-overdue-digest', subject: 'Minął termin szkolenia' });
      expect(JSON.stringify(mailsTo('a-e5')[0])).not.toMatch(/symulac|kampani|klikn/i);
      // Ten sam tydzień - bez maila; po 7 dniach (tydzień 2) - kolejny. NOW to poniedziałek; dni w oknie pon.-pt. (D-248).
      await reactions.runForOrganization(orgA.id, later(1));
      await reactions.runForOrganization(orgA.id, later(4));
      expect(mailsTo('a-e5')).toHaveLength(1);
      await reactions.runForOrganization(orgA.id, later(7));
      expect(mailsTo('a-e5')).toHaveLength(2);
      expect(sent.every((mail) => mail.to === email('a-e5'))).toBe(true);

      // Przypomnienia wyłączone w organizacji (D-233) - także cotygodniowe.
      await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.trainingReminderSettings.create({ data: { organizationId: orgA.id, remindersEnabled: false, changedByEmail: orgA.adminEmail } }));
      await reactions.runForOrganization(orgA.id, later(14));
      expect(mailsTo('a-e5')).toHaveLength(2);
      await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.trainingReminderSettings.deleteMany({ where: { organizationId: orgA.id } }));

      // Ukończone - koniec przypomnień.
      await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.courseAssignment.updateMany({ where: { organizationId: orgA.id, userId: orgA.users.e5 }, data: { status: 'COMPLETED', completedAt: later(13) } }),
      );
      await reactions.runForOrganization(orgA.id, later(21));
      expect(mailsTo('a-e5')).toHaveLength(2);
    });

    it('ponowne kliknięcie po ukończeniu (D-248): ukończone PRZED kliknięciem - archiwizacja i nowe przypisanie; ukończone po - bez zmian', async () => {
      await enable(orgA, { FIRST_CLICK: { courseId: courseFirst }, REPEAT_CLICK: { courseId: courseRepeat } });
      // e1 ukończył kurs 30 dni temu, kliknął w K1 20 dni temu; e2 kliknął w K1 20 dni temu, kurs ukończył 10 dni temu.
      await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.courseAssignment.createMany({
          data: [
            { organizationId: orgA.id, userId: orgA.users['a-e1'], courseId: courseFirst, status: 'COMPLETED', completedAt: ago(30), score: 90, source: 'ADMIN' },
            { organizationId: orgA.id, userId: orgA.users['a-e2'], courseId: courseRepeat, status: 'COMPLETED', completedAt: ago(10) },
          ],
        }),
      );
      await reactions.runForOrganization(orgA.id, NOW);

      const first = await assignmentsOf(orgA, courseFirst);
      expect(first).toHaveLength(2);
      const archived = first.find((row) => row.archivedAt !== null);
      const active = first.find((row) => row.archivedAt === null);
      // Historia zostaje (status, wynik), nowe obowiązkowe z terminem reakcji.
      // Źródło (D-247): zarchiwizowane zachowuje swoje, nowe przypisanie z reakcji to AUTO_CLICK.
      expect(archived).toMatchObject({ status: 'COMPLETED', score: 90, source: 'ADMIN' });
      expect(active).toMatchObject({ status: 'NOT_STARTED', mandatory: true, source: 'AUTO_CLICK' });
      expect(active?.dueDate?.toISOString()).toBe(REACTION_DUE.toISOString());

      const repeat = await assignmentsOf(orgA, courseRepeat);
      expect(repeat).toEqual([expect.objectContaining({ status: 'COMPLETED', archivedAt: null })]);

      // Drugi bieg: zdarzenie zajęte - bez kolejnej archiwizacji.
      await reactions.runForOrganization(orgA.id, later(1));
      expect(await assignmentsOf(orgA, courseFirst)).toHaveLength(2);
    });

    it('okno reakcji (D-248): w sobotę i poza 8-18 strefy organizacji nic (także przypisania); w najbliższym oknie - nadrobione', async () => {
      await enable(orgA, { FIRST_CLICK: { courseId: courseFirst }, OVERDUE_TRAINING: {} });
      const saturday = later(5); // 15.06.2030, 9:15 w Warszawie
      const evening = new Date(NOW.getTime() + 9 * 3_600_000); // poniedziałek 18:15 w Warszawie
      const early = new Date(NOW.getTime() - 2 * 3_600_000); // poniedziałek 7:15 w Warszawie
      for (const moment of [saturday, evening, early]) {
        expect(await reactions.runForOrganization(orgA.id, moment)).toMatchObject({ assigned: 0, reminders: 0, purged: 0 });
      }
      expect(await assignedLabels(orgA, courseFirst)).toEqual([]);
      expect(sent).toEqual([]);
      expect(await runs(orgA)).toEqual([]);
      // Strefa organizacji decyduje: 18:15 w Warszawie to 12:15 w Nowym Jorku - w oknie.
      const inNewYork = await reactions.runForOrganization(orgA.id, evening, 'America/New_York');
      expect(inNewYork).toMatchObject({ assigned: 1, reminders: 1 });
      expect(await assignedLabels(orgA, courseFirst)).toEqual(['a-e1']);
      expect(mailsTo('a-e5')).toHaveLength(1);
    });

    it('zaległe (D-248): kilka zaległych kursów osoby w JEDNYM mailu; najwyżej 4 przypomnienia na przypisanie', async () => {
      await enable(orgA, { OVERDUE_TRAINING: {} });
      // Drugie zaległe przypisanie e5 (termin 10 dni temu) - w tym samym tygodniu cyklu co pierwsze (8 dni temu).
      await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.courseAssignment.create({ data: { organizationId: orgA.id, userId: orgA.users.e5, courseId: courseRepeat, mandatory: true, dueDate: dueEndOfDayAgo(10) } }),
      );
      const first = await reactions.runForOrganization(orgA.id, NOW);
      expect(first.reminders).toBe(1);
      expect(mailsTo('a-e5')).toHaveLength(1);
      const digest = mailsTo('a-e5')[0] as unknown as { subject: string; templateData: { courses: { title: string }[] } };
      expect(digest.subject).toBe('Minęły terminy szkoleń');
      // Najstarszy termin pierwszy.
      expect(digest.templateData.courses.map((course) => course.title.replace(/ \d+$/, ''))).toEqual(['Reakcja powtórne kliknięcie', 'Zaległe szkolenie']);
      // Zajęcie per przypisanie (limit liczony osobno).
      expect((await runs(orgA)).map((row) => row.group)).toEqual(['OVERDUE_TRAINING', 'OVERDUE_TRAINING']);

      // Kolejne 3 maile co 7 dni z obydwoma kursami, potem oba wyczerpały limit 4 - cisza.
      for (const day of [7, 14, 21, 28, 35]) await reactions.runForOrganization(orgA.id, later(day));
      expect(mailsTo('a-e5')).toHaveLength(4);
      expect(await runs(orgA)).toHaveLength(8);
    });

    it('zaległe (D-248): jeden rytm na osobę - nowa zaległość czeka na kolejny mail osoby (bez osobnego maila), w nim razem ze starszą', async () => {
      await enable(orgA, { OVERDUE_TRAINING: {} });
      await reactions.runForOrganization(orgA.id, NOW);
      expect(mailsTo('a-e5')).toHaveLength(1);
      expect(await markers(orgA)).toEqual([['OVERDUE_TRAINING', 'a-e5', 'digest:2030-06-10']]);
      // Nowe przypisanie e5 z terminem 12.06 (pierwsze dni po terminie - jednorazowe OVERDUE z D-233, nie reakcja).
      await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.courseAssignment.create({ data: { organizationId: orgA.id, userId: orgA.users.e5, courseId: courseRepeat, mandatory: true, dueDate: dueEndOfDayAgo(-2) } }),
      );
      // Dni 3 i 4: nowa zaległość ma 1-2 dni, starsza - mail osoby był 3-4 dni temu: nic.
      await reactions.runForOrganization(orgA.id, later(3));
      await reactions.runForOrganization(orgA.id, later(4));
      expect(mailsTo('a-e5')).toHaveLength(1);
      // Dzień 7: jeden mail z obydwoma kursami (nowa zaległość ma 5 dni - za wcześnie na własny tydzień, ale idzie z rytmem osoby).
      sent.length = 0;
      await reactions.runForOrganization(orgA.id, later(7));
      expect(mailsTo('a-e5')).toHaveLength(1);
      expect((mailsTo('a-e5')[0] as unknown as { templateData: { courses: unknown[] } }).templateData.courses).toHaveLength(2);
      // Kolejny bieg tego samego dnia - bez maila (znacznik dnia).
      await reactions.runForOrganization(orgA.id, new Date(later(7).getTime() + 3_600_000));
      expect(mailsTo('a-e5')).toHaveLength(1);
    });

    it('zaległe (D-248): dwa równoległe biegi tego samego dnia - jeden mail i jeden znacznik osoby', async () => {
      await enable(orgA, { OVERDUE_TRAINING: {} });
      const results = await Promise.allSettled([reactions.runForOrganization(orgA.id, NOW), reactions.runForOrganization(orgA.id, NOW)]);
      expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled']);
      expect(mailsTo('a-e5')).toHaveLength(1);
      expect(await markers(orgA)).toEqual([['OVERDUE_TRAINING', 'a-e5', 'digest:2030-06-10']]);
      expect(await runs(orgA)).toHaveLength(1);
    });

    it('dzienny mail adminów (D-248): przypisanie z biegu o 17:15 wchodzi do maila tego samego dnia', async () => {
      await enable(orgA, { REPEAT_CLICK: { courseId: courseRepeat } });
      await reactions.runForOrganization(orgA.id, lastRunOf(0));
      expect(await assignedLabels(orgA, courseRepeat)).toEqual(['a-e2']);
      expect(sent.map((mail) => mail.templateName)).toEqual(['risk-group-reaction-admin']);
      expect(await markers(orgA)).toEqual([]);
    });

    it('dzienny mail adminów (D-248): wyniki osobowe wyłączone przed 17:15 - znaczniki usunięte bez maila', async () => {
      await enable(orgA, { REPEAT_CLICK: { courseId: courseRepeat } });
      await reactions.runForOrganization(orgA.id, NOW);
      expect(await markers(orgA)).toHaveLength(1);
      await setPersonalResults(orgA, false);
      await reactions.runForOrganization(orgA.id, lastRunOf(0));
      expect(await markers(orgA)).toEqual([]);
      expect(sent).toEqual([]);
    });

    it('zaległe: przejściowe odrzucenie maila zwalnia zajęcie (kolejny bieg ponawia)', async () => {
      await enable(orgA, { OVERDUE_TRAINING: {} });
      nextResult = { status: 'REJECTED', code: 'HTTP_429' } as MailResult;
      const failed = await reactions.runForOrganization(orgA.id, NOW);
      expect(failed.aborted).toBe(true);
      expect(await runs(orgA)).toEqual([]);
      nextResult = { status: 'SENT' };
      await reactions.runForOrganization(orgA.id, NOW);
      expect(await runs(orgA)).toHaveLength(1);
      expect(mailsTo('a-e5')).toHaveLength(2);
    });

    it('zaległe (D-248): przejściowe odrzucenie zbiorczego maila zwalnia zajęcia WSZYSTKICH jego przypisań; kolejny bieg - jeden mail z obydwoma', async () => {
      await enable(orgA, { OVERDUE_TRAINING: {} });
      await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.courseAssignment.create({ data: { organizationId: orgA.id, userId: orgA.users.e5, courseId: courseRepeat, mandatory: true, dueDate: dueEndOfDayAgo(10) } }),
      );
      nextResult = { status: 'REJECTED', code: 'HTTP_429' } as MailResult;
      expect(await reactions.runForOrganization(orgA.id, NOW)).toMatchObject({ aborted: true, reminders: 0, failed: 1 });
      expect(await runs(orgA)).toEqual([]);
      nextResult = { status: 'SENT' };
      sent.length = 0;
      expect(await reactions.runForOrganization(orgA.id, NOW)).toMatchObject({ reminders: 1 });
      expect(await runs(orgA)).toHaveLength(2);
      expect(mailsTo('a-e5')).toHaveLength(1);
      expect((mailsTo('a-e5')[0] as unknown as { templateData: { courses: unknown[] } }).templateData.courses).toHaveLength(2);
    });

    it('zaległe: wyjątek z wysyłki - jak przejściowe odrzucenie (zajęcie zwolnione, bieg przerwany)', async () => {
      await enable(orgA, { OVERDUE_TRAINING: {} });
      // Jednorazowo zamiast atrapy z beforeAll (kolejne wywołania - znowu atrapa).
      jest.spyOn(app.get(EmailService), 'send').mockRejectedValueOnce(new Error('awaria klienta'));
      const failed = await reactions.runForOrganization(orgA.id, NOW);
      expect(failed).toMatchObject({ aborted: true, reminders: 0, failed: 1 });
      expect(await runs(orgA)).toEqual([]);
      await reactions.runForOrganization(orgA.id, NOW);
      expect(await runs(orgA)).toHaveLength(1);
      expect(mailsTo('a-e5')).toHaveLength(1);
    });

    it('ustawienie zmienione w trakcie biegu: sprawdzenie w transakcji osoby - bez przypisania i bez zajęcia', async () => {
      await enable(orgA, { FIRST_CLICK: { courseId: courseFirst } });
      const original = tenantPrisma.runInOrgContext.bind(tenantPrisma) as TenantPrismaService['runInOrgContext'];
      let calls = 0;
      // Wywołania w biegu organizacji: 1 retencja, 2 ustawienia, 3 fakty grup, 4 zajęcia, potem transakcje osób. Po wczytaniu faktów
      // (3) zmieniamy stan tak, jakby administrator zrobił to w trakcie biegu.
      const duringRun = (change: () => Promise<unknown>) =>
        jest.spyOn(tenantPrisma, 'runInOrgContext').mockImplementation((async (...args: unknown[]) => {
          const value = await (original as unknown as (...a: unknown[]) => Promise<unknown>)(...args);
          calls += 1;
          if (calls === 3) await change();
          return value;
        }) as never);
      const spy = duringRun(() =>
        original(orgA.id, (tx) => tx.phishingResultSettings.update({ where: { organizationId: orgA.id }, data: { personalResultsEnabled: false, justification: null } })),
      );
      try {
        const result = await reactions.runForOrganization(orgA.id, NOW);
        expect(result.assigned).toBe(0);
      } finally {
        spy.mockRestore();
      }
      expect(await assignmentsOf(orgA, courseFirst)).toEqual([]);
      expect(await runs(orgA)).toEqual([]);

      // Flaga z powrotem, ale kurs zmieniony w trakcie biegu - to samo (stary kurs nie trafia do nikogo).
      await setPersonalResults(orgA, true);
      calls = 0;
      const spy2 = duringRun(() =>
        original(orgA.id, (tx) => tx.riskGroupReactionSetting.updateMany({ where: { organizationId: orgA.id, group: 'FIRST_CLICK' }, data: { courseId: courseRepeat } })),
      );
      try {
        await reactions.runForOrganization(orgA.id, NOW);
      } finally {
        spy2.mockRestore();
      }
      expect(await assignmentsOf(orgA, courseFirst)).toEqual([]);
      expect(await runs(orgA)).toEqual([]);
      // Kolejny bieg - już z nowym kursem.
      await reactions.runForOrganization(orgA.id, NOW);
      expect(await assignedLabels(orgA, courseRepeat)).toEqual(['a-e1']);
    });

    it('kliknięcie obsłużone jako powtórne nie wraca jako pierwsze, gdy starsza kampania wypadnie z okna 180 dni', async () => {
      await enable(orgA, { FIRST_CLICK: { courseId: courseFirst }, REPEAT_CLICK: { courseId: courseRepeat } });
      // e6: X (K2) wysłana 185 dni przed NOW, Y (K3) - 80 dni przed NOW.
      await addClick(orgA, 'K2', 'a-e6', ago(185));
      await addClick(orgA, 'K3', 'a-e6', ago(80));
      try {
        // 10 dni przed NOW obie kampanie są w oknie - e6 w powtórnych, klucz Y.
        await reactions.runForOrganization(orgA.id, ago(10));
        expect(await assignedLabels(orgA, courseRepeat)).toContain('a-e6');
        // Dziś X jest poza oknem - e6 w grupie pierwszego kliknięcia z tym samym kluczem Y: bez reakcji.
        await reactions.runForOrganization(orgA.id, NOW);
        expect(await assignedLabels(orgA, courseFirst)).not.toContain('a-e6');
        const e6Runs = (await runs(orgA)).filter((row) => row.userId === orgA.users['a-e6']);
        expect(e6Runs.map((row) => [row.group, row.eventKey])).toEqual([['REPEAT_CLICK', orgA.campaigns.K3]]);
      } finally {
        await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
          tx.phishingCampaignRecipient.deleteMany({ where: { organizationId: orgA.id, campaignId: { in: [orgA.campaigns.K2, orgA.campaigns.K3] } } }),
        );
      }
    });

    it('retencja: zajęcia kliknięć starsze niż 180 dni usuwane (bez ponownej reakcji), młodsze i inne grupy zostają', async () => {
      await enable(orgA, { FIRST_CLICK: { courseId: courseFirst } });
      // e6 kliknął K2 wysłaną 185 dni temu; zajęcie z 181 dni temu (po kliknięciu) - poza oknem.
      await addClick(orgA, 'K2', 'a-e6', ago(185));
      await insertRun(orgA, 'a-e6', 'FIRST_CLICK', orgA.campaigns.K2, ago(181));
      await insertRun(orgA, 'a-e6', 'REPEAT_CLICK', 'mlodsze', ago(100));
      await insertRun(orgA, 'a-e6', 'NEW_EMPLOYEES', orgA.pathId, ago(400));
      try {
        const result = await reactions.runForOrganization(orgA.id, NOW);
        expect(result.purged).toBe(1);
        const left = (await runs(orgA)).filter((row) => row.userId === orgA.users['a-e6']).map((row) => row.group);
        expect(left.sort()).toEqual(['NEW_EMPLOYEES', 'REPEAT_CLICK']);
        // Kliknięcie spoza okna nie czyni e6 członkiem grupy - bez ponownej reakcji.
        expect(await assignedLabels(orgA, courseFirst)).toEqual(['a-e1']);
        await reactions.runForOrganization(orgA.id, later(1));
        expect(await assignedLabels(orgA, courseFirst)).toEqual(['a-e1']);
      } finally {
        await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.phishingCampaignRecipient.deleteMany({ where: { organizationId: orgA.id, campaignId: orgA.campaigns.K2 } }));
      }
    });

    it('limit akcji na bieg: reszta w kolejnych biegach bez duplikatów; przypomnienia dostają tylko pozostały budżet', async () => {
      await enable(orgA, { FIRST_CLICK: { courseId: courseFirst }, REPEAT_CLICK: { courseId: courseRepeat }, OVERDUE_TRAINING: {} });
      reactions.maxActionsPerOrganizationRun = 1;
      await reactions.runForOrganization(orgA.id, NOW);
      expect(await assignedLabels(orgA, courseFirst)).toEqual(['a-e1']);
      expect(await assignmentsOf(orgA, courseRepeat)).toEqual([]);
      expect(mailsTo('a-e5')).toEqual([]);
      expect(await runs(orgA)).toHaveLength(1);

      // Budżet 2: powtórne kliknięcie (1) + przypomnienie (1); pierwsze kliknięcie już obsłużone - nie zużywa budżetu.
      reactions.maxActionsPerOrganizationRun = 2;
      await reactions.runForOrganization(orgA.id, NOW);
      expect(await assignedLabels(orgA, courseRepeat)).toEqual(['a-e2']);
      expect(mailsTo('a-e5')).toHaveLength(1);

      reactions.maxActionsPerOrganizationRun = 500;
      await reactions.runForOrganization(orgA.id, NOW);
      expect(await assignmentsOf(orgA, courseFirst)).toHaveLength(1);
      expect(await assignmentsOf(orgA, courseRepeat)).toHaveLength(1);
      expect(mailsTo('a-e5')).toHaveLength(1);
      expect(await runs(orgA)).toHaveLength(3);
    });

    it('trwa inne przypisanie w organizacji (blokada przypisań): organizacja odłożona, bez przypisań i zajęć kliknięć; przypomnienia idą', async () => {
      await enable(orgA, { FIRST_CLICK: { courseId: courseFirst }, REPEAT_CLICK: { courseId: courseRepeat }, OVERDUE_TRAINING: {} });
      let acquired!: () => void;
      let release!: () => void;
      const ready = new Promise<void>((resolve) => (acquired = resolve));
      const held = new Promise<void>((resolve) => (release = resolve));
      // Osobna, otwarta transakcja trzyma blokadę przypisań organizacji A (jak ręczne przypisanie w toku).
      const holder = prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`course-assign:${orgA.id}`}))`;
          acquired();
          await held;
        },
        { maxWait: 10_000, timeout: 60_000 },
      );
      await ready;
      try {
        const result = await reactions.runForOrganization(orgA.id, NOW);
        expect(result.deferred).toBe(true);
        expect(result.assigned).toBe(0);
        expect(await assignmentsOf(orgA, courseFirst)).toEqual([]);
        expect(await assignmentsOf(orgA, courseRepeat)).toEqual([]);
        expect((await runs(orgA)).map((row) => row.group)).toEqual(['OVERDUE_TRAINING']);
        expect(mailsTo('a-e5')).toHaveLength(1);
        expect(sent.filter((mail) => mail.templateName === 'risk-group-reaction-admin')).toEqual([]);
      } finally {
        release();
        await holder;
      }
      // Po zwolnieniu blokady kolejny bieg dokańcza.
      await reactions.runForOrganization(orgA.id, NOW);
      expect(await assignedLabels(orgA, courseFirst)).toEqual(['a-e1']);
      expect(await assignedLabels(orgA, courseRepeat)).toEqual(['a-e2']);
    });

    it('nowi pracownicy: ścieżka raz na osobę (przypisanie kursów ścieżki + zapis ścieżki); B nietknięta', async () => {
      await enable(orgA, { NEW_EMPLOYEES: { pathId: orgA.pathId } });
      await reactions.runForOrganization(orgA.id, NOW);
      await reactions.runForOrganization(orgA.id, later(1));
      expect(await assignedLabels(orgA, coursePath)).toEqual(['a-e4']);
      const [assignment] = await assignmentsOf(orgA, coursePath);
      expect(assignment).toMatchObject({ mandatory: true, source: 'AUTO_NEW_EMPLOYEES' });
      expect(assignment.dueDate?.toISOString()).toBe('2030-06-20T21:59:59.999Z');
      const enrollments = await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.learningPathEnrollment.findMany({ where: { organizationId: orgA.id } }));
      expect(enrollments.map((row) => label(orgA, row.userId))).toEqual(['a-e4']);
      expect(await runs(orgA)).toHaveLength(1);
      expect(sent).toEqual([]);
      expect(await assignmentsOf(orgB, coursePath)).toEqual([]);
    });

    it('usunięty kurs albo ścieżka: cel wyzerowany (SET NULL), GET prosi o ponowny wybór, job nic nie robi, karta bez znacznika', async () => {
      const tempCourse = await createCourse('Kurs do usunięcia');
      const tempPath = await tenantPrisma.runInOrgContext(orgA.id, async (tx) => {
        const path = await tx.learningPath.create({ data: { organizationId: orgA.id, name: 'Ścieżka do usunięcia' } });
        await tx.learningPathCourse.create({ data: { organizationId: orgA.id, pathId: path.id, courseId: coursePath, position: 0, dueInDays: 5 } });
        return path.id;
      });
      await put(orgA.adminToken, [
        { group: 'FIRST_CLICK', enabled: true, courseId: tempCourse },
        { group: 'NEW_EMPLOYEES', enabled: true, pathId: tempPath },
      ]).expect(200);

      await prisma.course.delete({ where: { id: tempCourse } });
      await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.learningPath.deleteMany({ where: { organizationId: orgA.id, id: tempPath } }));

      const { body } = await get(orgA.adminToken, '/dashboard/risk-groups/reactions').expect(200);
      expect(body.groups.find((group: { group: string }) => group.group === 'FIRST_CLICK')).toMatchObject({ enabled: true, courseId: null, needsTarget: true });
      expect(body.groups.find((group: { group: string }) => group.group === 'NEW_EMPLOYEES')).toMatchObject({ enabled: true, pathId: null, needsTarget: true });
      expect((await get(orgA.adminToken, '/dashboard/insights?days=30').expect(200)).body.riskGroupReactions).toEqual([]);

      await reactions.runForOrganization(orgA.id, NOW);
      expect(await runs(orgA)).toEqual([]);
      expect(await assignmentsOf(orgA, coursePath)).toEqual([]);
    });
  });
});
