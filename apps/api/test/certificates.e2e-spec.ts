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

// Certyfikaty ukończenia (D-234): wystawienie przy pierwszym pobraniu, kto może pobrać (właściciel, ORG_ADMIN tej organizacji), stan
// kursu i dane osoby, niemutowalny zapis, publiczna weryfikacja po kodzie (wąski wyjątek RLS - tylko SELECT certyfikatów, tylko pola
// z wydruku), izolacja A/B i kaskada przy usunięciu konta.
describe('Certyfikaty ukończenia (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domain = 'certificates-e2e-test.test';
  let courseId: string;

  interface Org {
    id: string;
    tokens: Record<string, string>;
    users: Record<string, string>;
  }
  let orgA: Org;
  let orgB: Org;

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

  const completed = (org: Org, user: string, data: Record<string, unknown> = {}) =>
    tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.courseAssignment.create({
        data: { organizationId: org.id, userId: org.users[user], courseId, status: 'COMPLETED', score: 80, completedAt: new Date('2026-11-30T10:00:00Z'), ...data },
      }),
    );
  const pdf = (assignmentId: string, token: string) =>
    request(app.getHttpServer()).get(`/certificates/assignments/${assignmentId}/pdf`).set('Authorization', `Bearer ${token}`).buffer(true).parse(binary);
  const certificateOf = (org: Org, assignmentId: string) =>
    tenantPrisma.runInOrgContext(org.id, (tx) => tx.certificate.findUnique({ where: { assignmentId } }));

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

    const course = await prisma.course.create({
      data: { title: `Certyfikat Test ${suffix}`, category: 'GENERAL_AWARENESS', durationMinutes: 12, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
    });
    courseId = course.id;
    orgA = await setupOrg('org-a');
    orgB = await setupOrg('org-b');
  });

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

  it('właściciel pobiera PDF; certyfikat wystawiony raz (ten sam numer przy kolejnym pobraniu i dla administratora)', async () => {
    const assignment = await completed(orgA, 'owner');

    const first = await pdf(assignment.id, orgA.tokens.owner).expect(200);
    expect(first.headers['content-type']).toContain('application/pdf');
    expect(first.headers['cache-control']).toBe('private, no-store');
    expect(first.headers['content-disposition']).toMatch(/^attachment; filename="certyfikat-UNF-\d{4}-[A-Z0-9]{8}\.pdf"$/);
    expect((first.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    const certificate = await certificateOf(orgA, assignment.id);
    expect(certificate).toMatchObject({ holderName: 'Anna Łącka-wlasciciel', courseTitle: `Certyfikat Test ${suffix}`, courseDurationMinutes: 12 });
    expect(certificate!.verificationCode).toMatch(/^[A-Za-z0-9_-]{22}$/);

    await pdf(assignment.id, orgA.tokens.owner).expect(200);
    const viaAdmin = await pdf(assignment.id, orgA.tokens.admin).expect(200);
    expect(viaAdmin.headers['content-disposition']).toContain(certificate!.number);
    const count = await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.certificate.count({ where: { organizationId: orgA.id } }));
    expect(count).toBe(1);
  });

  it('kurs nieukończony => 409; brak nazwiska => 409 z kodem; kolega z tej samej organizacji => 404; operator platformy => 403', async () => {
    const inProgress = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.courseAssignment.create({ data: { organizationId: orgA.id, userId: orgA.users.owner, courseId, status: 'IN_PROGRESS' } }),
    );
    const notCompleted = await request(app.getHttpServer())
      .get(`/certificates/assignments/${inProgress.id}/pdf`)
      .set('Authorization', `Bearer ${orgA.tokens.owner}`)
      .expect(409);
    expect(notCompleted.body.code).toBe('COURSE_NOT_COMPLETED');

    const nameless = await completed(orgA, 'nameless');
    const missing = await request(app.getHttpServer())
      .get(`/certificates/assignments/${nameless.id}/pdf`)
      .set('Authorization', `Bearer ${orgA.tokens.nameless}`)
      .expect(409);
    expect(missing.body.code).toBe('CERTIFICATE_NAME_MISSING');

    const colleagueAssignment = await completed(orgA, 'colleague');
    await pdf(colleagueAssignment.id, orgA.tokens.owner).expect(404);
    await pdf(colleagueAssignment.id, orgA.tokens.operator).expect(403);
    expect(await certificateOf(orgA, colleagueAssignment.id)).toBeNull();
  });

  it('izolacja A/B: administrator i pracownik B nie pobiorą certyfikatu A (404, nic nie powstaje); RLS: B i bypass ogólny nie widzą wiersza', async () => {
    const assignment = await completed(orgA, 'owner');
    await pdf(assignment.id, orgB.tokens.admin).expect(404);
    await pdf(assignment.id, orgB.tokens.owner).expect(404);
    expect(await certificateOf(orgA, assignment.id)).toBeNull();

    await pdf(assignment.id, orgA.tokens.owner).expect(200);
    const seenFromB = await tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.certificate.count({ where: { assignmentId: assignment.id } }));
    expect(seenFromB).toBe(0);
    // Generyczny bypass (wyjątek 7) NIE otwiera certyfikatów - polityka honoruje wyłącznie własny sentinel weryfikacji.
    const seenCrossOrg = await tenantPrisma.runCrossOrgQuery((tx) => tx.certificate.count({ where: { assignmentId: assignment.id } }));
    expect(seenCrossOrg).toBe(0);
  });

  it('złożone FK: certyfikat B nie wskaże przypisania A ani osoby A (P2003), także dla przypisania bez certyfikatu', async () => {
    const assignmentA = await completed(orgA, 'colleague');
    const assignmentB = await completed(orgB, 'colleague');
    const row = (organizationId: string, userId: string, assignmentId: string, n: string) => ({
      organizationId,
      userId,
      assignmentId,
      number: `UNF-2026-${n.repeat(8)}`,
      verificationCode: n.repeat(22),
      holderName: 'X',
      courseTitle: 'X',
      courseDurationMinutes: 1,
      organizationName: 'X',
      completedAt: new Date(),
      timeZone: 'Europe/Warsaw',
    });
    // Przypisanie A (bez certyfikatu - unikalność assignmentId nie gra roli) w wierszu organizacji B.
    await expect(
      tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.certificate.create({ data: row(orgB.id, orgB.users.colleague, assignmentA.id, 'B') })),
    ).rejects.toMatchObject({ code: 'P2003' });
    // Osoba A z przypisaniem B.
    await expect(
      tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.certificate.create({ data: row(orgB.id, orgA.users.colleague, assignmentB.id, 'C') })),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('sentinel weryfikacji otwiera WYŁĄCZNIE odczyt certyfikatów: bez zapisów, bez innych tabel', async () => {
    const assignment = await completed(orgA, 'owner');
    await pdf(assignment.id, orgA.tokens.owner).expect(200);
    const before = await certificateOf(orgA, assignment.id);

    const seen = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.bypass_certificate_lookup', 'on', true)`;
      return {
        certificates: await tx.certificate.count({ where: { id: before!.id } }),
        updated: (await tx.certificate.updateMany({ where: { id: before!.id }, data: { holderName: 'Podmieniony' } })).count,
        deleted: (await tx.certificate.deleteMany({ where: { id: before!.id } })).count,
        users: await tx.user.count({ where: { organizationId: orgA.id } }),
        assignments: await tx.courseAssignment.count({ where: { organizationId: orgA.id } }),
      };
    });
    expect(seen).toEqual({ certificates: 1, updated: 0, deleted: 0, users: 0, assignments: 0 });
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.bypass_certificate_lookup', 'on', true)`;
        return tx.certificate.create({
          data: { ...before!, id: undefined, assignmentId: 'inne', number: 'UNF-2026-DDDDDDDD', verificationCode: 'D'.repeat(22) },
        });
      }),
    ).rejects.toThrow();
    expect(await certificateOf(orgA, assignment.id)).toEqual(before);
  });

  it('równoległe pobrania tego samego przypisania - jeden certyfikat, ten sam numer we wszystkich odpowiedziach', async () => {
    const assignment = await completed(orgA, 'owner');
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => pdf(assignment.id, orgA.tokens.owner)));
    const responses = results.map((result) => (result.status === 'fulfilled' ? result.value : null));
    expect(responses.map((response) => response?.status)).toEqual([200, 200, 200, 200, 200]);
    expect(new Set(responses.map((response) => response!.headers['content-disposition'])).size).toBe(1);
    const count = await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.certificate.count({ where: { assignmentId: assignment.id } }));
    expect(count).toBe(1);
  });

  it('publiczna weryfikacja bez logowania: tylko pola z wydruku; zapis niemutowalny; nieznany i błędny kod => 404', async () => {
    const assignment = await completed(orgA, 'owner');
    await pdf(assignment.id, orgA.tokens.owner).expect(200);
    const certificate = await certificateOf(orgA, assignment.id);

    await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.user.update({ where: { id: orgA.users.owner }, data: { lastName: 'Zmienione' } }));

    const response = await request(app.getHttpServer()).get(`/certificates/verify/${certificate!.verificationCode}`).expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(Object.keys(response.body).sort()).toEqual(
      ['completedAt', 'courseDurationMinutes', 'courseTitle', 'holderName', 'number', 'organizationName', 'timeZone'].sort(),
    );
    expect(response.body).toMatchObject({
      number: certificate!.number,
      holderName: 'Anna Łącka-wlasciciel',
      courseDurationMinutes: 12,
      timeZone: 'Europe/Warsaw',
    });

    await request(app.getHttpServer()).get(`/certificates/verify/${'Z'.repeat(22)}`).expect(404);
    await request(app.getHttpServer()).get('/certificates/verify/za-krotki').expect(404);

    await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.user.update({ where: { id: orgA.users.owner }, data: { lastName: 'Łącka-wlasciciel' } }));
  });

  it('usunięcie konta usuwa certyfikat - weryfikacja zwraca 404', async () => {
    const temp = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.user.create({
        data: { organizationId: orgA.id, email: `tymczasowy-${suffix}@org-a.${domain}`, passwordHash: 'x', role: 'EMPLOYEE', status: 'ACTIVE', firstName: 'Jan', lastName: 'Tymczasowy' },
      }),
    );
    const token = await jwtService.signAsync(
      { sub: temp.id, organizationId: orgA.id, role: 'EMPLOYEE', email: temp.email },
      { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' },
    );
    const assignment = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.courseAssignment.create({ data: { organizationId: orgA.id, userId: temp.id, courseId, status: 'COMPLETED', completedAt: new Date() } }),
    );
    await pdf(assignment.id, token).expect(200);
    const { verificationCode } = (await certificateOf(orgA, assignment.id))!;
    await request(app.getHttpServer()).get(`/certificates/verify/${verificationCode}`).expect(200);

    await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.user.delete({ where: { id: temp.id } }));
    await request(app.getHttpServer()).get(`/certificates/verify/${verificationCode}`).expect(404);
  });
});
