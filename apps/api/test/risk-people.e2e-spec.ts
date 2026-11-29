import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

const JUSTIFICATION = 'Wskazanie osób do dodatkowego szkolenia po wynikach symulacji.';

// Ryzyko pojedynczych osób (D-230): dane osobowe tylko przy włączonych wynikach osobowych, każdy odczyt w dzienniku wglądów,
// tylko ORG_ADMIN (rola z bazy), izolacja A/B.
describe('Ryzyko pojedynczych osób /dashboard/risk/people (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;

  const suffix = Date.now();
  const domainSuffix = 'risk-people-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;
  let courseId: string;

  interface Org {
    organizationId: string;
    adminToken: string;
    users: Record<string, string>;
    departmentId: string;
    campaignId: string;
  }
  let orgA: Org;
  let orgB: Org;
  let managerToken: string;
  let employeeToken: string;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);

    courseId = (
      await prisma.course.create({
        data: { title: `Ryzyko osób ${suffix}`, category: 'EMAIL_SECURITY', durationMinutes: 5, mandatory: true, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
      })
    ).id;

    orgA = await newOrg('a');
    orgB = await newOrg('b');

    // A: „klikacz” kliknął i wpisał dane w 1 z 1 symulacji; „uważny” zgłosił i ukończył szkolenie; „zaległy” ma szkolenie po terminie.
    await addUser(orgA, 'klikacz', 'EMPLOYEE', { firstName: 'Kamil', lastName: 'Klikacz' });
    await addUser(orgA, 'uwazny', 'EMPLOYEE', { firstName: 'Ula', lastName: 'Uważna' });
    await addUser(orgA, 'zalegly', 'EMPLOYEE', { firstName: 'Zenon', lastName: 'Zaległy' });
    orgA.campaignId = await createCampaign(orgA);
    await recipient(orgA, 'klikacz', { clicked: true, submitted: true });
    await recipient(orgA, 'uwazny', { reported: true });
    await assign(orgA, 'uwazny', 'COMPLETED');
    await assign(orgA, 'zalegly', 'NOT_STARTED', new Date(Date.now() - 3 * 24 * 3_600_000));

    // B: jedna osoba z kliknięciem.
    await addUser(orgB, 'bkliknal', 'EMPLOYEE', { firstName: 'Bartek', lastName: 'Bezpieczny' });
    orgB.campaignId = await createCampaign(orgB);
    await recipient(orgB, 'bkliknal', { clicked: true });

    managerToken = await login(orgA, 'manager', 'DEPARTMENT_MANAGER');
    employeeToken = await login(orgA, 'pracownik', 'EMPLOYEE');
  }, 90_000);

  afterAll(async () => {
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
    return { organizationId, adminToken: body.accessToken, users: {}, departmentId: department.id, campaignId: '' };
  }

  async function addUser(org: Org, label: string, role: 'EMPLOYEE' | 'DEPARTMENT_MANAGER' | 'ORG_ADMIN', names: { firstName?: string; lastName?: string } = {}) {
    const user = await tenantPrisma.runInOrgContext(org.organizationId, async (tx) =>
      tx.user.create({
        data: {
          organizationId: org.organizationId,
          email: email(label),
          passwordHash: await bcrypt.hash(DEFAULT_TEST_PASSWORD, 4),
          role,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
          departmentId: org.departmentId,
          ...names,
        },
      }),
    );
    org.users[label] = user.id;
  }

  async function login(org: Org, label: string, role: 'EMPLOYEE' | 'DEPARTMENT_MANAGER' | 'ORG_ADMIN'): Promise<string> {
    await addUser(org, label, role);
    const response = await request(app.getHttpServer()).post('/auth/login').send({ email: email(label), password: DEFAULT_TEST_PASSWORD }).expect(200);
    return response.body.accessToken as string;
  }

  async function createCampaign(org: Org): Promise<string> {
    const now = Date.now();
    const campaign = await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaign.create({
        data: {
          organizationId: org.organizationId,
          name: 'Kampania ryzyka',
          status: 'COMPLETED',
          audienceType: 'ALL',
          templateName: 'Kurier',
          subject: 'Paczka',
          bodyHtml: '<p><a href="{{trackingLink}}">x</a></p>',
          lessonHtml: '<p>l</p>',
          senderName: 'Kurier',
          senderLocalPart: 'kurier',
          windowStart: new Date(now - 3_600_000),
          windowEnd: new Date(now + 3_600_000),
          createdByEmail: email('a'),
        },
      }),
    );
    return campaign.id;
  }

  async function recipient(org: Org, label: string, state: { clicked?: boolean; submitted?: boolean; reported?: boolean }) {
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaignRecipient.create({
        data: {
          organizationId: org.organizationId,
          campaignId: org.campaignId,
          userId: org.users[label],
          departmentId: org.departmentId,
          departmentName: 'Dział',
          scheduledAt: new Date(Date.now() - 3_600_000),
          claimedAt: new Date(),
          tokenHash: `hash-${label}-${suffix}`,
          sentAt: new Date(),
          clickedAt: state.clicked ? new Date() : null,
          submittedAt: state.submitted ? new Date() : null,
          reportedAt: state.reported ? new Date() : null,
        },
      }),
    );
  }

  async function assign(org: Org, label: string, status: 'COMPLETED' | 'NOT_STARTED', dueDate: Date | null = null) {
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.courseAssignment.create({
        data: { organizationId: org.organizationId, userId: org.users[label], courseId, mandatory: true, status, dueDate, completedAt: status === 'COMPLETED' ? new Date() : null },
      }),
    );
  }

  const get = (token: string, path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);
  const enable = (org: Org) =>
    request(app.getHttpServer()).post('/phishing/results/settings/personal-results').set('Authorization', `Bearer ${org.adminToken}`).send({ enabled: true, justification: JUSTIFICATION });
  const auditRows = (org: Org) =>
    tenantPrisma.runInOrgContext(org.organizationId, (tx) => tx.phishingResultVisibilityAudit.findMany({ where: { organizationId: org.organizationId, filter: 'RISK_PEOPLE' } }));

  it('DOMYŚLNIE wyłączone wyniki osobowe: 403 PERSONAL_RESULTS_DISABLED, bez danych i bez wpisu w dzienniku', async () => {
    const response = await get(orgA.adminToken, '/dashboard/risk/people').expect(403);

    expect(response.body.code).toBe('PERSONAL_RESULTS_DISABLED');
    expect(JSON.stringify(response.body)).not.toMatch(/Klikacz|@/);
    expect(await auditRows(orgA)).toEqual([]);
  });

  it('po włączeniu: osoby od najwyższego ryzyka z powodami; każdy odczyt zostawia wpis VIEWED z liczbą osób', async () => {
    await enable(orgA).expect(200);

    const response = await get(orgA.adminToken, '/dashboard/risk/people').expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    const names = response.body.people.map((person: { name: string }) => person.name);
    // klikacz: phishing 1,5 × 100 + 1,5 × 100 => 100; zaległy: szkolenie 100 × (1 + 0,5) / 1 => 100 (obcięte); uważna: 0.
    expect(names.slice(0, 2).sort()).toEqual(['Kamil Klikacz', 'Zenon Zaległy']);
    expect(names[names.length - 1]).toBe('Ula Uważna');
    const klikacz = response.body.people.find((person: { name: string }) => person.name === 'Kamil Klikacz');
    // E-mail tylko zamiast brakującego imienia i nazwiska (minimalizacja).
    expect(klikacz).toMatchObject({ email: null, score: 100, level: 'HIGH', phishingScore: 100, trainingScore: null, simulations: { delivered: 1, clicked: 1, submitted: 1, reported: 0 } });
    expect(klikacz.drivers.map((driver: { code: string }) => driver.code)).toEqual(['SUBMITS', 'CLICKS', 'LOW_REPORTING']);
    expect(response.body).toMatchObject({ totalScored: 3, limit: 50, phishingWindowDays: 90 });

    const audit = await auditRows(orgA);
    expect(audit).toEqual([expect.objectContaining({ action: 'VIEWED', campaignId: null, rowCount: 3, actorEmail: email('a') })]);
  });

  it('izolacja tenantów: B (z własną flagą) widzi tylko swoje osoby, nic z A', async () => {
    await enable(orgB).expect(200);

    const response = await get(orgB.adminToken, '/dashboard/risk/people').expect(200);

    expect(response.body.people.map((person: { name: string }) => person.name)).toEqual(['Bartek Bezpieczny']);
    const body = JSON.stringify(response.body);
    expect(body).not.toMatch(/Klikacz|Uważna|Zaległy/);
    for (const label of ['klikacz', 'uwazny', 'zalegly', 'a']) expect(body).not.toContain(email(label));
  });

  it('tylko ORG_ADMIN: manager działu i pracownik 403 także przy włączonej fladze, bez wpisów w dzienniku', async () => {
    const before = (await auditRows(orgA)).length;

    await get(managerToken, '/dashboard/risk/people').expect(403);
    await get(employeeToken, '/dashboard/risk/people').expect(403);

    expect(await auditRows(orgA)).toHaveLength(before);
  });

  it('wyłączenie flagi działa od razu na tym samym tokenie', async () => {
    await request(app.getHttpServer()).post('/phishing/results/settings/personal-results').set('Authorization', `Bearer ${orgA.adminToken}`).send({ enabled: false }).expect(200);

    const response = await get(orgA.adminToken, '/dashboard/risk/people').expect(403);
    expect(response.body.code).toBe('PERSONAL_RESULTS_DISABLED');
  });
});
