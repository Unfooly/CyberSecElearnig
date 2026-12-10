import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { registerVerified } from './helpers/auth';

// GET /users/me/nav (menu boczne, D-298): imię, inicjał nazwiska i poziom WŁASNEGO konta; licznik nowych zgłoszeń prawdziwych tylko dla
// administratora (rola z bazy). Zasada nr 1: dane i licznik wyłącznie z organizacji z tokena wywołującego.
describe('Menu boczne: GET /users/me/nav (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;

  const suffix = Date.now();
  const domain = 'nav-summary-e2e-test.test';
  const emailA = `admin-a-${suffix}@org-a.${domain}`;
  const emailB = `admin-b-${suffix}@org-b.${domain}`;
  const emailEmployee = `pracownik-a-${suffix}@org-a.${domain}`;
  const emailPending = `admin-p-${suffix}@org-p.${domain}`;
  const password = 'SuperSecret123!';

  let orgAId: string;
  let orgBId: string;
  let tokenA: string;
  let tokenB: string;
  let tokenEmployee: string;
  let tokenPending: string;

  const get = (token: string, path = '/users/me/nav') => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);
  const addReports = (orgId: string, statuses: Array<'NEW' | 'IN_REVIEW' | 'SAFE'>, kind: 'REAL' | 'SIMULATION' = 'REAL') =>
    tenantPrisma.runInOrgContext(orgId, (tx) =>
      tx.threatReport.createMany({
        // CHECK threat_reports_match_method_check: zgłoszenie symulacji ma metodę dopasowania, prawdziwe - nie.
        data: statuses.map((status) => ({ organizationId: orgId, kind, status, subject: `Temat ${status}`, ...(kind === 'SIMULATION' ? { matchMethod: 'TOKEN' as const } : {}) })),
      }),
    );
  // Rola/status konta zmienione w bazie (token wydany wcześniej - liczy się baza, nie JWT).
  const setAccount = (email: string, data: { role?: 'ORG_ADMIN' | 'DEPARTMENT_MANAGER'; status?: 'ACTIVE' | 'INVITED' }) =>
    tenantPrisma.runInOrgContext(orgAId, (tx) => tx.user.updateMany({ where: { email, organizationId: orgAId }, data }));

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);

    tokenA = (await registerVerified(app, tenantPrisma, { email: emailA, password })).body.accessToken;
    tokenB = (await registerVerified(app, tenantPrisma, { email: emailB, password })).body.accessToken;
    tokenPending = (await registerVerified(app, tenantPrisma, { email: emailPending, password }, { activateOrganization: false })).body.accessToken;

    const adminA = (await tenantPrisma.runAuthLookup({ email: emailA }))!;
    const adminB = (await tenantPrisma.runAuthLookup({ email: emailB }))!;
    orgAId = adminA.organizationId;
    orgBId = adminB.organizationId;
    await tenantPrisma.runInOrgContext(orgAId, (tx) =>
      tx.user.updateMany({ where: { id: adminA.id, organizationId: orgAId }, data: { firstName: 'Anna', lastName: 'Kowalska', level: 4 } }),
    );
    await tenantPrisma.runInOrgContext(orgBId, (tx) =>
      tx.user.updateMany({ where: { id: adminB.id, organizationId: orgBId }, data: { firstName: 'Bartosz', lastName: 'Nowak' } }),
    );

    // Pracownik organizacji A (rola EMPLOYEE z bazy).
    const passwordHash = await bcrypt.hash(password, 4);
    await tenantPrisma.runInOrgContext(orgAId, (tx) =>
      tx.user.create({
        data: {
          organizationId: orgAId,
          email: emailEmployee,
          passwordHash,
          role: 'EMPLOYEE',
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
          firstName: 'Ewa',
          lastName: 'Łukasik',
          level: 7,
        },
      }),
    );
    tokenEmployee = (await request(app.getHttpServer()).post('/auth/login').send({ email: emailEmployee, password }).expect(200)).body.accessToken;

    // A: 2 nowe + 1 w analizie (+ 2 nowe zgłoszenia symulacji - poza skrzynką, nie liczą się); B: 5 nowych - licznik A nie może ich widzieć.
    await addReports(orgAId, ['NEW', 'NEW', 'IN_REVIEW']);
    await addReports(orgAId, ['NEW', 'NEW'], 'SIMULATION');
    await addReports(orgBId, ['NEW', 'NEW', 'NEW', 'NEW', 'NEW']);
  });

  beforeEach(() => {
    app.get<ThrottlerStorageService>(ThrottlerStorage).storage.clear();
  });

  afterAll(async () => {
    // Organizacje kasują zgłoszenia i konta kaskadowo.
    await prisma.user.deleteMany({ where: { email: { endsWith: domain } } });
    await prisma.organization.deleteMany({ where: { name: { endsWith: domain } } });
    await app.close();
  });

  it('administrator: imię, SAM inicjał nazwiska, poziom i liczba NOWYCH zgłoszeń własnej organizacji - nic więcej', async () => {
    const body = (await get(tokenA).expect(200)).body;
    expect(body).toEqual({ firstName: 'Anna', lastInitial: 'K', level: 4, newReports: 2, rankingEnabled: true });
    expect(JSON.stringify(body)).not.toContain('Kowalska');
    expect(JSON.stringify(body)).not.toContain(emailA);
  });

  it('pracownik: bez licznika zgłoszeń (null), inicjał z polską literą', async () => {
    expect((await get(tokenEmployee).expect(200)).body).toEqual({ firstName: 'Ewa', lastInitial: 'Ł', level: 7, newReports: null, rankingEnabled: true });
  });

  it('izolacja A/B: każdy dostaje własne dane, licznik i przełącznik rankingu własnej organizacji, także przy równoległych żądaniach', async () => {
    // B wyłączył ranking - A nadal ma go włączony.
    await prisma.organization.update({ where: { id: orgBId }, data: { leaderboardEnabled: false } });
    try {
      const [a, b] = await Promise.allSettled([get(tokenA), get(tokenB)]);
      expect(a.status === 'fulfilled' && a.value.body).toEqual({ firstName: 'Anna', lastInitial: 'K', level: 4, newReports: 2, rankingEnabled: true });
      expect(b.status === 'fulfilled' && b.value.body).toEqual({ firstName: 'Bartosz', lastInitial: 'N', level: 1, newReports: 5, rankingEnabled: false });
    } finally {
      await prisma.organization.update({ where: { id: orgBId }, data: { leaderboardEnabled: true } });
    }
  });

  it('licznik tylko dla AKTYWNEGO administratora wg bazy: kierownik działu i (po zmianie w bazie) administrator nieaktywny (INVITED) - null', async () => {
    // Pracownik awansowany w bazie na kierownika działu: token wciąż ze starą rolą, liczy się baza.
    await setAccount(emailEmployee, { role: 'DEPARTMENT_MANAGER' });
    try {
      expect((await get(tokenEmployee).expect(200)).body.newReports).toBeNull();
      // Ten sam token po zmianie roli w bazie na ORG_ADMIN - licznik się pojawia (rola z bazy, nie z JWT).
      await setAccount(emailEmployee, { role: 'ORG_ADMIN' });
      expect((await get(tokenEmployee).expect(200)).body.newReports).toBe(2);
      await setAccount(emailEmployee, { status: 'INVITED' });
      // Kontrola sesji nie sprawdza statusu konta - odpowiedź 200, ale bez licznika (status z bazy).
      const deactivated = await get(tokenEmployee).expect(200);
      expect(deactivated.body.newReports).toBeNull();
    } finally {
      await tenantPrisma.runInOrgContext(orgAId, (tx) =>
        tx.user.updateMany({ where: { email: emailEmployee, organizationId: orgAId }, data: { role: 'EMPLOYEE', status: 'ACTIVE' } }),
      );
    }
  });

  it('nie da się wskazać innego użytkownika: parametr w zapytaniu odrzucony albo ignorowany, trasa z id nie istnieje', async () => {
    const withParam = await get(tokenA, '/users/me/nav?userId=x');
    expect([200, 400]).toContain(withParam.status);
    if (withParam.status === 200) expect(withParam.body.firstName).toBe('Anna');
    await get(tokenA, `/users/someone/nav`).expect(404);
  });

  it('wymaga zalogowania: 401 bez tokena', async () => {
    await request(app.getHttpServer()).get('/users/me/nav').expect(401);
  });

  it('organizacja czekająca na weryfikację domeny (PENDING) jest zablokowana (guard fail-closed)', async () => {
    const response = await get(tokenPending);
    expect([response.status, response.body.code]).toEqual([403, 'ORGANIZATION_PENDING_DOMAIN_VERIFICATION']);
  });
});
