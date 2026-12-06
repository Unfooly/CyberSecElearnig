import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TrainingRemindersService } from '../src/courses/reminders/training-reminders.service';
import { EmailService } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { seedOrgAdmin } = require('../prisma/seed-org-admin.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { seedDemoOrg, plannedPeople, CONFIRM_VALUE, SEED_AUTHOR, PEOPLE, CAMPAIGNS } = require('../prisma/seed-demo-org.js');

// Seed przykładowych pracowników (D-269): dane wyłącznie w organizacji administratora, druga organizacja nietknięta (Zasada nr 1),
// zero maili do fikcyjnych adresów, wspólne hasło działa, ponowny bieg niczego nie dubluje, --remove usuwa tylko swoje.
describe('seed-demo-org (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  const suffix = Date.now();
  const ORG_SUFFIX = 'seed-demo-org-e2e.test';
  const domainA = `demo-a-${suffix}.example.test`;
  const domainB = `demo-b-${suffix}.example.test`;
  const adminA = `admin@${domainA}`;
  const adminB = `admin@${domainB}`;
  const PASSWORD = 'DemoHaslo123x';
  // Środek dnia roboczego w Warszawie (10:15) - okno wysyłki przypomnień (D-233).
  const NOW = new Date(Date.UTC(2030, 5, 10, 8, 15));
  const courseIds: string[] = [];
  let orgA: string;
  let orgB: string;

  const countIn = (organizationId: string) =>
    tenantPrisma.runInOrgContext(organizationId, async (tx) => ({
      users: await tx.user.count({ where: { organizationId } }),
      assignments: await tx.courseAssignment.count({ where: { organizationId } }),
      campaigns: await tx.phishingCampaign.count({ where: { organizationId } }),
      paths: await tx.learningPath.count({ where: { organizationId } }),
      reports: await tx.threatReport.count({ where: { organizationId } }),
    }));

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);

    for (const title of ['Poczta', 'Hasła', 'Łańcuszek', 'Sieć']) {
      const contentBlocks = [
        { id: 'b-start', type: 'NARRATIVE', title: 'Start' },
        { id: 'b-srodek', type: 'NARRATIVE', title: 'Środek' },
        { id: 'b-koniec', type: 'NARRATIVE', title: 'Koniec' },
      ];
      const course = await prisma.course.create({ data: { title: `${title} ${suffix}`, category: 'GENERAL_AWARENESS', durationMinutes: 10, contentBlocks } });
      await prisma.courseVersion.create({
        data: { courseId: course.id, version: 1, schemaVersion: 1, contentHash: `seed-demo-${suffix}-${title}`, contentBlocks, blockCount: contentBlocks.length },
      });
      courseIds.push(course.id);
    }
    orgA = (await seedOrgAdmin(prisma, { email: adminA, organizationName: `Aries A ${suffix} ${ORG_SUFFIX}` }, {})).organizationId;
    orgB = (await seedOrgAdmin(prisma, { email: adminB, organizationName: `Inna B ${suffix} ${ORG_SUFFIX}` }, {})).organizationId;
  });

  beforeEach(() => {
    (app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> }).storage?.clear();
  });

  afterAll(async () => {
    // Najpierw organizacje (kaskada przypisań), potem kursy (RESTRICT) - CLAUDE.md, silnik szkoleń pkt 5.
    await prisma.organization.deleteMany({ where: { name: { endsWith: ORG_SUFFIX } } });
    await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
    await app.close();
  });

  it('odmawia na NODE_ENV=production bez potwierdzenia środowiska testowego', async () => {
    await expect(seedDemoOrg(prisma, { adminEmail: adminA, mode: 'plan' }, { NODE_ENV: 'production' })).rejects.toThrow(/SEED_CONFIRM_TEST_ENVIRONMENT/);
    await expect(seedDemoOrg(prisma, { adminEmail: adminA, mode: 'plan' }, { NODE_ENV: 'production', SEED_CONFIRM_TEST_ENVIRONMENT: CONFIRM_VALUE })).resolves.toMatchObject({
      mode: 'plan',
    });
  });

  it('odmawia dla konta, które nie jest administratorem organizacji', async () => {
    await expect(seedDemoOrg(prisma, { adminEmail: `nikt@${domainA}`, mode: 'plan' }, {})).rejects.toThrow(/ORG_ADMIN/);
  });

  it('odmawia: pracownik zamiast administratora, organizacja niezweryfikowana, prawdziwi ludzie w działach, zajęty adres, krótkie hasło', async () => {
    const domainC = `demo-c-${suffix}.example.test`;
    const adminC = `admin@${domainC}`;
    const orgC = (await seedOrgAdmin(prisma, { email: adminC, organizationName: `Odmowy C ${suffix} ${ORG_SUFFIX}` }, {})).organizationId;
    const create = (adminEmail: string, password = PASSWORD) => seedDemoOrg(prisma, { adminEmail, mode: 'create', password, now: NOW }, {});

    // Pracownik (nie ORG_ADMIN) jako konto wskazujące organizację.
    await tenantPrisma.runInOrgContext(orgC, (tx) =>
      tx.user.create({ data: { organizationId: orgC, email: `pracownik@${domainC}`, passwordHash: 'x', role: 'EMPLOYEE', status: 'ACTIVE' } }),
    );
    await expect(create(`pracownik@${domainC}`)).rejects.toThrow(/ORG_ADMIN/);

    // Za krótkie hasło - nic nie powstaje.
    await expect(create(adminC, 'krotkie1')).rejects.toThrow(/12 znaków/);

    // Adres przykładowy zajęty w innej organizacji (B) - odmowa przed jakimkolwiek zapisem.
    const [first] = plannedPeople({ organizationId: orgC, domain: domainC });
    const taken = await tenantPrisma.runInOrgContext(orgB, (tx) =>
      tx.user.create({ data: { organizationId: orgB, email: first.email, passwordHash: 'x' }, select: { id: true } }),
    );
    await expect(create(adminC)).rejects.toThrow(/zajęta w innej organizacji/);
    await tenantPrisma.runInOrgContext(orgB, (tx) => tx.user.delete({ where: { id: taken.id } }));

    // Prawdziwa osoba w dziale „IT” - menedżer przykładowy widziałby jej wyniki.
    await tenantPrisma.runInOrgContext(orgC, async (tx) => {
      const it = await tx.department.create({ data: { organizationId: orgC, name: 'IT' } });
      await tx.user.update({ where: { email: `pracownik@${domainC}` }, data: { departmentId: it.id } });
    });
    await expect(create(adminC)).rejects.toThrow(/prawdziwe konta/);
    expect((await countIn(orgC)).users).toBe(2);

    // Organizacja niezweryfikowana (PENDING) - odmowa.
    await prisma.organization.update({ where: { id: orgC }, data: { status: 'PENDING_DOMAIN_VERIFICATION' } });
    await expect(seedDemoOrg(prisma, { adminEmail: adminC, mode: 'plan' }, {})).rejects.toThrow(/ACTIVE/);
  });

  it('plan niczego nie zapisuje', async () => {
    const before = await countIn(orgA);
    const plan = await seedDemoOrg(prisma, { adminEmail: adminA, mode: 'plan' }, {});
    expect(plan).toMatchObject({ people: PEOPLE.length, existing: 0 });
    expect(await countIn(orgA)).toEqual(before);
  });

  it('tworzy dane tylko w organizacji administratora; B nietknięta; adresy w domenie A; wynik bez hasła', async () => {
    const beforeB = await countIn(orgB);
    const result = await seedDemoOrg(prisma, { adminEmail: adminA, mode: 'create', password: PASSWORD, now: NOW }, {});

    expect(result).toMatchObject({ users: PEOPLE.length, reports: 5 });
    expect(result.completed).toBeGreaterThan(0);
    expect(result.inProgress).toBeGreaterThan(0);
    expect(result.overdue).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toContain(PASSWORD);

    const counts = await countIn(orgA);
    expect(counts.users).toBe(PEOPLE.length + 1);
    expect(counts.campaigns).toBe(CAMPAIGNS.length);
    expect(counts.paths).toBe(2);
    expect(counts.assignments).toBe(result.assignments);
    expect(await countIn(orgB)).toEqual(beforeB);

    const users = await tenantPrisma.runInOrgContext(orgA, (tx) =>
      tx.user.findMany({ where: { organizationId: orgA, email: { not: adminA } }, select: { email: true, role: true, departmentId: true, emailVerifiedAt: true } }),
    );
    expect(users.every((user) => user.email.endsWith(`@${domainA}`) && /\.[0-9a-f]{4}@/.test(user.email))).toBe(true);
    expect(users.every((user) => user.departmentId && user.emailVerifiedAt)).toBe(true);
    expect(users.filter((user) => user.role === 'DEPARTMENT_MANAGER')).toHaveLength(6);

    // Kampanie: zakończone, odbiorcy z wynikami, bez linków śledzących.
    const recipients = await tenantPrisma.runInOrgContext(orgA, (tx) => tx.phishingCampaignRecipient.findMany({ where: { organizationId: orgA } }));
    expect(recipients).toHaveLength(PEOPLE.length * CAMPAIGNS.length);
    // Skrót tokenu wymagany przez CHECK; token nieznany nikomu (64 znaki hex sha256).
    expect(recipients.every((recipient) => recipient.sentAt && /^[0-9a-f]{64}$/.test(recipient.tokenHash ?? ''))).toBe(true);
    const campaigns = await tenantPrisma.runInOrgContext(orgA, (tx) => tx.phishingCampaign.findMany({ where: { organizationId: orgA }, select: { createdByEmail: true, status: true } }));
    expect(campaigns.every((campaign) => campaign.createdByEmail === SEED_AUTHOR && campaign.status === 'COMPLETED')).toBe(true);
    expect(recipients.some((recipient) => recipient.clickedAt)).toBe(true);
    expect(recipients.some((recipient) => recipient.reportedAt)).toBe(true);
  });

  it('zero maili do kont przykładowych: przypomnienia o terminach i powiadomienie o zgłoszeniach już „wysłane”', async () => {
    const send = jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);
    try {
      const result = await app.get(TrainingRemindersService).runForOrganization(orgA, NOW);
      expect(result.sent).toBe(0);
      const demoEmails = new Set(plannedPeople({ organizationId: orgA, domain: domainA }).map((person: { email: string }) => person.email));
      expect(send.mock.calls.filter(([options]) => demoEmails.has((options as { to: string }).to))).toHaveLength(0);
    } finally {
      send.mockRestore();
    }
    const unnotified = await tenantPrisma.runInOrgContext(orgA, (tx) => tx.threatReport.count({ where: { organizationId: orgA, notifiedAt: null } }));
    expect(unnotified).toBe(0);
  });

  it('wspólne hasło działa: pracownik loguje się i widzi swoje kursy', async () => {
    const [employee] = plannedPeople({ organizationId: orgA, domain: domainA }).filter((person: { role: string }) => person.role === 'EMPLOYEE');
    const login = await request(app.getHttpServer()).post('/auth/login').send({ email: employee.email, password: PASSWORD }).expect(200);
    const my = await request(app.getHttpServer()).get('/courses/my').set('Authorization', `Bearer ${login.body.accessToken}`).expect(200);
    expect(my.body.length).toBeGreaterThan(0);
  });

  it('ponowny bieg odmawia i niczego nie dubluje', async () => {
    const before = await countIn(orgA);
    await expect(seedDemoOrg(prisma, { adminEmail: adminA, mode: 'create', password: PASSWORD, now: NOW }, {})).rejects.toThrow(/już są/);
    expect(await countIn(orgA)).toEqual(before);
  });

  it('--reset-password: za krótkie hasło odmowa; stare hasło i stare sesje (refresh token) przestają działać, nowe hasło działa', async () => {
    const [employee] = plannedPeople({ organizationId: orgA, domain: domainA }).filter((person: { role: string }) => person.role === 'EMPLOYEE');
    const before = await request(app.getHttpServer()).post('/auth/login').send({ email: employee.email, password: PASSWORD }).expect(200);

    await expect(seedDemoOrg(prisma, { adminEmail: adminA, mode: 'reset-password', password: 'krotkie1' }, {})).rejects.toThrow(/12 znaków/);
    const result = await seedDemoOrg(prisma, { adminEmail: adminA, mode: 'reset-password', password: 'NoweDemoHaslo456x' }, {});
    expect(result.updated).toBe(PEOPLE.length);

    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: before.body.refreshToken }).expect(401);
    await request(app.getHttpServer()).post('/auth/login').send({ email: employee.email, password: PASSWORD }).expect(401);
    await request(app.getHttpServer()).post('/auth/login').send({ email: employee.email, password: 'NoweDemoHaslo456x' }).expect(200);
    // Administrator (prawdziwe konto) nietknięty - jego hasło nie zostało zmienione na wspólne.
    await request(app.getHttpServer()).post('/auth/login').send({ email: adminA, password: 'NoweDemoHaslo456x' }).expect(401);
  });

  it('--remove usuwa tylko dane przykładowe: administrator, organizacja B i ręcznie dodane dane zostają', async () => {
    // Dane „prawdziwe” w A: pracownik, ścieżka bez znacznika, kampania administratora o tej samej nazwie co przykładowa.
    const admin = await tenantPrisma.runInOrgContext(orgA, (tx) => tx.user.findFirstOrThrow({ where: { organizationId: orgA, email: adminA }, select: { id: true } }));
    await tenantPrisma.runInOrgContext(orgA, async (tx) => {
      await tx.user.create({ data: { organizationId: orgA, email: `prawdziwy@${domainA}`, passwordHash: 'x', firstName: 'Jan', lastName: 'Prawdziwy' } });
      await tx.learningPath.create({ data: { organizationId: orgA, name: 'Prawdziwa ścieżka', description: 'Ścieżka administratora' } });
      const template = await tx.phishingTemplate.findFirstOrThrow({ where: { organizationId: null } });
      await tx.phishingCampaign.create({
        data: {
          organizationId: orgA,
          name: CAMPAIGNS[0].name,
          status: 'COMPLETED',
          audienceType: 'ALL',
          templateName: template.name,
          subject: template.subject,
          bodyHtml: template.bodyHtml,
          lessonHtml: template.lessonHtml,
          senderName: template.senderName,
          senderLocalPart: template.senderLocalPart,
          windowStart: new Date(Date.UTC(2030, 0, 1)),
          windowEnd: new Date(Date.UTC(2030, 0, 2)),
          createdByUserId: admin.id,
          createdByEmail: adminA,
        },
      });
    });
    const beforeB = await countIn(orgB);
    const result = await seedDemoOrg(prisma, { adminEmail: adminA, mode: 'remove' }, {});
    expect(result).toMatchObject({ users: PEOPLE.length, campaigns: CAMPAIGNS.length, paths: 2 });

    const after = await countIn(orgA);
    expect(after).toMatchObject({ users: 2, assignments: 0, campaigns: 1, paths: 1 });
    // Zgłoszenia zostają (brak prawa DELETE na threat_reports), bez autora.
    const reports = await tenantPrisma.runInOrgContext(orgA, (tx) => tx.threatReport.findMany({ where: { organizationId: orgA }, select: { reporterUserId: true } }));
    expect(reports).toHaveLength(5);
    expect(reports.every((report) => report.reporterUserId === null)).toBe(true);
    expect(await countIn(orgB)).toEqual(beforeB);
  });
});
