import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, createVerifiedUser } from './helpers/auth';
import { FakeEntra, startFakeEntra } from './helpers/fake-entra';

/**
 * Logowanie kontem Microsoft Entra ID (D-322) na API: podłączenie dzierżawy przez ORG_ADMIN, logowanie istniejących kont, „Wymagaj SSO”,
 * odłączenie. Microsoft zastępuje lokalny serwer (test/helpers/fake-entra.ts) z prawdziwymi podpisami RS256 i kontrolą PKCE.
 */
describe('Logowanie kontem Microsoft Entra ID (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let owner: PrismaClient;
  let fake: FakeEntra;

  const suffix = Date.now();
  const domainSuffix = 'sso-flow-e2e.test';
  const domainOf = (label: string) => `${label}${suffix}.${domainSuffix}`;
  const email = (label: string, local: string) => `${local}@${domainOf(label)}`;

  type Org = { organizationId: string; adminId: string; adminEmail: string; adminToken: string; tenantId: string };
  let orgA: Org;
  let orgB: Org;
  const savedEnv: Record<string, string | undefined> = {};

  const server = () => app.getHttpServer();

  beforeAll(async () => {
    const frontend = process.env.FRONTEND_URL ?? 'http://localhost:3000';
    fake = await startFakeEntra({ redirectUri: `${frontend.replace(/\/+$/, '')}/auth/microsoft/callback` });
    for (const key of ['ENTRA_CLIENT_ID', 'ENTRA_CLIENT_SECRET', 'ENTRA_AUTHORITY_URL', 'FRONTEND_URL']) savedEnv[key] = process.env[key];
    Object.assign(process.env, {
      ENTRA_CLIENT_ID: fake.clientId,
      ENTRA_CLIENT_SECRET: fake.clientSecret,
      ENTRA_AUTHORITY_URL: fake.authority,
      FRONTEND_URL: frontend,
    });

    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0); // CLAUDE.md, reguła 9
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);
    owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

    orgA = await newOrg('a');
    orgB = await newOrg('b');
  }, 60_000);

  afterAll(async () => {
    await owner?.$disconnect();
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await app.close();
    await fake.close();
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  beforeEach(() => {
    (app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> }).storage?.clear();
  });

  afterEach(async () => {
    const ids = [orgA.organizationId, orgB.organizationId];
    await owner.organizationSsoConnection.deleteMany({ where: { organizationId: { in: ids } } });
    await owner.user.updateMany({ where: { organizationId: { in: ids } }, data: { entraObjectId: null } });
    await owner.organization.updateMany({ where: { id: { in: ids } }, data: { status: 'ACTIVE' } });
  });

  async function login(address: string): Promise<string> {
    const response = await request(server()).post('/auth/login').send({ email: address, password: DEFAULT_TEST_PASSWORD }).expect(200);
    return response.body.accessToken;
  }

  /** Organizacja ACTIVE ze ZWERYFIKOWANĄ domeną (verifiedAt ustawiamy wprost - w aplikacji robi to wyłącznie serwis DNS). */
  async function newOrg(label: string): Promise<Org> {
    const adminEmail = email(label, 'admin');
    const { organizationId, userId } = await createVerifiedUser(app, tenantPrisma, { email: adminEmail, password: DEFAULT_TEST_PASSWORD });
    await owner.organizationDomain.updateMany({ where: { organizationId }, data: { verifiedAt: new Date() } });
    return { organizationId, adminId: userId, adminEmail, adminToken: await login(adminEmail), tenantId: randomUUID() };
  }

  async function addUser(org: Org, address: string, options: { role?: 'EMPLOYEE' | 'DEPARTMENT_MANAGER' | 'ORG_ADMIN'; invited?: boolean } = {}) {
    return tenantPrisma.runInOrgContext(org.organizationId, async (tx) =>
      tx.user.create({
        data: {
          organizationId: org.organizationId,
          email: address,
          passwordHash: await bcrypt.hash(DEFAULT_TEST_PASSWORD, 4),
          role: options.role ?? 'EMPLOYEE',
          status: options.invited ? 'INVITED' : 'ACTIVE',
          emailVerifiedAt: options.invited ? null : new Date(),
        },
      }),
    );
  }

  /**
   * Jeden przepływ: start → „Microsoft” wydaje kod z id_token (claimy + nonce z adresu) → callback. Zwraca obiekt z `expect(status)`
   * (supertest `Test` jest thenable, więc nie da się go zwrócić z funkcji async bez wykonania).
   */
  function flow(
    start: () => request.Test,
    callback: (body: { code: string; state: string; ticket: string }) => request.Test,
    claims: Record<string, unknown>,
    tamper: { state?: string; ticket?: string; rogue?: boolean } = {},
  ) {
    const prepare = async () => {
      const started = await start().expect(200);
      const url = new URL(started.body.authorizationUrl);
      const idToken = await fake.signIdToken({ nonce: url.searchParams.get('nonce'), ...claims }, { rogue: tamper.rogue });
      const code = fake.issueCode(idToken, url.searchParams.get('code_challenge')!);
      return { test: callback({ code, state: tamper.state ?? url.searchParams.get('state')!, ticket: tamper.ticket ?? started.body.ticket }) };
    };
    return {
      expect: async (status: number) => {
        const { test } = await prepare();
        return test.expect(status);
      },
    };
  }

  const ssoLogin = (claims: Record<string, unknown>, tamper?: { state?: string; ticket?: string; rogue?: boolean }) =>
    flow(
      () => request(server()).post('/auth/entra/start'),
      (body) => request(server()).post('/auth/entra/callback').send(body),
      claims,
      tamper,
    );

  const connect = (org: Org, claims: Record<string, unknown>, token = org.adminToken) =>
    flow(
      () => request(server()).post('/organization/sso/connect/start').set('Authorization', `Bearer ${token}`),
      (body) => request(server()).post('/organization/sso/connect/callback').set('Authorization', `Bearer ${token}`).send(body),
      claims,
    );

  const person = (org: Org, address: string, extra: Record<string, unknown> = {}) => ({
    tid: org.tenantId,
    oid: randomUUID(),
    email: address,
    xms_edov: true,
    ...extra,
  });

  async function connectOk(org: Org) {
    await connect(org, person(org, org.adminEmail)).expect(200);
  }

  describe('podłączenie dzierżawy (ORG_ADMIN)', () => {
    it('admin podłącza dzierżawę kontem z adresem w zweryfikowanej domenie; status, wpis w „Historii zmian”', async () => {
      await request(server()).get('/organization/sso').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200).expect({
        available: true,
        connected: false,
        requireSso: false,
        connectedAt: null,
      });

      const response = await connect(orgA, person(orgA, orgA.adminEmail)).expect(200);
      expect(response.body).toMatchObject({ available: true, connected: true, requireSso: false });
      expect(JSON.stringify(response.body)).not.toContain(orgA.tenantId);

      const history = await request(server()).get('/organization/settings/history').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
      expect(history.body.items[0]).toMatchObject({ kind: 'SSO_ENTRA', oldValue: { connected: false }, newValue: { connected: true } });

      // Drugie podłączenie bez odłączenia - 409.
      await request(server()).post('/organization/sso/connect/start').set('Authorization', `Bearer ${orgA.adminToken}`).expect(409);
    });

    it('odrzuca (ta sama odpowiedź): domena niezweryfikowana przez Microsoft, adres spoza domen organizacji, gość, dzierżawa innej organizacji', async () => {
      const failures = [
        person(orgA, orgA.adminEmail, { xms_edov: false }),
        person(orgA, 'ktos@obca-domena.example'),
        person(orgA, orgA.adminEmail, { idp: `https://sts.windows.net/${randomUUID()}/` }),
      ];
      for (const claims of failures) {
        const response = await connect(orgA, claims).expect(400);
        expect(response.body.code).toBe('SSO_CONNECT_FAILED');
      }

      await connectOk(orgB);
      const taken = await connect(orgA, { ...person(orgA, orgA.adminEmail), tid: orgB.tenantId }).expect(400);
      expect(taken.body.code).toBe('SSO_CONNECT_FAILED');
      expect(await owner.organizationSsoConnection.count({ where: { organizationId: orgA.organizationId } })).toBe(0);
    });

    it('izolacja A/B: bilet podłączenia z A nie działa dla admina B; pracownik nie podłącza; B widzi tylko swój status', async () => {
      const started = await request(server()).post('/organization/sso/connect/start').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
      const url = new URL(started.body.authorizationUrl);
      const code = fake.issueCode(
        await fake.signIdToken({ ...person(orgB, orgB.adminEmail), nonce: url.searchParams.get('nonce') }),
        url.searchParams.get('code_challenge')!,
      );
      await request(server())
        .post('/organization/sso/connect/callback')
        .set('Authorization', `Bearer ${orgB.adminToken}`)
        .send({ code, state: url.searchParams.get('state'), ticket: started.body.ticket })
        .expect(400);

      const employee = await addUser(orgA, email('a', `pracownik-${randomUUID().slice(0, 8)}`));
      const employeeToken = await login(employee.email);
      await request(server()).post('/organization/sso/connect/start').set('Authorization', `Bearer ${employeeToken}`).expect(403);
      await request(server()).get('/organization/sso').set('Authorization', `Bearer ${employeeToken}`).expect(403);

      await connectOk(orgA);
      await request(server()).get('/organization/sso').set('Authorization', `Bearer ${orgB.adminToken}`).expect(200).expect((response) => {
        expect(response.body).toMatchObject({ connected: false });
      });
      await request(server()).patch('/organization/sso').set('Authorization', `Bearer ${orgB.adminToken}`).send({ requireSso: true }).expect(404);
      await request(server()).delete('/organization/sso').set('Authorization', `Bearer ${orgB.adminToken}`).expect(200);
      expect(await owner.organizationSsoConnection.count({ where: { organizationId: orgA.organizationId } })).toBe(1);
    });

    it('organizacja PENDING nie podłącza (ActiveOrganizationGuard)', async () => {
      await owner.organization.update({ where: { id: orgA.organizationId }, data: { status: 'PENDING_DOMAIN_VERIFICATION' } });
      await request(server()).post('/organization/sso/connect/start').set('Authorization', `Bearer ${orgA.adminToken}`).expect(403);
    });
  });

  describe('logowanie kontem Microsoft', () => {
    it('zaproszony pracownik: pierwsze logowanie wiąże konto po e-mailu, aktywuje je; dalej po oid (e-mail w Entra może się zmienić)', async () => {
      await connectOk(orgA);
      const invited = await addUser(orgA, email('a', `nowy-${randomUUID().slice(0, 8)}`), { invited: true });
      const claims = person(orgA, invited.email);

      const first = await ssoLogin(claims).expect(200);
      expect(first.body).toEqual({ accessToken: expect.any(String), refreshToken: expect.any(String) });
      const after = await owner.user.findUnique({ where: { id: invited.id } });
      expect(after).toMatchObject({ status: 'ACTIVE', entraObjectId: claims.oid });
      expect(after?.emailVerifiedAt).toBeInstanceOf(Date);

      // Token działa na zwykłych trasach.
      await request(server()).get('/users/me/preferences').set('Authorization', `Bearer ${first.body.accessToken}`).expect(200);

      await ssoLogin({ ...claims, email: 'zmieniony@obca-domena.example', xms_edov: false }).expect(200);
    });

    it('zaproszony z e-mailem niezweryfikowanym przez Microsoft (nOAuth): 401, konto zostaje INVITED i niepowiązane', async () => {
      await connectOk(orgA);
      const invited = await addUser(orgA, email('a', `n-${randomUUID().slice(0, 8)}`), { invited: true });

      const response = await ssoLogin(person(orgA, invited.email, { xms_edov: false })).expect(401);
      expect(response.body.code).toBe('SSO_FAILED');
      expect(await owner.user.findUnique({ where: { id: invited.id }, select: { status: true, entraObjectId: true, emailVerifiedAt: true } })).toEqual({
        status: 'INVITED',
        entraObjectId: null,
        emailVerifiedAt: null,
      });
    });

    it('jedna odpowiedź dla każdej porażki: niezweryfikowany e-mail, brak konta, gość, niepodłączona dzierżawa, PENDING', async () => {
      await connectOk(orgA);
      const employee = await addUser(orgA, email('a', `p-${randomUUID().slice(0, 8)}`));

      const cases: Array<() => Promise<void>> = [
        async () => void (await ssoLogin(person(orgA, employee.email, { xms_edov: false })).expect(401)),
        async () => void (await ssoLogin(person(orgA, email('a', 'nie-ma-konta'))).expect(401)),
        async () => void (await ssoLogin(person(orgA, employee.email, { idp: 'live.com' })).expect(401)),
        async () => void (await ssoLogin(person(orgB, email('b', 'admin'))).expect(401)),
        async () => void (await ssoLogin({ ...person(orgA, employee.email), tid: randomUUID() }).expect(401)),
      ];
      for (const attempt of cases) await attempt();

      await owner.organization.update({ where: { id: orgA.organizationId }, data: { status: 'PENDING_DOMAIN_VERIFICATION' } });
      const pending = await ssoLogin(person(orgA, employee.email)).expect(401);
      expect(pending.body.code).toBe('SSO_FAILED');
      await owner.organization.update({ where: { id: orgA.organizationId }, data: { status: 'ACTIVE' } });

      // Żadna porażka niczego nie powiązała.
      expect(await owner.user.findUnique({ where: { id: employee.id }, select: { entraObjectId: true } })).toEqual({ entraObjectId: null });
    });

    it('izolacja A/B: osoba z dzierżawy B z adresem w domenie A nie dostanie konta A', async () => {
      await connectOk(orgA);
      await connectOk(orgB);
      const employee = await addUser(orgA, email('a', `cel-${randomUUID().slice(0, 8)}`));

      await ssoLogin(person(orgB, employee.email)).expect(401);
      expect(await owner.user.findUnique({ where: { id: employee.id }, select: { entraObjectId: true } })).toEqual({ entraObjectId: null });
    });

    it('konto powiązane z inną osobą Microsoft nie zostaje przepięte', async () => {
      await connectOk(orgA);
      const employee = await addUser(orgA, email('a', `raz-${randomUUID().slice(0, 8)}`));
      const firstPerson = person(orgA, employee.email);
      await ssoLogin(firstPerson).expect(200);

      await ssoLogin(person(orgA, employee.email)).expect(401);
      expect(await owner.user.findUnique({ where: { id: employee.id }, select: { entraObjectId: true } })).toEqual({
        entraObjectId: firstPerson.oid,
      });
    });

    it('podrobiony przepływ: zły state, cudzy/uszkodzony bilet, obcy podpis - 401 (400 dla złego formatu)', async () => {
      await connectOk(orgA);
      const employee = await addUser(orgA, email('a', `f-${randomUUID().slice(0, 8)}`));
      const claims = person(orgA, employee.email);

      await ssoLogin(claims, { state: 'A'.repeat(43) }).expect(401);
      await ssoLogin(claims, { ticket: 'AAAA' + 'B'.repeat(100) }).expect(401);
      await ssoLogin(claims, { rogue: true }).expect(401);
      await ssoLogin(claims, { state: 'krotki' }).expect(400);

      // Bilet podłączania (tryb connect) nie służy do logowania.
      const started = await request(server()).post('/auth/entra/start').expect(200);
      const connectStart = await request(server()).post('/organization/sso/connect/start').set('Authorization', `Bearer ${orgB.adminToken}`).expect(200);
      const url = new URL(connectStart.body.authorizationUrl);
      const code = fake.issueCode(await fake.signIdToken({ ...claims, nonce: url.searchParams.get('nonce') }), url.searchParams.get('code_challenge')!);
      await request(server()).post('/auth/entra/callback').send({ code, state: url.searchParams.get('state'), ticket: connectStart.body.ticket }).expect(401);
      expect(started.body.ticket).not.toBe(connectStart.body.ticket);
    });
  });

  describe('„Wymagaj SSO” i odłączenie', () => {
    it('włączone: pracownik i kierownik działu nie logują się hasłem (403 SSO_REQUIRED), admin tak; logowanie Microsoft działa', async () => {
      await connectOk(orgA);
      const employee = await addUser(orgA, email('a', `w-${randomUUID().slice(0, 8)}`));
      const manager = await addUser(orgA, email('a', `k-${randomUUID().slice(0, 8)}`), { role: 'DEPARTMENT_MANAGER' });

      const updated = await request(server()).patch('/organization/sso').set('Authorization', `Bearer ${orgA.adminToken}`).send({ requireSso: true }).expect(200);
      expect(updated.body).toMatchObject({ connected: true, requireSso: true });

      for (const address of [employee.email, manager.email]) {
        const response = await request(server()).post('/auth/login').send({ email: address, password: DEFAULT_TEST_PASSWORD }).expect(403);
        expect(response.body.code).toBe('SSO_REQUIRED');
      }
      await login(orgA.adminEmail);
      await ssoLogin(person(orgA, employee.email)).expect(200);

      // Organizacja B bez wymogu - jej pracownik loguje się hasłem.
      const employeeB = await addUser(orgB, email('b', `w-${randomUUID().slice(0, 8)}`));
      await login(employeeB.email);
    });

    it('odłączenie: usuwa połączenie i powiązania kont, wyłącza wymóg; logowanie Microsoft przestaje działać', async () => {
      await connectOk(orgA);
      const employee = await addUser(orgA, email('a', `o-${randomUUID().slice(0, 8)}`));
      const claims = person(orgA, employee.email);
      await ssoLogin(claims).expect(200);
      await request(server()).patch('/organization/sso').set('Authorization', `Bearer ${orgA.adminToken}`).send({ requireSso: true }).expect(200);

      const response = await request(server()).delete('/organization/sso').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
      expect(response.body).toMatchObject({ connected: false, requireSso: false });
      expect(await owner.user.findUnique({ where: { id: employee.id }, select: { entraObjectId: true } })).toEqual({ entraObjectId: null });
      await ssoLogin(claims).expect(401);
      await login(employee.email);

      const history = await request(server()).get('/organization/settings/history').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
      expect(history.body.items[0]).toMatchObject({ kind: 'SSO_ENTRA', oldValue: { connected: true }, newValue: { connected: false } });
    });
  });
});
