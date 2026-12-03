import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { LearningPathsService } from '../src/courses/paths/learning-paths.service';
import { lockOrganizationAssignments } from '../src/courses/assignments/course-assignments.service';
import { registerVerified } from './helpers/auth';

// Ścieżki szkoleń (D-235): zapis, edycja, usunięcie, przypisanie (wszystkie kursy naraz, termin „+N dni” jako koniec dnia w strefie
// organizacji, zaostrzanie istniejących przypisań), walidacja, role i izolacja A/B.
describe('Ścieżki szkoleń: /learning-paths (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domain = 'learning-paths-e2e-test.test';
  const courseIds: string[] = [];

  interface Org {
    id: string;
    adminToken: string;
    employeeToken: string;
    departmentId: string;
    users: Record<string, string>;
  }
  let orgA: Org;
  let orgB: Org;

  async function setupOrg(label: string): Promise<Org> {
    const adminEmail = `admin-${label}-${suffix}@${label}.${domain}`;
    await registerVerified(app, tenantPrisma, { email: adminEmail, password: 'SuperSecret123!' });
    const admin = await tenantPrisma.runAuthLookup({ email: adminEmail });
    const id = admin!.organizationId;
    const sign = (sub: string, role: string, email: string) =>
      jwtService.signAsync({ sub, organizationId: id, role, email }, { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' });
    return tenantPrisma.runInOrgContext(id, async (tx) => {
      const department = await tx.department.create({ data: { organizationId: id, name: `Nowi ${label}` } });
      const add = (name: string, extra: Record<string, unknown> = {}) =>
        tx.user.create({
          data: { organizationId: id, email: `${name}-${label}-${suffix}@${label}.${domain}`, passwordHash: 'x', role: 'EMPLOYEE', status: 'ACTIVE', emailVerifiedAt: new Date(), ...extra },
        });
      const nowy = await add('nowy', { departmentId: department.id });
      const stary = await add('stary');
      return {
        id,
        adminToken: await sign(admin!.id, 'ORG_ADMIN', adminEmail),
        employeeToken: await sign(nowy.id, 'EMPLOYEE', nowy.email),
        departmentId: department.id,
        users: { nowy: nowy.id, stary: stary.id },
      };
    });
  }

  const api = () => request(app.getHttpServer());
  const body = (dueInDays: number[] = [7, 14]) => ({
    name: 'Onboarding',
    description: 'Pierwsze dni w firmie',
    courses: dueInDays.map((days, index) => ({ courseId: courseIds[index], dueInDays: days })),
  });
  const createPath = async (org: Org, payload = body()) =>
    (await api().post('/learning-paths').set('Authorization', `Bearer ${org.adminToken}`).send(payload).expect(201)).body.id as string;
  const assignmentsOf = (org: Org) =>
    tenantPrisma.runInOrgContext(org.id, (tx) => tx.courseAssignment.findMany({ where: { organizationId: org.id, courseId: { in: courseIds } } }));

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    // listen(0): test równoległych przypisań wysyła żądania naraz (CLAUDE.md, reguła 9).
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jwtService = app.get(JwtService);
    configService = app.get(ConfigService);

    for (const title of ['Poczta', 'Hasła', 'Łańcuszek']) {
      const course = await prisma.course.create({
        data: { title: `${title} ${suffix}`, category: 'GENERAL_AWARENESS', durationMinutes: 10, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
      });
      courseIds.push(course.id);
    }
    orgA = await setupOrg('org-a');
    orgB = await setupOrg('org-b');
  });

  beforeEach(() => {
    app.get<ThrottlerStorageService>(ThrottlerStorage).storage.clear();
  });

  afterEach(async () => {
    for (const org of [orgA, orgB]) {
      await tenantPrisma.runInOrgContext(org.id, async (tx) => {
        await tx.learningPathEnrollment.deleteMany({ where: { organizationId: org.id } });
        await tx.courseAssignment.deleteMany({ where: { organizationId: org.id, courseId: { in: courseIds } } });
        await tx.learningPath.deleteMany({ where: { organizationId: org.id } });
      });
    }
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { name: { endsWith: domain } } });
    await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
    await app.close();
  });

  it('zapis i lista: kursy w kolejności z terminami; organizacja B nie widzi ścieżki A', async () => {
    await createPath(orgA, body([7, 14, 21]));
    const listA = await api().get('/learning-paths').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
    expect(listA.body).toHaveLength(1);
    expect(listA.body[0]).toMatchObject({ name: 'Onboarding', description: 'Pierwsze dni w firmie' });
    expect(listA.body[0].courses.map((c: { courseId: string; dueInDays: number }) => [c.courseId, c.dueInDays])).toEqual([
      [courseIds[0], 7],
      [courseIds[1], 14],
      [courseIds[2], 21],
    ]);
    const listB = await api().get('/learning-paths').set('Authorization', `Bearer ${orgB.adminToken}`).expect(200);
    expect(listB.body).toEqual([]);
  });

  it('walidacja: pusty i powtórzony kurs, nieznany kurs, termin poza 1-365 => 400', async () => {
    const post = (payload: Record<string, unknown>) => api().post('/learning-paths').set('Authorization', `Bearer ${orgA.adminToken}`).send(payload);
    await post({ name: 'Pusta', courses: [] }).expect(400);
    await post({ name: 'Ułamek', courses: [{ courseId: courseIds[0], dueInDays: 7.5 }] }).expect(400);
    await post({ name: 'Obce pole', courses: [{ courseId: courseIds[0], dueInDays: 7, position: 3 }] }).expect(400);
    await post({ name: 'Za dużo', courses: Array.from({ length: 21 }, (_, i) => ({ courseId: `kurs-${i}`, dueInDays: 7 })) }).expect(400);
    await post({ name: 'Dubel', courses: [{ courseId: courseIds[0], dueInDays: 7 }, { courseId: courseIds[0], dueInDays: 9 }] }).expect(400);
    await post({ name: 'Nieznany', courses: [{ courseId: 'nie-ma-takiego', dueInDays: 7 }] }).expect(400);
    await post({ name: 'Za daleko', courses: [{ courseId: courseIds[0], dueInDays: 366 }] }).expect(400);
    await post({ name: 'Zero', courses: [{ courseId: courseIds[0], dueInDays: 0 }] }).expect(400);
    const list = await api().get('/learning-paths').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
    expect(list.body).toEqual([]);
  });

  it('edycja podmienia kursy; edycja, usunięcie i przypisanie cudzej ścieżki => 404', async () => {
    const pathId = await createPath(orgA);
    await api().put(`/learning-paths/${pathId}`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ ...body([30]), name: 'Odświeżenie' }).expect(200);
    const list = await api().get('/learning-paths').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
    expect(list.body[0]).toMatchObject({ name: 'Odświeżenie', courses: [{ courseId: courseIds[0], dueInDays: 30 }] });

    await api().put(`/learning-paths/${pathId}`).set('Authorization', `Bearer ${orgB.adminToken}`).send(body()).expect(404);
    await api().post(`/learning-paths/${pathId}/assign`).set('Authorization', `Bearer ${orgB.adminToken}`).send({ audience: 'ALL' }).expect(404);
    await api().delete(`/learning-paths/${pathId}`).set('Authorization', `Bearer ${orgB.adminToken}`).expect(404);
    expect(await assignmentsOf(orgB)).toHaveLength(0);
    await api().delete(`/learning-paths/${pathId}`).set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
  });

  it('przypisanie działowi: wszystkie kursy naraz, obowiązkowe, termin = koniec dnia N dni po dziś (Europe/Warsaw); poza działem nic', async () => {
    const pathId = await createPath(orgA, body([7, 14]));
    const now = new Date('2030-06-01T10:00:00Z'); // 12:00 w Warszawie
    const result = await app.get(LearningPathsService).assign(orgA.id, pathId, { audience: 'DEPARTMENTS', departmentIds: [orgA.departmentId] }, now);
    expect(result).toEqual({ courses: 2, people: 1, created: 2, updated: 0, skippedCompleted: 0, invalidatedCertificates: 0 });
    // Zapis ścieżki osoby (D-236) - migawka nazwy i kursów.
    const enrollments = await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.learningPathEnrollment.findMany({ where: { organizationId: orgA.id } }));
    expect(enrollments).toEqual([expect.objectContaining({ userId: orgA.users.nowy, pathId, pathName: 'Onboarding', courseIds: [courseIds[0], courseIds[1]] })]);

    const rows = await assignmentsOf(orgA);
    expect(rows.every((row) => row.userId === orgA.users.nowy && row.mandatory && row.status === 'NOT_STARTED' && row.source === 'PATH')).toBe(true);
    const due = Object.fromEntries(rows.map((row) => [row.courseId, row.dueDate!.toISOString()]));
    // 8.06.2030 23:59:59.999 i 15.06.2030 23:59:59.999 czasu warszawskiego (UTC+2).
    expect(due).toEqual({ [courseIds[0]]: '2030-06-08T21:59:59.999Z', [courseIds[1]]: '2030-06-15T21:59:59.999Z' });
  });

  it('przypisanie przez API: istniejące przypisanie tylko zaostrzane (postęp bez zmian, wcześniejszy termin zostaje), ukończone pominięte', async () => {
    const early = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.courseAssignment.createMany({
        data: [
          { organizationId: orgA.id, userId: orgA.users.stary, courseId: courseIds[0], status: 'IN_PROGRESS', currentBlockIndex: 4, dueDate: early },
          { organizationId: orgA.id, userId: orgA.users.stary, courseId: courseIds[1], status: 'COMPLETED', completedAt: new Date() },
        ],
      }),
    );
    const pathId = await createPath(orgA, body([7, 14]));
    const response = await api()
      .post(`/learning-paths/${pathId}/assign`)
      .set('Authorization', `Bearer ${orgA.adminToken}`)
      .send({ audience: 'USERS', userIds: [orgA.users.stary] })
      .expect(200);
    expect(response.body).toEqual({ courses: 2, people: 1, created: 0, updated: 1, skippedCompleted: 1, invalidatedCertificates: 0 });

    const byCourse = new Map((await assignmentsOf(orgA)).map((row) => [row.courseId, row]));
    expect(byCourse.get(courseIds[0])).toMatchObject({ status: 'IN_PROGRESS', currentBlockIndex: 4, mandatory: true });
    expect(byCourse.get(courseIds[0])!.dueDate!.toISOString()).toBe(early.toISOString());
    expect(byCourse.get(courseIds[1])).toMatchObject({ status: 'COMPLETED', mandatory: true, dueDate: null });
  });

  it('odbiorcy z innej organizacji => 400 bez zapisu; pracownik => 403 na wszystkich trasach', async () => {
    const pathId = await createPath(orgA);
    await api().post(`/learning-paths/${pathId}/assign`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ audience: 'DEPARTMENTS', departmentIds: [orgB.departmentId] }).expect(400);
    await api().post(`/learning-paths/${pathId}/assign`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ audience: 'USERS', userIds: [orgB.users.nowy] }).expect(400);
    expect(await assignmentsOf(orgA)).toHaveLength(0);
    expect(await assignmentsOf(orgB)).toHaveLength(0);

    const token = orgA.employeeToken;
    await api().get('/learning-paths').set('Authorization', `Bearer ${token}`).expect(403);
    await api().post('/learning-paths').set('Authorization', `Bearer ${token}`).send(body()).expect(403);
    await api().put(`/learning-paths/${pathId}`).set('Authorization', `Bearer ${token}`).send(body()).expect(403);
    await api().delete(`/learning-paths/${pathId}`).set('Authorization', `Bearer ${token}`).expect(403);
    await api().post(`/learning-paths/${pathId}/assign`).set('Authorization', `Bearer ${token}`).send({ audience: 'ALL' }).expect(403);
  });

  it('limit 50 ścieżek na organizację - 51. => 400', async () => {
    await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.learningPath.createMany({ data: Array.from({ length: 50 }, (_, i) => ({ organizationId: orgA.id, name: `Ścieżka ${i}` })) }),
    );
    const response = await api().post('/learning-paths').set('Authorization', `Bearer ${orgA.adminToken}`).send(body()).expect(400);
    expect(response.body.message).toContain('50');
  });

  it('pusta ścieżka (kursy usunięte z katalogu) => 400 przy przypisaniu, nic nie powstaje', async () => {
    const pathId = await createPath(orgA);
    await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.learningPathCourse.deleteMany({ where: { organizationId: orgA.id, pathId } }));
    await api().post(`/learning-paths/${pathId}/assign`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ audience: 'ALL' }).expect(400);
    expect(await assignmentsOf(orgA)).toHaveLength(0);
  });

  it('jedno przypisanie naraz na organizację: równoległe => jedno 200, reszta 409; organizacja B w tym czasie działa', async () => {
    const pathA = await createPath(orgA, body([7, 14, 21]));
    const pathB = await createPath(orgB, body([7]));
    const assignA = () => api().post(`/learning-paths/${pathA}/assign`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ audience: 'ALL' });
    const courseA = () =>
      api().post('/course-assignments').set('Authorization', `Bearer ${orgA.adminToken}`).send({ courseId: courseIds[2], audience: 'ALL', mandatory: true });

    const [first, second, third, fromB] = await Promise.allSettled([
      assignA(),
      assignA(),
      courseA(),
      api().post(`/learning-paths/${pathB}/assign`).set('Authorization', `Bearer ${orgB.adminToken}`).send({ audience: 'ALL' }),
    ]);
    const statuses = [first, second, third].map((result) => (result.status === 'fulfilled' ? result.value.status : 0));
    expect(statuses.filter((status) => status === 200).length).toBeGreaterThanOrEqual(1);
    expect(statuses.every((status) => status === 200 || status === 409)).toBe(true);
    for (const result of [first, second, third]) {
      if (result.status === 'fulfilled' && result.value.status === 409) expect(result.value.body.code).toBe('ASSIGNMENT_IN_PROGRESS');
    }
    expect(fromB.status === 'fulfilled' && fromB.value.status).toBe(200);
  });

  it('blokada trzymana przez trwające przypisanie: ścieżka i kurs A => 409 bez zapisu, organizacja B => 200 (deterministycznie)', async () => {
    const pathA = await createPath(orgA, body([7]));
    const pathB = await createPath(orgB, body([7]));
    await tenantPrisma.runInOrgContext(
      orgA.id,
      async (tx) => {
        await lockOrganizationAssignments(tx, orgA.id);
        // Żądania HTTP idą innymi połączeniami - trafiają na trzymaną blokadę.
        const path = await api().post(`/learning-paths/${pathA}/assign`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ audience: 'ALL' });
        expect(path.status).toBe(409);
        expect(path.body.code).toBe('ASSIGNMENT_IN_PROGRESS');
        const course = await api()
          .post('/course-assignments')
          .set('Authorization', `Bearer ${orgA.adminToken}`)
          .send({ courseId: courseIds[2], audience: 'ALL', mandatory: true });
        expect(course.status).toBe(409);
        await api().post(`/learning-paths/${pathB}/assign`).set('Authorization', `Bearer ${orgB.adminToken}`).send({ audience: 'ALL' }).expect(200);
      },
      { timeout: 30_000 },
    );
    expect(await assignmentsOf(orgA)).toHaveLength(0);
  });

  it('baza: nowe tabele pod RLS (bez kontekstu i przez generyczny bypass nic), złożony FK pozycja-ścieżka, WITH CHECK', async () => {
    const pathId = await createPath(orgA);
    expect(await prisma.learningPath.count({ where: { id: pathId } })).toBe(0);
    expect(await prisma.learningPathCourse.count({ where: { pathId } })).toBe(0);
    expect(await tenantPrisma.runCrossOrgQuery((tx) => tx.learningPath.count({ where: { id: pathId } }))).toBe(0);
    expect(await tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.learningPath.count({ where: { id: pathId } }))).toBe(0);

    // Pozycja organizacji B wskazująca ścieżkę A - złożony FK.
    await expect(
      tenantPrisma.runInOrgContext(orgB.id, (tx) =>
        tx.learningPathCourse.create({ data: { organizationId: orgB.id, pathId, courseId: courseIds[2], position: 9, dueInDays: 7 } }),
      ),
    ).rejects.toMatchObject({ code: 'P2003' });
    // Wiersz z organizationId A zapisywany w kontekście B - polityka WITH CHECK.
    await expect(
      tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.learningPath.create({ data: { organizationId: orgA.id, name: 'Podrzucona' } })),
    ).rejects.toThrow(/row-level security/);
  });

  it('usunięcie ścieżki nie rusza przypisań, które z niej powstały', async () => {
    const pathId = await createPath(orgA, body([7]));
    await api().post(`/learning-paths/${pathId}/assign`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ audience: 'ALL' }).expect(200);
    const before = await assignmentsOf(orgA);
    expect(before.length).toBeGreaterThan(0);
    await api().delete(`/learning-paths/${pathId}`).set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
    expect(await assignmentsOf(orgA)).toHaveLength(before.length);
  });
});
