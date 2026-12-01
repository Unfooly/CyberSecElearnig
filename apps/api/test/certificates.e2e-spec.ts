import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { registerVerified } from './helpers/auth';

// Certyfikaty ukończenia ŚCIEŻKI szkoleń (D-234, D-236): zapis ścieżki przy przypisaniu, certyfikat dopiero po ukończeniu wszystkich
// kursów, kto może pobrać (właściciel, ORG_ADMIN tej organizacji), utrata ważności po rozszerzeniu ścieżki, cofnięcie kursu, niemutowalny
// zapis, publiczna weryfikacja po kodzie (wąski wyjątek RLS - tylko SELECT certyfikatów, tylko pola z wydruku), izolacja A/B, kaskady.
describe('Certyfikaty ścieżek szkoleń (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domain = 'certificates-e2e-test.test';
  const courseIds: string[] = [];

  interface Org {
    id: string;
    tokens: Record<string, string>;
    users: Record<string, string>;
  }
  let orgA: Org;
  let orgB: Org;

  const api = () => request(app.getHttpServer());
  const binary = (res: request.Response, done: (err: Error | null, body: Buffer) => void) => {
    const chunks: Buffer[] = [];
    res.on('data', (chunk: Buffer) => chunks.push(chunk));
    res.on('end', () => done(null, Buffer.concat(chunks)));
  };

  async function setupOrg(label: string): Promise<Org> {
    const adminEmail = `admin-${label}-${suffix}@${label}.${domain}`;
    await registerVerified(app, tenantPrisma, { email: adminEmail, password: 'SuperSecret123!' });
    const admin = await tenantPrisma.runAuthLookup({ email: adminEmail });
    const id = admin!.organizationId;
    const sign = (sub: string, role: string, email: string) =>
      jwtService.signAsync({ sub, organizationId: id, role, email }, { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' });
    return tenantPrisma.runInOrgContext(id, async (tx) => {
      const add = (name: string, extra: Record<string, unknown> = {}) =>
        tx.user.create({
          data: {
            organizationId: id,
            email: `${name}-${label}-${suffix}@${label}.${domain}`,
            passwordHash: 'unused-in-tests',
            role: 'EMPLOYEE',
            status: 'ACTIVE',
            emailVerifiedAt: new Date(),
            firstName: 'Anna',
            lastName: `Łącka-${name}`,
            ...extra,
          },
        });
      const owner = await add('wlasciciel');
      const colleague = await add('kolega');
      const nameless = await add('bezimienny', { lastName: null });
      const operator = await add('operator', { role: 'SUPER_ADMIN' });
      return {
        id,
        users: { owner: owner.id, colleague: colleague.id, nameless: nameless.id },
        tokens: {
          admin: await sign(admin!.id, 'ORG_ADMIN', adminEmail),
          owner: await sign(owner.id, 'EMPLOYEE', owner.email),
          colleague: await sign(colleague.id, 'EMPLOYEE', colleague.email),
          nameless: await sign(nameless.id, 'EMPLOYEE', nameless.email),
          operator: await sign(operator.id, 'SUPER_ADMIN', operator.email),
        },
      };
    });
  }

  /** Ścieżka organizacji z podanymi kursami (indeksy w courseIds), przypisana wskazanym osobom przez API. Zwraca id ścieżki. */
  async function assignPath(org: Org, courses: number[], users: string[], name = `Onboarding ${suffix}`, pathId?: string): Promise<string> {
    const body = { name, courses: courses.map((index) => ({ courseId: courseIds[index], dueInDays: 14 })) };
    const saved = pathId
      ? await api().put(`/learning-paths/${pathId}`).set('Authorization', `Bearer ${org.tokens.admin}`).send(body).expect(200)
      : await api().post('/learning-paths').set('Authorization', `Bearer ${org.tokens.admin}`).send(body).expect(201);
    await api()
      .post(`/learning-paths/${saved.body.id}/assign`)
      .set('Authorization', `Bearer ${org.tokens.admin}`)
      .send({ audience: 'USERS', userIds: users.map((user) => org.users[user]) })
      .expect(200);
    return saved.body.id;
  }

  const complete = (org: Org, user: string, courses: number[], completedAt = new Date('2026-11-30T10:00:00Z')) =>
    tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.courseAssignment.updateMany({
        where: { organizationId: org.id, userId: org.users[user], courseId: { in: courses.map((index) => courseIds[index]) } },
        data: { status: 'COMPLETED', score: 80, completedAt },
      }),
    );
  const enrollmentOf = (org: Org, user: string) =>
    tenantPrisma.runInOrgContext(org.id, (tx) => tx.learningPathEnrollment.findFirstOrThrow({ where: { organizationId: org.id, userId: org.users[user] } }));
  const pdf = (enrollmentId: string, token: string) =>
    api().get(`/certificates/enrollments/${enrollmentId}/pdf`).set('Authorization', `Bearer ${token}`).buffer(true).parse(binary);
  const certificatesOf = (org: Org, enrollmentId: string) =>
    tenantPrisma.runInOrgContext(org.id, (tx) => tx.certificate.findMany({ where: { organizationId: org.id, enrollmentId }, orderBy: { issuedAt: 'asc' } }));

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    // listen(0), nie init(): test równoległego wystawienia wysyła żądania naraz (CLAUDE.md, reguła 9).
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jwtService = app.get(JwtService);
    configService = app.get(ConfigService);

    for (const [index, minutes] of [12, 8, 5].entries()) {
      const course = await prisma.course.create({
        data: {
          title: `Certyfikat Test ${index + 1} ${suffix}`,
          category: 'GENERAL_AWARENESS',
          durationMinutes: minutes,
          contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }],
        },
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

  it('certyfikat dopiero po ukończeniu WSZYSTKICH kursów ścieżki; wystawiony raz (ten sam numer dla właściciela i administratora)', async () => {
    await assignPath(orgA, [0, 1], ['owner']);
    const enrollment = await enrollmentOf(orgA, 'owner');
    expect(enrollment.courseIds).toEqual([courseIds[0], courseIds[1]]);

    await complete(orgA, 'owner', [0]);
    const notYet = await api().get(`/certificates/enrollments/${enrollment.id}/pdf`).set('Authorization', `Bearer ${orgA.tokens.owner}`).expect(409);
    expect(notYet.body.code).toBe('PATH_NOT_COMPLETED');
    const mine = await api().get('/certificates/my-paths').set('Authorization', `Bearer ${orgA.tokens.owner}`).expect(200);
    expect(mine.body).toEqual([
      expect.objectContaining({ enrollmentId: enrollment.id, pathName: `Onboarding ${suffix}`, completed: 1, total: 2, certificateReady: false }),
    ]);

    await complete(orgA, 'owner', [1], new Date('2026-12-01T09:00:00Z'));
    const first = await pdf(enrollment.id, orgA.tokens.owner).expect(200);
    expect(first.headers['content-type']).toContain('application/pdf');
    expect(first.headers['cache-control']).toBe('private, no-store');
    expect(first.headers['content-disposition']).toMatch(/^attachment; filename="certyfikat-UNF-\d{4}-[A-Z0-9]{8}\.pdf"$/);
    expect((first.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    const [certificate] = await certificatesOf(orgA, enrollment.id);
    expect(certificate).toMatchObject({
      holderName: 'Anna Łącka-wlasciciel',
      pathName: `Onboarding ${suffix}`,
      courses: [
        { title: `Certyfikat Test 1 ${suffix}`, durationMinutes: 12 },
        { title: `Certyfikat Test 2 ${suffix}`, durationMinutes: 8 },
      ],
      totalDurationMinutes: 20,
      completedAt: new Date('2026-12-01T09:00:00Z'),
      invalidatedAt: null,
    });

    await pdf(enrollment.id, orgA.tokens.owner).expect(200);
    const viaAdmin = await pdf(enrollment.id, orgA.tokens.admin).expect(200);
    expect(viaAdmin.headers['content-disposition']).toContain(certificate.number);
    expect(await certificatesOf(orgA, enrollment.id)).toHaveLength(1);

    const ready = await api().get('/certificates/my-paths').set('Authorization', `Bearer ${orgA.tokens.owner}`).expect(200);
    expect(ready.body[0]).toMatchObject({ completed: 2, total: 2, certificateReady: true });
  });

  it('ponowne przypisanie ścieżki z nowym kursem: stary certyfikat traci ważność, po ukończeniu nowego - nowy certyfikat z pełną listą', async () => {
    const pathId = await assignPath(orgA, [0], ['owner']);
    const enrollment = await enrollmentOf(orgA, 'owner');
    await complete(orgA, 'owner', [0]);
    await pdf(enrollment.id, orgA.tokens.owner).expect(200);
    const [old] = await certificatesOf(orgA, enrollment.id);

    // Ponowne przypisanie bez zmian - certyfikat zostaje ważny.
    await assignPath(orgA, [0], ['owner'], `Onboarding ${suffix}`, pathId);
    expect((await certificatesOf(orgA, enrollment.id))[0].invalidatedAt).toBeNull();

    await assignPath(orgA, [0, 2], ['owner'], `Onboarding ${suffix}`, pathId);
    const [invalidated] = await certificatesOf(orgA, enrollment.id);
    expect(invalidated.invalidatedAt).not.toBeNull();
    const publicOld = await api().get(`/certificates/verify/${old.verificationCode}`).expect(200);
    expect(publicOld.body.invalidatedAt).not.toBeNull();

    await api().get(`/certificates/enrollments/${enrollment.id}/pdf`).set('Authorization', `Bearer ${orgA.tokens.owner}`).expect(409);
    await complete(orgA, 'owner', [2]);
    const fresh = await pdf(enrollment.id, orgA.tokens.owner).expect(200);
    expect(fresh.headers['content-disposition']).not.toContain(old.number);
    const all = await certificatesOf(orgA, enrollment.id);
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({ invalidatedAt: null, totalDurationMinutes: 17 });
    expect((all[1].courses as { title: string }[]).map((course) => course.title)).toEqual([`Certyfikat Test 1 ${suffix}`, `Certyfikat Test 3 ${suffix}`]);
  });

  it('cofnięcie kursu przez administratora (nierozpoczęty - usunięty, rozpoczęty - zwolniony) usuwa go z zapisu ścieżki', async () => {
    await assignPath(orgA, [0, 1, 2], ['owner']);
    const enrollment = await enrollmentOf(orgA, 'owner');
    await complete(orgA, 'owner', [0]);
    const assignmentOf = (index: number) =>
      tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.courseAssignment.findFirstOrThrow({ where: { organizationId: orgA.id, userId: orgA.users.owner, courseId: courseIds[index] } }),
      );
    // Kurs 2 rozpoczęty - cofnięcie zostawia go jako dobrowolny („released”).
    await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.courseAssignment.updateMany({ where: { organizationId: orgA.id, userId: orgA.users.owner, courseId: courseIds[2] }, data: { status: 'IN_PROGRESS' } }),
    );
    const notStarted = await api().delete(`/course-assignments/${(await assignmentOf(1)).id}`).set('Authorization', `Bearer ${orgA.tokens.admin}`).expect(200);
    expect(notStarted.body).toEqual({ result: 'deleted' });
    const started = await api().delete(`/course-assignments/${(await assignmentOf(2)).id}`).set('Authorization', `Bearer ${orgA.tokens.admin}`).expect(200);
    expect(started.body).toEqual({ result: 'released' });
    expect((await enrollmentOf(orgA, 'owner')).courseIds).toEqual([courseIds[0]]);
    await pdf(enrollment.id, orgA.tokens.owner).expect(200);
  });

  it('ukończenie sprzed restartu kursu (przypisanie zarchiwizowane) liczy się do certyfikatu', async () => {
    await assignPath(orgA, [0], ['owner']);
    const enrollment = await enrollmentOf(orgA, 'owner');
    await complete(orgA, 'owner', [0], new Date('2026-11-20T10:00:00Z'));
    await tenantPrisma.runInOrgContext(orgA.id, async (tx) => {
      await tx.courseAssignment.updateMany({ where: { organizationId: orgA.id, userId: orgA.users.owner, courseId: courseIds[0] }, data: { archivedAt: new Date() } });
      await tx.courseAssignment.create({ data: { organizationId: orgA.id, userId: orgA.users.owner, courseId: courseIds[0], status: 'IN_PROGRESS' } });
    });
    await pdf(enrollment.id, orgA.tokens.owner).expect(200);
    expect((await certificatesOf(orgA, enrollment.id))[0].completedAt).toEqual(new Date('2026-11-20T10:00:00Z'));
  });

  it('brak nazwiska => 409 z kodem; kolega z tej samej organizacji => 404; operator platformy => 403; lista osób ścieżki tylko dla administratora', async () => {
    const pathId = await assignPath(orgA, [0], ['nameless', 'colleague']);
    await complete(orgA, 'nameless', [0]);
    await complete(orgA, 'colleague', [0]);
    const nameless = await enrollmentOf(orgA, 'nameless');
    const missing = await api().get(`/certificates/enrollments/${nameless.id}/pdf`).set('Authorization', `Bearer ${orgA.tokens.nameless}`).expect(409);
    expect(missing.body.code).toBe('CERTIFICATE_NAME_MISSING');

    const colleague = await enrollmentOf(orgA, 'colleague');
    await pdf(colleague.id, orgA.tokens.owner).expect(404);
    await pdf(colleague.id, orgA.tokens.operator).expect(403);
    // Kierownik działu pobiera tylko własny certyfikat - cudzy zapis w organizacji => 404.
    const manager = await jwtService.signAsync(
      { sub: orgA.users.owner, organizationId: orgA.id, role: 'DEPARTMENT_MANAGER', email: `wlasciciel-org-a-${suffix}@org-a.${domain}` },
      { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' },
    );
    await pdf(colleague.id, manager).expect(404);
    await api().get('/certificates/my-paths').set('Authorization', `Bearer ${orgA.tokens.operator}`).expect(403);
    expect(await certificatesOf(orgA, colleague.id)).toHaveLength(0);

    const people = await api().get(`/certificates/paths/${pathId}/people`).set('Authorization', `Bearer ${orgA.tokens.admin}`).expect(200);
    expect(people.body).toHaveLength(2);
    expect(people.body).toEqual(expect.arrayContaining([expect.objectContaining({ enrollmentId: colleague.id, completed: 1, total: 1, certificateReady: true })]));
    await api().get(`/certificates/paths/${pathId}/people`).set('Authorization', `Bearer ${orgA.tokens.owner}`).expect(403);
  });

  it('izolacja A/B: B nie pobierze certyfikatu A ani nie zobaczy osób ścieżki A (404); RLS: B i bypass ogólny nie widzą wierszy', async () => {
    const pathId = await assignPath(orgA, [0], ['owner']);
    await complete(orgA, 'owner', [0]);
    const enrollment = await enrollmentOf(orgA, 'owner');
    await pdf(enrollment.id, orgB.tokens.admin).expect(404);
    await pdf(enrollment.id, orgB.tokens.owner).expect(404);
    await api().get(`/certificates/paths/${pathId}/people`).set('Authorization', `Bearer ${orgB.tokens.admin}`).expect(404);
    expect(await certificatesOf(orgA, enrollment.id)).toHaveLength(0);
    const mineB = await api().get('/certificates/my-paths').set('Authorization', `Bearer ${orgB.tokens.owner}`).expect(200);
    expect(mineB.body).toEqual([]);

    await pdf(enrollment.id, orgA.tokens.owner).expect(200);
    const seenFromB = await tenantPrisma.runInOrgContext(orgB.id, async (tx) => ({
      certificates: await tx.certificate.count({ where: { enrollmentId: enrollment.id } }),
      enrollments: await tx.learningPathEnrollment.count({ where: { id: enrollment.id } }),
    }));
    expect(seenFromB).toEqual({ certificates: 0, enrollments: 0 });
    // Generyczny bypass (wyjątek 7) NIE otwiera certyfikatów ani zapisów ścieżek - polityki go nie znają.
    const seenCrossOrg = await tenantPrisma.runCrossOrgQuery(async (tx) => ({
      certificates: await tx.certificate.count({ where: { enrollmentId: enrollment.id } }),
      enrollments: await tx.learningPathEnrollment.count({ where: { id: enrollment.id } }),
    }));
    expect(seenCrossOrg).toEqual({ certificates: 0, enrollments: 0 });
    // Bez kontekstu organizacji - nic (FORCE RLS).
    expect(await prisma.learningPathEnrollment.count({ where: { id: enrollment.id } })).toBe(0);
  });

  it('złożone FK: certyfikat B nie wskaże zapisu ścieżki A ani osoby A, zapis ścieżki B nie wskaże osoby A (P2003)', async () => {
    await assignPath(orgA, [0], ['colleague']);
    await assignPath(orgB, [0], ['colleague']);
    const enrollmentA = await enrollmentOf(orgA, 'colleague');
    const enrollmentB = await enrollmentOf(orgB, 'colleague');
    const row = (organizationId: string, userId: string, enrollmentId: string, n: string) => ({
      organizationId,
      userId,
      enrollmentId,
      number: `UNF-2026-${n.repeat(8)}`,
      verificationCode: n.repeat(22),
      holderName: 'X',
      pathName: 'X',
      courses: [{ title: 'X', durationMinutes: 1 }],
      totalDurationMinutes: 1,
      organizationName: 'X',
      completedAt: new Date(),
      timeZone: 'Europe/Warsaw',
    });
    await expect(
      tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.certificate.create({ data: row(orgB.id, orgB.users.colleague, enrollmentA.id, 'B') })),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.certificate.create({ data: row(orgB.id, orgA.users.colleague, enrollmentB.id, 'C') })),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      tenantPrisma.runInOrgContext(orgB.id, (tx) =>
        tx.learningPathEnrollment.create({ data: { organizationId: orgB.id, userId: orgA.users.colleague, pathId: 'obca', pathName: 'X', courseIds: [] } }),
      ),
    ).rejects.toMatchObject({ code: 'P2003' });
    // WITH CHECK: zapis z obcym organizationId w kontekście B.
    await expect(
      tenantPrisma.runInOrgContext(orgB.id, (tx) =>
        tx.learningPathEnrollment.create({ data: { organizationId: orgA.id, userId: orgA.users.colleague, pathId: 'obca', pathName: 'X', courseIds: [] } }),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('sentinel weryfikacji otwiera WYŁĄCZNIE odczyt certyfikatów: bez zapisów, bez innych tabel', async () => {
    await assignPath(orgA, [0], ['owner']);
    await complete(orgA, 'owner', [0]);
    const enrollment = await enrollmentOf(orgA, 'owner');
    await pdf(enrollment.id, orgA.tokens.owner).expect(200);
    const [before] = await certificatesOf(orgA, enrollment.id);

    const seen = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.bypass_certificate_lookup', 'on', true)`;
      return {
        certificates: await tx.certificate.count({ where: { id: before.id } }),
        updated: (await tx.certificate.updateMany({ where: { id: before.id }, data: { holderName: 'Podmieniony' } })).count,
        deleted: (await tx.certificate.deleteMany({ where: { id: before.id } })).count,
        users: await tx.user.count({ where: { organizationId: orgA.id } }),
        assignments: await tx.courseAssignment.count({ where: { organizationId: orgA.id } }),
        enrollments: await tx.learningPathEnrollment.count({ where: { organizationId: orgA.id } }),
      };
    });
    expect(seen).toEqual({ certificates: 1, updated: 0, deleted: 0, users: 0, assignments: 0, enrollments: 0 });
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.bypass_certificate_lookup', 'on', true)`;
        return tx.certificate.create({
          data: {
            ...before,
            id: undefined,
            courses: before.courses as Prisma.InputJsonValue,
            invalidatedAt: new Date(),
            number: 'UNF-2026-DDDDDDDD',
            verificationCode: 'D'.repeat(22),
          },
        });
      }),
    ).rejects.toThrow();
    expect((await certificatesOf(orgA, enrollment.id))[0]).toEqual(before);
  });

  it('równoległe pobrania tego samego zapisu ścieżki - jeden ważny certyfikat, ten sam numer we wszystkich odpowiedziach', async () => {
    await assignPath(orgA, [0], ['owner']);
    await complete(orgA, 'owner', [0]);
    const enrollment = await enrollmentOf(orgA, 'owner');
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => pdf(enrollment.id, orgA.tokens.owner)));
    const responses = results.map((result) => (result.status === 'fulfilled' ? result.value : null));
    expect(responses.map((response) => response?.status)).toEqual([200, 200, 200, 200, 200]);
    expect(new Set(responses.map((response) => response!.headers['content-disposition'])).size).toBe(1);
    expect(await certificatesOf(orgA, enrollment.id)).toHaveLength(1);
  });

  it('publiczna weryfikacja bez logowania: tylko pola z wydruku; zapis niemutowalny; nieznany i błędny kod => 404', async () => {
    await assignPath(orgA, [0, 1], ['owner']);
    await complete(orgA, 'owner', [0, 1]);
    const enrollment = await enrollmentOf(orgA, 'owner');
    await pdf(enrollment.id, orgA.tokens.owner).expect(200);
    const [certificate] = await certificatesOf(orgA, enrollment.id);

    await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.user.update({ where: { id: orgA.users.owner }, data: { lastName: 'Zmienione' } }));

    const response = await api().get(`/certificates/verify/${certificate.verificationCode}`).expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(Object.keys(response.body).sort()).toEqual(
      ['completedAt', 'courses', 'holderName', 'invalidatedAt', 'number', 'organizationName', 'pathName', 'timeZone', 'totalDurationMinutes'].sort(),
    );
    expect(response.body).toMatchObject({
      number: certificate.number,
      holderName: 'Anna Łącka-wlasciciel',
      pathName: `Onboarding ${suffix}`,
      courses: [
        { title: `Certyfikat Test 1 ${suffix}`, durationMinutes: 12 },
        { title: `Certyfikat Test 2 ${suffix}`, durationMinutes: 8 },
      ],
      totalDurationMinutes: 20,
      timeZone: 'Europe/Warsaw',
      invalidatedAt: null,
    });

    await api().get(`/certificates/verify/${'Z'.repeat(22)}`).expect(404);
    await api().get('/certificates/verify/za-krotki').expect(404);

    await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.user.update({ where: { id: orgA.users.owner }, data: { lastName: 'Łącka-wlasciciel' } }));
  });

  it('usunięcie ścieżki nie rusza certyfikatu; usunięcie konta usuwa zapis i certyfikat - weryfikacja zwraca 404', async () => {
    const temp = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.user.create({
        data: { organizationId: orgA.id, email: `tymczasowy-${suffix}@org-a.${domain}`, passwordHash: 'x', role: 'EMPLOYEE', status: 'ACTIVE', firstName: 'Jan', lastName: 'Tymczasowy' },
      }),
    );
    orgA.users.temp = temp.id;
    const token = await jwtService.signAsync(
      { sub: temp.id, organizationId: orgA.id, role: 'EMPLOYEE', email: temp.email },
      { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' },
    );
    const pathId = await assignPath(orgA, [0], ['temp']);
    await complete(orgA, 'temp', [0]);
    const enrollment = await enrollmentOf(orgA, 'temp');
    await pdf(enrollment.id, token).expect(200);
    const [{ verificationCode }] = await certificatesOf(orgA, enrollment.id);

    await api().delete(`/learning-paths/${pathId}`).set('Authorization', `Bearer ${orgA.tokens.admin}`).expect(200);
    await api().get(`/certificates/verify/${verificationCode}`).expect(200);
    await pdf(enrollment.id, token).expect(200);

    await tenantPrisma.runInOrgContext(orgA.id, async (tx) => {
      await tx.courseAssignment.deleteMany({ where: { organizationId: orgA.id, userId: temp.id } });
      await tx.user.delete({ where: { id: temp.id } });
    });
    await api().get(`/certificates/verify/${verificationCode}`).expect(404);
    delete orgA.users.temp;
  });
});
