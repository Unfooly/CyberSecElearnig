import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { registerVerified } from './helpers/auth';

// Przypisywanie kursów przez ORG_ADMIN (D-232): /course-assignments. Izolacja A/B, role, odbiorcy (cała organizacja, działy, osoby),
// termin w przyszłości, istniejące przypisanie dostaje termin bez utraty postępu, ukończone bez zmian, cofnięcie.
describe('Przypisywanie kursów: /course-assignments (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domain = 'course-assignments-e2e-test.test';
  let courseId: string;

  interface Org {
    id: string;
    adminToken: string;
    employeeToken: string;
    managerToken: string;
    departmentId: string;
    users: Record<string, string>;
  }
  let orgA: Org;
  let orgB: Org;

  const future = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

  async function sign(payload: { sub: string; organizationId: string; role: string; email: string }) {
    return jwtService.signAsync(payload, { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' });
  }

  async function setupOrg(label: string): Promise<Org> {
    const adminEmail = `admin-${label}-${suffix}@${label}.${domain}`;
    await registerVerified(app, tenantPrisma, { email: adminEmail, password: 'SuperSecret123!' });
    const admin = await tenantPrisma.runAuthLookup({ email: adminEmail });
    const id = admin!.organizationId;
    return tenantPrisma.runInOrgContext(id, async (tx) => {
      const department = await tx.department.create({ data: { organizationId: id, name: `Księgowość ${label}` } });
      const add = (name: string, extra: Record<string, unknown> = {}) =>
        tx.user.create({
          data: {
            organizationId: id,
            email: `${name}-${label}-${suffix}@${label}.${domain}`,
            passwordHash: 'unused-in-tests',
            role: 'EMPLOYEE',
            status: 'ACTIVE',
            emailVerifiedAt: new Date(),
            lastName: name,
            ...extra,
          },
        });
      // Kierowniczka działu: też dostaje kursy, ale przypisywać nie może (B-192 pkt 2).
      const ksiegowa = await add('ksiegowa', { departmentId: department.id, role: 'DEPARTMENT_MANAGER' });
      const handlowiec = await add('handlowiec');
      const nowy = await add('nowy', { status: 'INVITED', emailVerifiedAt: null });
      const operator = await add('operator', { role: 'SUPER_ADMIN' });
      return {
        id,
        adminToken: await sign({ sub: admin!.id, organizationId: id, role: 'ORG_ADMIN', email: adminEmail }),
        employeeToken: await sign({ sub: handlowiec.id, organizationId: id, role: 'EMPLOYEE', email: handlowiec.email }),
        managerToken: await sign({ sub: ksiegowa.id, organizationId: id, role: 'DEPARTMENT_MANAGER', email: ksiegowa.email }),
        departmentId: department.id,
        users: { admin: admin!.id, ksiegowa: ksiegowa.id, handlowiec: handlowiec.id, nowy: nowy.id, operator: operator.id },
      };
    });
  }

  const assignmentsOf = (org: Org) =>
    tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.courseAssignment.findMany({ where: { organizationId: org.id, courseId, archivedAt: null }, orderBy: { userId: 'asc' } }),
    );

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jwtService = app.get(JwtService);
    configService = app.get(ConfigService);

    const course = await prisma.course.create({
      data: {
        title: `Przypisania Test ${suffix}`,
        category: 'GENERAL_AWARENESS',
        durationMinutes: 10,
        contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }],
      },
    });
    courseId = course.id;
    orgA = await setupOrg('org-a');
    orgB = await setupOrg('org-b');
  });

  // Globalny limit żądań (20/min na adres) i 10/min na POST - test wysyła więcej, więc licznik czyścimy przed każdym testem (jak users.e2e).
  beforeEach(() => {
    app.get<ThrottlerStorageService>(ThrottlerStorage).storage.clear();
  });

  afterEach(async () => {
    for (const org of [orgA, orgB]) {
      await tenantPrisma.runInOrgContext(org.id, (tx) => tx.courseAssignment.deleteMany({ where: { organizationId: org.id, courseId } }));
    }
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { name: { endsWith: domain } } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await app.close();
  });

  const post = (token: string, body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/course-assignments').set('Authorization', `Bearer ${token}`).send(body);

  it('cała organizacja: pracownicy aktywni i zaproszeni, bez operatora platformy; termin i obowiązek zapisane; tylko organizacja A', async () => {
    const dueDate = future(14);
    const response = await post(orgA.adminToken, { courseId, audience: 'ALL', mandatory: true, dueDate }).expect(200);
    expect(response.body).toEqual({ created: 4, updated: 0, skippedCompleted: 0 });

    const rows = await assignmentsOf(orgA);
    expect(rows.map((row) => row.userId).sort()).toEqual(
      [orgA.users.admin, orgA.users.ksiegowa, orgA.users.handlowiec, orgA.users.nowy].sort(),
    );
    expect(rows.every((row) => row.mandatory && row.dueDate?.toISOString() === dueDate && row.status === 'NOT_STARTED')).toBe(true);
    expect(await assignmentsOf(orgB)).toHaveLength(0);
  });

  it('dział: tylko jego członkowie; dział z innej organizacji => 400 i nic nie powstaje', async () => {
    await post(orgA.adminToken, { courseId, audience: 'DEPARTMENTS', departmentIds: [orgA.departmentId], mandatory: false }).expect(200);
    expect((await assignmentsOf(orgA)).map((row) => row.userId)).toEqual([orgA.users.ksiegowa]);

    await post(orgA.adminToken, { courseId, audience: 'DEPARTMENTS', departmentIds: [orgB.departmentId], mandatory: true }).expect(400);
    expect(await assignmentsOf(orgB)).toHaveLength(0);
  });

  it('osoby: pracownik z innej organizacji albo operator platformy => 400 (ten sam błąd), bez częściowego zapisu', async () => {
    for (const userIds of [[orgA.users.handlowiec, orgB.users.handlowiec], [orgA.users.operator]]) {
      const response = await post(orgA.adminToken, { courseId, audience: 'USERS', userIds, mandatory: true }).expect(400);
      expect(response.body.message).toBe('Nieprawidłowa lista odbiorców.');
    }
    expect(await assignmentsOf(orgA)).toHaveLength(0);
    expect(await assignmentsOf(orgB)).toHaveLength(0);
  });

  it('kurs zaczęty samodzielnie dostaje termin bez utraty postępu; ukończony dostaje tylko obowiązek', async () => {
    const completedAt = new Date();
    await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.courseAssignment.createMany({
        data: [
          { organizationId: orgA.id, userId: orgA.users.handlowiec, courseId, status: 'IN_PROGRESS', currentBlockIndex: 3, progress: { v: 2, blocks: {} } },
          { organizationId: orgA.id, userId: orgA.users.ksiegowa, courseId, status: 'COMPLETED', score: 90, completedAt },
        ],
      }),
    );
    const dueDate = future(7);
    const response = await post(orgA.adminToken, {
      courseId,
      audience: 'USERS',
      userIds: [orgA.users.handlowiec, orgA.users.ksiegowa, orgA.users.nowy],
      mandatory: true,
      dueDate,
    }).expect(200);
    expect(response.body).toEqual({ created: 1, updated: 1, skippedCompleted: 1 });

    const byUser = new Map((await assignmentsOf(orgA)).map((row) => [row.userId, row]));
    expect(byUser.get(orgA.users.handlowiec)).toMatchObject({ status: 'IN_PROGRESS', currentBlockIndex: 3, mandatory: true });
    expect(byUser.get(orgA.users.handlowiec)!.dueDate!.toISOString()).toBe(dueDate);
    // Ukończony dobrowolnie wlicza się do zgodności (obowiązek), ale bez terminu i bez zmiany wyniku.
    expect(byUser.get(orgA.users.ksiegowa)).toMatchObject({ status: 'COMPLETED', mandatory: true, dueDate: null, score: 90 });
  });

  it('ponowne przypisanie nie luzuje: obowiązek i wcześniejszy termin zostają, późniejszy termin nie przesuwa', async () => {
    const early = future(3);
    await post(orgA.adminToken, { courseId, audience: 'USERS', userIds: [orgA.users.handlowiec], mandatory: true, dueDate: early }).expect(200);

    await post(orgA.adminToken, { courseId, audience: 'ALL', mandatory: false }).expect(200);
    await post(orgA.adminToken, { courseId, audience: 'ALL', mandatory: false, dueDate: future(30) }).expect(200);

    const byUser = new Map((await assignmentsOf(orgA)).map((row) => [row.userId, row]));
    expect(byUser.get(orgA.users.handlowiec)).toMatchObject({ mandatory: true });
    expect(byUser.get(orgA.users.handlowiec)!.dueDate!.toISOString()).toBe(early);
    // Pozostali dostali przypisanie dobrowolne z terminem z drugiego żądania.
    expect(byUser.get(orgA.users.ksiegowa)).toMatchObject({ mandatory: false });
    expect(byUser.get(orgA.users.ksiegowa)!.dueDate).not.toBeNull();

    const sooner = future(2);
    await post(orgA.adminToken, { courseId, audience: 'ALL', mandatory: true, dueDate: sooner }).expect(200);
    const after = await assignmentsOf(orgA);
    expect(after.every((row) => row.mandatory && row.dueDate?.toISOString() === sooner)).toBe(true);
  });

  it('termin w przeszłości, za ponad 2 lata albo bez strefy => 400; niespójne listy odbiorców => 400', async () => {
    await post(orgA.adminToken, { courseId, audience: 'ALL', mandatory: true, dueDate: future(3).slice(0, 16) }).expect(400);
    await request(app.getHttpServer())
      .patch('/course-assignments/dowolne')
      .set('Authorization', `Bearer ${orgA.adminToken}`)
      .send({})
      .expect(400);
    await post(orgA.adminToken, { courseId, audience: 'ALL', mandatory: true, dueDate: new Date(Date.now() - 60_000).toISOString() }).expect(400);
    await post(orgA.adminToken, { courseId, audience: 'ALL', mandatory: true, dueDate: future(800) }).expect(400);
    await post(orgA.adminToken, { courseId, audience: 'ALL', userIds: [orgA.users.handlowiec], mandatory: true }).expect(400);
    await post(orgA.adminToken, { courseId, audience: 'USERS', mandatory: true }).expect(400);
    await post(orgA.adminToken, { courseId: 'nie-ma-takiego', audience: 'ALL', mandatory: true }).expect(404);
    expect(await assignmentsOf(orgA)).toHaveLength(0);
  });

  it('pracownik i kierownik działu nie przypisują, nie zmieniają ani nie czytają przypisań (403), wiersz bez zmian', async () => {
    await post(orgA.adminToken, { courseId, audience: 'USERS', userIds: [orgA.users.handlowiec], mandatory: true, dueDate: future(9) }).expect(200);
    const [row] = await assignmentsOf(orgA);
    const server = app.getHttpServer();
    for (const token of [orgA.employeeToken, orgA.managerToken]) {
      await post(token, { courseId, audience: 'ALL', mandatory: true }).expect(403);
      await request(server).get('/course-assignments/courses').set('Authorization', `Bearer ${token}`).expect(403);
      await request(server).get(`/course-assignments?courseId=${courseId}`).set('Authorization', `Bearer ${token}`).expect(403);
      await request(server).patch(`/course-assignments/${row.id}`).set('Authorization', `Bearer ${token}`).send({ dueDate: null }).expect(403);
      await request(server).delete(`/course-assignments/${row.id}`).set('Authorization', `Bearer ${token}`).expect(403);
    }
    expect(await assignmentsOf(orgA)).toEqual([row]);
  });

  it('cofnięcie kursu wybranego samodzielnie (bez obowiązku i terminu) => 409, kurs zostaje', async () => {
    const selfChosen = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.courseAssignment.create({ data: { organizationId: orgA.id, userId: orgA.users.handlowiec, courseId, mandatory: false } }),
    );
    await request(app.getHttpServer()).delete(`/course-assignments/${selfChosen.id}`).set('Authorization', `Bearer ${orgA.adminToken}`).expect(409);
    expect(await assignmentsOf(orgA)).toHaveLength(1);
  });

  it('lista i podsumowanie pokazują wyłącznie własną organizację', async () => {
    await post(orgA.adminToken, { courseId, audience: 'USERS', userIds: [orgA.users.handlowiec], mandatory: true, dueDate: future(3) }).expect(200);
    await post(orgB.adminToken, { courseId, audience: 'ALL', mandatory: true }).expect(200);

    const listA = await request(app.getHttpServer()).get(`/course-assignments?courseId=${courseId}`).set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
    expect(listA.body).toHaveLength(1);
    expect(listA.body[0]).toMatchObject({ userId: orgA.users.handlowiec, status: 'NOT_STARTED', mandatory: true, departmentName: null });

    const overviewA = await request(app.getHttpServer()).get('/course-assignments/courses').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
    expect(overviewA.body.find((row: { courseId: string }) => row.courseId === courseId)).toMatchObject({
      assigned: 1,
      mandatory: 1,
      completed: 0,
      overdue: 0,
    });

    // I odwrotnie: B widzi tylko swoje 4 osoby (admin, księgowa, handlowiec, zaproszony).
    const listB = await request(app.getHttpServer()).get(`/course-assignments?courseId=${courseId}`).set('Authorization', `Bearer ${orgB.adminToken}`).expect(200);
    expect(listB.body.map((item: { userId: string }) => item.userId).sort()).toEqual(
      [orgB.users.admin, orgB.users.ksiegowa, orgB.users.handlowiec, orgB.users.nowy].sort(),
    );
  });

  it('źródło przypisania (D-247): ADMIN z przypisania, automatyczne z kliknięć widoczne tylko przy włączonych wynikach imiennych', async () => {
    await post(orgA.adminToken, { courseId, audience: 'USERS', userIds: [orgA.users.handlowiec], mandatory: false }).expect(200);
    // Przypisania automatyczne wprost w bazie (tworzą je job reakcji i śledzenie kliknięć - osobne testy).
    await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.courseAssignment.createMany({
        data: [
          { organizationId: orgA.id, userId: orgA.users.ksiegowa, courseId, source: 'PHISHING_CLICK' },
          { organizationId: orgA.id, userId: orgA.users.nowy, courseId, source: 'AUTO_NEW_EMPLOYEES' },
          { organizationId: orgA.id, userId: orgA.users.admin, courseId },
        ],
      }),
    );
    // Zaostrzenie istniejącego przypisania (obowiązek, termin) nie zmienia jego źródła.
    await post(orgA.adminToken, { courseId, audience: 'USERS', userIds: [orgA.users.ksiegowa], mandatory: true, dueDate: future(5) }).expect(200);

    const setPersonalResults = (enabled: boolean) =>
      tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.phishingResultSettings.upsert({
          where: { organizationId: orgA.id },
          create: { organizationId: orgA.id, personalResultsEnabled: enabled, justification: enabled ? 'Uzasadnienie testowe źródła przypisań.' : null, changedByEmail: 'x@x.test' },
          update: { personalResultsEnabled: enabled, justification: enabled ? 'Uzasadnienie testowe źródła przypisań.' : null },
        }),
      );
    const sources = async () => {
      const { body } = await request(app.getHttpServer()).get(`/course-assignments?courseId=${courseId}`).set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
      return Object.fromEntries(body.map((row: { userId: string; source: string | null }) => [row.userId, row.source]));
    };
    try {
      // Brak wiersza ustawień = wyłączone (fail-closed): kliknięcie nieodróżnialne od nowego pracownika.
      expect(await sources()).toEqual({
        [orgA.users.handlowiec]: 'ADMIN',
        [orgA.users.ksiegowa]: 'AUTOMATIC',
        [orgA.users.nowy]: 'AUTOMATIC',
        [orgA.users.admin]: null,
      });
      await setPersonalResults(true);
      expect(await sources()).toMatchObject({ [orgA.users.ksiegowa]: 'PHISHING_CLICK', [orgA.users.nowy]: 'AUTO_NEW_EMPLOYEES' });
      // Izolacja: włączone wyniki w A nie odsłaniają źródeł w B (B bez ustawień = wyłączone) i B nie widzi przypisań A.
      await tenantPrisma.runInOrgContext(orgB.id, (tx) =>
        tx.courseAssignment.create({ data: { organizationId: orgB.id, userId: orgB.users.handlowiec, courseId, source: 'AUTO_CLICK' } }),
      );
      const listB = await request(app.getHttpServer()).get(`/course-assignments?courseId=${courseId}`).set('Authorization', `Bearer ${orgB.adminToken}`).expect(200);
      expect(listB.body.map((row: { userId: string; source: string | null }) => [row.userId, row.source])).toEqual([[orgB.users.handlowiec, 'AUTOMATIC']]);
      await setPersonalResults(false);
      expect(await sources()).toMatchObject({ [orgA.users.ksiegowa]: 'AUTOMATIC' });
    } finally {
      await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.phishingResultSettings.deleteMany({ where: { organizationId: orgA.id } }));
    }
  });

  it('podsumowanie liczy po terminie nieukończone przypisania z terminem w przeszłości', async () => {
    await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.courseAssignment.create({
        data: { organizationId: orgA.id, userId: orgA.users.handlowiec, courseId, mandatory: true, dueDate: new Date(Date.now() - 86_400_000) },
      }),
    );
    const overview = await request(app.getHttpServer()).get('/course-assignments/courses').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
    expect(overview.body.find((row: { courseId: string }) => row.courseId === courseId)).toMatchObject({ assigned: 1, overdue: 1 });
  });

  it('zmiana terminu i obowiązku; przypisanie z innej organizacji => 404; ukończone => 409', async () => {
    await post(orgA.adminToken, { courseId, audience: 'USERS', userIds: [orgA.users.handlowiec], mandatory: true }).expect(200);
    await post(orgB.adminToken, { courseId, audience: 'USERS', userIds: [orgB.users.handlowiec], mandatory: true }).expect(200);
    const [rowA] = await assignmentsOf(orgA);
    const [rowB] = await assignmentsOf(orgB);

    const dueDate = future(21);
    await request(app.getHttpServer())
      .patch(`/course-assignments/${rowA.id}`)
      .set('Authorization', `Bearer ${orgA.adminToken}`)
      .send({ dueDate, mandatory: false })
      .expect(200);
    const [updated] = await assignmentsOf(orgA);
    expect(updated.dueDate!.toISOString()).toBe(dueDate);
    expect(updated.mandatory).toBe(false);

    await request(app.getHttpServer()).patch(`/course-assignments/${rowB.id}`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ dueDate: null }).expect(404);
    await request(app.getHttpServer()).delete(`/course-assignments/${rowB.id}`).set('Authorization', `Bearer ${orgA.adminToken}`).expect(404);
    expect((await assignmentsOf(orgB))[0]).toMatchObject({ id: rowB.id, mandatory: true });

    await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.courseAssignment.update({ where: { id: rowA.id }, data: { status: 'COMPLETED', completedAt: new Date() } }));
    await request(app.getHttpServer()).patch(`/course-assignments/${rowA.id}`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ dueDate: null }).expect(409);
    await request(app.getHttpServer()).delete(`/course-assignments/${rowA.id}`).set('Authorization', `Bearer ${orgA.adminToken}`).expect(409);
  });

  it('cofnięcie: nierozpoczęte znika, rozpoczęte zostaje jako dobrowolne z postępem', async () => {
    await post(orgA.adminToken, {
      courseId,
      audience: 'USERS',
      userIds: [orgA.users.handlowiec, orgA.users.ksiegowa],
      mandatory: true,
      dueDate: future(5),
    }).expect(200);
    const byUser = new Map((await assignmentsOf(orgA)).map((row) => [row.userId, row]));
    const started = byUser.get(orgA.users.ksiegowa)!;
    await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.courseAssignment.update({ where: { id: started.id }, data: { status: 'IN_PROGRESS', currentBlockIndex: 2, progress: { v: 2, blocks: {} } } }),
    );

    const deleted = await request(app.getHttpServer())
      .delete(`/course-assignments/${byUser.get(orgA.users.handlowiec)!.id}`)
      .set('Authorization', `Bearer ${orgA.adminToken}`)
      .expect(200);
    expect(deleted.body).toEqual({ result: 'deleted' });
    const released = await request(app.getHttpServer()).delete(`/course-assignments/${started.id}`).set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
    expect(released.body).toEqual({ result: 'released' });

    const rows = await assignmentsOf(orgA);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: started.id, status: 'IN_PROGRESS', currentBlockIndex: 2, mandatory: false, dueDate: null });
  });
});
