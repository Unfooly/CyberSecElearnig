import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { sha256Hex } from '../src/phishing/token-hash';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { MAX_ACTIVE_REPORT_TOKENS } from '../src/threat-reports/report-addin-tokens.service';
import { REPORTS_PER_HOUR } from '../src/threat-reports/threat-reports.service';
import { DEFAULT_TEST_PASSWORD, createVerifiedUser } from './helpers/auth';

const DAY = 24 * 3_600_000;
const SENDER_DOMAIN = 'symulacje.example.test';

/**
 * Przycisk „Zgłoś phishing” w Outlooku (D-285): token dodatku pozwala WYŁĄCZNIE zgłosić wiadomość. Odczyt po hashu idzie przez
 * wyjątek 11 (runReportTokenLookup, własny sentinel tylko w SELECT report_addin_tokens).
 */
describe('Tokeny dodatku „Zgłoś phishing” (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let owner: PrismaClient;

  const suffix = Date.now();
  const domainSuffix = 'report-addin-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label}.${domainSuffix}`;

  type Person = { id: string; email: string; token: string };
  type Org = { organizationId: string; campaignId: string; admin: Person; users: Record<string, Person> };
  let orgA: Org;
  let orgB: Org;

  beforeAll(async () => {
    process.env.PHISHING_EMAIL_DOMAIN = SENDER_DOMAIN;
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0); // równoległe żądania wymagają nasłuchującego serwera (CLAUDE.md, reguła 9)
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);

    owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    orgA = await newOrg('a', ['e1', 'e2', 'e3']);
    orgB = await newOrg('b', ['b1']);
  }, 60_000);

  afterAll(async () => {
    delete process.env.PHISHING_EMAIL_DOMAIN;
    await owner?.$disconnect();
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await app.close();
  });

  beforeEach(() => {
    (app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> }).storage?.clear();
  });

  afterEach(async () => {
    const organizationIds = [orgA.organizationId, orgB.organizationId];
    await owner.threatReport.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await owner.phishingCampaignRecipient.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await owner.reportAddinToken.deleteMany({ where: { organizationId: { in: organizationIds } } });
  });

  async function login(address: string): Promise<string> {
    const response = await request(app.getHttpServer()).post('/auth/login').send({ email: address, password: DEFAULT_TEST_PASSWORD }).expect(200);
    return response.body.accessToken;
  }

  async function newOrg(label: string, members: string[]): Promise<Org> {
    const adminEmail = email(label);
    const { organizationId, userId } = await createVerifiedUser(app, tenantPrisma, { email: adminEmail, password: DEFAULT_TEST_PASSWORD });
    const users: Record<string, Person> = {};
    for (const member of members) {
      const address = email(`${label}-${member}`);
      const user = await tenantPrisma.runInOrgContext(organizationId, async (tx) =>
        tx.user.create({
          data: {
            organizationId,
            email: address,
            passwordHash: await bcrypt.hash(DEFAULT_TEST_PASSWORD, 4),
            role: 'EMPLOYEE',
            status: 'ACTIVE',
            emailVerifiedAt: new Date(),
          },
        }),
      );
      users[member] = { id: user.id, email: address, token: await login(address) };
    }
    const campaign = await tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.phishingCampaign.create({
        data: {
          organizationId,
          name: 'Kampania kurier',
          status: 'RUNNING',
          audienceType: 'ALL',
          templateName: 'Kurier',
          subject: 'Twoja paczka czeka na odbiór',
          bodyHtml: '<p><a href="{{trackingLink}}">Odbierz</a></p>',
          lessonHtml: '<p>Lekcja</p>',
          senderName: 'Kurier',
          senderLocalPart: 'kurier',
          windowStart: new Date(Date.now() - DAY),
          windowEnd: new Date(Date.now() + DAY),
          createdByEmail: 'x@example.test',
        },
      }),
    );
    return { organizationId, campaignId: campaign.id, admin: { id: userId, email: adminEmail, token: await login(adminEmail) }, users };
  }

  const server = () => app.getHttpServer();
  const issue = (jwt: string) => request(server()).post('/report-tokens').set('Authorization', `Bearer ${jwt}`);
  const issueToken = async (person: Person): Promise<string> => (await issue(person.token).expect(201)).body.token;
  const me = (token: string) => request(server()).get('/threat-reports/addin/me').set('X-Report-Token', token);
  const addinReport = (token: string, body: Record<string, unknown>) => request(server()).post('/threat-reports/addin').set('X-Report-Token', token).send(body);
  const realReport = (overrides: Record<string, unknown> = {}) => ({
    sender: 'Ktoś Obcy <obcy@zlosliwa-domena.example>',
    subject: 'Pilna faktura do zapłaty',
    body: 'Kliknij tutaj, aby zapłacić.',
    headers: 'Received: from mail.zlosliwa-domena.example',
    ...overrides,
  });
  const tokenRows = (org: Org) =>
    tenantPrisma.runInOrgContext(org.organizationId, (tx) => tx.reportAddinToken.findMany({ where: { organizationId: org.organizationId } }));

  async function recipient(org: Org, userLabel: string) {
    const token = randomBytes(32).toString('base64url');
    const row = await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaignRecipient.create({
        data: {
          organizationId: org.organizationId,
          campaignId: org.campaignId,
          userId: org.users[userLabel].id,
          scheduledAt: new Date(Date.now() - 60_000),
          claimedAt: new Date(),
          sentAt: new Date(),
          tokenHash: sha256Hex(token),
        },
      }),
    );
    return { token, id: row.id };
  }

  describe('wydanie i użycie', () => {
    it('wydaje 43-znakowy token (w bazie tylko SHA-256, ważny 90 dni); dodatek widzi, czyje to połączenie', async () => {
      const response = await issue(orgA.users.e1.token).expect(201);

      expect(response.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(response.headers['cache-control']).toBe('no-store');
      const rows = await tokenRows(orgA);
      expect(rows).toHaveLength(1);
      expect(rows[0].tokenHash).toBe(sha256Hex(response.body.token));
      expect(rows[0].userId).toBe(orgA.users.e1.id);
      const days = (rows[0].expiresAt.getTime() - rows[0].createdAt.getTime()) / DAY;
      expect(Math.round(days)).toBe(90);

      const who = await me(response.body.token).expect(200);
      // aiAnalysis: ocena AI wyłączona domyślnie (D-288) - test: test/mail-analysis.e2e-spec.ts.
      expect(who.body).toEqual({ email: orgA.users.e1.email, aiAnalysis: false });
    });

    it('zgłoszenie prawdziwego maila z dodatku trafia do skrzynki admina ze źródłem OUTLOOK_ADDIN; formularz w panelu ma WEB', async () => {
      const token = await issueToken(orgA.users.e1);
      const fromAddin = await addinReport(token, realReport()).expect(201);
      const fromWeb = await request(server()).post('/threat-reports').set('Authorization', `Bearer ${orgA.users.e2.token}`).send(realReport()).expect(201);

      expect(fromAddin.body.isSimulation).toBe(false);
      const inbox = await request(server()).get('/threat-reports/inbox').set('Authorization', `Bearer ${orgA.admin.token}`).expect(200);
      const byId = new Map<string, { source: string }>(inbox.body.items.map((item: { id: string; source: string }) => [item.id, item]));
      expect(byId.get(fromAddin.body.id)?.source).toBe('OUTLOOK_ADDIN');
      expect(byId.get(fromWeb.body.id)?.source).toBe('WEB');
      const row = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.threatReport.findFirstOrThrow({ where: { id: fromAddin.body.id } }));
      expect(row.reporterUserId).toBe(orgA.users.e1.id);
      expect(row.body).toBe('Kliknij tutaj, aby zapłacić.');
    });

    it('mail z naszej symulacji (link śledzący w treści): symulacja, reportedAt ustawione, treść niezapisana', async () => {
      const own = await recipient(orgA, 'e1');
      const token = await issueToken(orgA.users.e1);

      const response = await addinReport(token, realReport({ body: `Odbierz: https://landing.example/t/${own.token}` })).expect(201);

      expect(response.body.isSimulation).toBe(true);
      const row = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.phishingCampaignRecipient.findFirstOrThrow({ where: { id: own.id } }));
      expect(row.reportedAt).not.toBeNull();
      const stored = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.threatReport.findFirstOrThrow({ where: { id: response.body.id } }));
      expect(stored.source).toBe('OUTLOOK_ADDIN');
      expect(stored.body).toBeNull();
    });

    it('limit zgłoszeń jest wspólny dla panelu i dodatku (5 na godzinę na osobę)', async () => {
      for (let index = 0; index < REPORTS_PER_HOUR; index += 1) {
        await request(server()).post('/threat-reports').set('Authorization', `Bearer ${orgA.users.e3.token}`).send(realReport()).expect(201);
      }
      const token = await issueToken(orgA.users.e3);

      const limited = await addinReport(token, realReport()).expect(429);
      expect(limited.body.code).toBe('REPORT_RATE_LIMIT');
    });

    it('walidacja zgłoszenia jak w panelu: nieznane pole i brak tematu => 400', async () => {
      const token = await issueToken(orgA.users.e1);
      await addinReport(token, realReport({ organizationId: orgB.organizationId })).expect(400);
      await addinReport(token, { sender: 'x@y.example' }).expect(400);
    });
  });

  describe('token pozwala WYŁĄCZNIE zgłaszać', () => {
    it('X-Report-Token nie otwiera żadnej innej trasy (ani jako Bearer); JWT nie otwiera tras dodatku', async () => {
      const token = await issueToken(orgA.admin);

      await request(server()).get('/threat-reports/inbox').set('X-Report-Token', token).expect(401);
      await request(server()).get('/organization/me').set('X-Report-Token', token).expect(401);
      await request(server()).post('/threat-reports').set('X-Report-Token', token).send(realReport()).expect(401);
      await request(server()).post('/report-tokens').set('X-Report-Token', token).expect(401);
      await request(server()).get('/threat-reports/inbox').set('Authorization', `Bearer ${token}`).expect(401);

      await request(server()).get('/threat-reports/addin/me').set('Authorization', `Bearer ${orgA.admin.token}`).expect(401);
      await request(server()).post('/threat-reports/addin').set('Authorization', `Bearer ${orgA.admin.token}`).send(realReport()).expect(401);
    });

    it('brak, śmieć, zły kształt i nieznany token => ta sama odpowiedź 401 REPORT_TOKEN_INVALID', async () => {
      const responses = await Promise.all([
        request(server()).get('/threat-reports/addin/me'),
        me('x'),
        me(`${'a'.repeat(42)}!`),
        me(randomBytes(32).toString('base64url')),
      ]);
      for (const response of responses) {
        expect(response.status).toBe(401);
        expect(response.body.code).toBe('REPORT_TOKEN_INVALID');
      }
    });
  });

  describe('odwołanie i wygaśnięcie', () => {
    it('odłączenie własnego tokenu: lista go nie pokazuje, token przestaje działać; cudzy token => 404 i dalej działa', async () => {
      const mine = await issueToken(orgA.users.e1);
      const theirs = await issueToken(orgA.users.e2);
      const listed = await request(server()).get('/report-tokens').set('Authorization', `Bearer ${orgA.users.e1.token}`).expect(200);
      expect(listed.body).toHaveLength(1);
      expect(Object.keys(listed.body[0]).sort()).toEqual(['createdAt', 'expiresAt', 'id', 'lastUsedAt']);
      const theirId = (await tokenRows(orgA)).find((row) => row.userId === orgA.users.e2.id)!.id;

      await request(server()).delete(`/report-tokens/${theirId}`).set('Authorization', `Bearer ${orgA.users.e1.token}`).expect(404);
      await request(server()).delete(`/report-tokens/${listed.body[0].id}`).set('Authorization', `Bearer ${orgA.users.e1.token}`).expect(204);

      await me(mine).expect(401);
      await me(theirs).expect(200);
      const after = await request(server()).get('/report-tokens').set('Authorization', `Bearer ${orgA.users.e1.token}`).expect(200);
      expect(after.body).toHaveLength(0);
    });

    it('„Rozłącz” w dodatku: token odwołuje sam siebie (bez sesji panelu); inne połączenia tej osoby działają dalej', async () => {
      const first = await issueToken(orgA.users.e1);
      const second = await issueToken(orgA.users.e1);

      await request(server()).delete('/threat-reports/addin/session').set('X-Report-Token', first).expect(204);
      await request(server()).delete('/threat-reports/addin/session').set('X-Report-Token', first).expect(401);
      await request(server()).delete('/threat-reports/addin/session').set('Authorization', `Bearer ${orgA.users.e1.token}`).expect(401);

      await me(first).expect(401);
      await me(second).expect(200);
    });

    it('wygasły token => 401', async () => {
      const token = await issueToken(orgA.users.e1);
      await owner.reportAddinToken.updateMany({ where: { tokenHash: sha256Hex(token) }, data: { expiresAt: new Date(Date.now() - 1000) } });

      await me(token).expect(401);
    });

    it('„wyloguj wszędzie” unieważnia token dodatku (także w danych: revokedAt)', async () => {
      const address = email('a-logout');
      await tenantPrisma.runInOrgContext(orgA.organizationId, async (tx) =>
        tx.user.create({
          data: { organizationId: orgA.organizationId, email: address, passwordHash: await bcrypt.hash(DEFAULT_TEST_PASSWORD, 4), role: 'EMPLOYEE', status: 'ACTIVE', emailVerifiedAt: new Date() },
        }),
      );
      const jwt = await login(address);
      const response = await issue(jwt).expect(201);
      await me(response.body.token).expect(200);

      await request(server()).post('/auth/logout-all').set('Authorization', `Bearer ${jwt}`).expect(200);

      await me(response.body.token).expect(401);
      const row = await owner.reportAddinToken.findUniqueOrThrow({ where: { tokenHash: sha256Hex(response.body.token) } });
      expect(row.revokedAt).not.toBeNull();
    });

    it('token wydany przed sessionsRevokedAt jest odrzucany, nawet bez revokedAt na wierszu (reset hasła)', async () => {
      const token = await issueToken(orgA.users.e2);
      await owner.user.update({ where: { id: orgA.users.e2.id }, data: { sessionsRevokedAt: new Date(Date.now() + 1000) } });
      try {
        await me(token).expect(401);
      } finally {
        await owner.user.update({ where: { id: orgA.users.e2.id }, data: { sessionsRevokedAt: null } });
      }
    });

    it('wydanie tokenu decyduje z bazy: sessionsRevokedAt po wydaniu JWT (bez wpisu w Redisie) => 401 SESSION_REVOKED, bez tokenu', async () => {
      await owner.user.update({ where: { id: orgA.users.e3.id }, data: { sessionsRevokedAt: new Date(Date.now() + 1000) } });
      try {
        const refused = await issue(orgA.users.e3.token).expect(401);
        expect(refused.body.code).toBe('SESSION_REVOKED');
        expect((await tokenRows(orgA)).filter((row) => row.userId === orgA.users.e3.id)).toHaveLength(0);
      } finally {
        await owner.user.update({ where: { id: orgA.users.e3.id }, data: { sessionsRevokedAt: null } });
      }
    });

    it('konto nieaktywne (INVITED) => 401', async () => {
      const token = await issueToken(orgA.users.e3);
      await owner.user.update({ where: { id: orgA.users.e3.id }, data: { status: 'INVITED' } });
      try {
        await me(token).expect(401);
      } finally {
        await owner.user.update({ where: { id: orgA.users.e3.id }, data: { status: 'ACTIVE' } });
      }
    });

    it(`najwyżej ${MAX_ACTIVE_REPORT_TOKENS} aktywnych połączeń na osobę: kolejne wydanie odwołuje najstarsze`, async () => {
      const tokens: string[] = [];
      for (let index = 0; index <= MAX_ACTIVE_REPORT_TOKENS; index += 1) {
        tokens.push(await issueToken(orgA.users.e1));
      }

      const listed = await request(server()).get('/report-tokens').set('Authorization', `Bearer ${orgA.users.e1.token}`).expect(200);
      expect(listed.body).toHaveLength(MAX_ACTIVE_REPORT_TOKENS);
      await me(tokens[0]).expect(401);
      await me(tokens[tokens.length - 1]).expect(200);
    });

    it('RÓWNOLEGŁE wydania nie przekraczają limitu aktywnych połączeń', async () => {
      const results = await Promise.allSettled(Array.from({ length: 8 }, () => issue(orgA.users.e2.token)));
      expect(results.every((result) => result.status === 'fulfilled' && result.value.status === 201)).toBe(true);

      const rows = (await tokenRows(orgA)).filter((row) => row.userId === orgA.users.e2.id && row.revokedAt === null);
      expect(rows.length).toBeLessThanOrEqual(MAX_ACTIVE_REPORT_TOKENS);
    });
  });

  describe('uprawnienia i organizacja', () => {
    it('ORG_ADMIN odłącza dodatek całej SWOJEJ organizacji; pracownik nie może; organizacja B bez zmian', async () => {
      const tokenA = await issueToken(orgA.users.e1);
      const tokenB = await issueToken(orgB.users.b1);

      await request(server()).post('/report-tokens/revoke-organization').set('Authorization', `Bearer ${orgA.users.e1.token}`).expect(403);
      const response = await request(server()).post('/report-tokens/revoke-organization').set('Authorization', `Bearer ${orgA.admin.token}`).expect(200);

      expect(response.body.revoked).toBe(1);
      await me(tokenA).expect(401);
      await me(tokenB).expect(200);
    });

    it('organizacja PENDING: wydanie tokenu 403, a token wydany przed cofnięciem weryfikacji => 401', async () => {
      const pendingEmail = email('pending');
      await createVerifiedUser(app, tenantPrisma, { email: pendingEmail, password: DEFAULT_TEST_PASSWORD }, { activateOrganization: false });
      await issue(await login(pendingEmail)).expect(403);

      const token = await issueToken(orgB.users.b1);
      await owner.organization.update({ where: { id: orgB.organizationId }, data: { status: 'PENDING_DOMAIN_VERIFICATION' } });
      try {
        await me(token).expect(401);
      } finally {
        await owner.organization.update({ where: { id: orgB.organizationId }, data: { status: 'ACTIVE' } });
      }
    });

    it('izolacja A/B: token B zgłasza wyłącznie do organizacji B (organizationId z tokenu, nie z żądania); link symulacji A z tokenem B niczego nie dopasowuje', async () => {
      const ownA = await recipient(orgA, 'e1');
      const tokenB = await issueToken(orgB.users.b1);

      const response = await addinReport(tokenB, realReport({ body: `https://landing.example/t/${ownA.token}` })).expect(201);

      expect(response.body.isSimulation).toBe(false);
      const seenByA = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.threatReport.findMany({ select: { id: true } }));
      const seenByB = await tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => tx.threatReport.findMany({ select: { id: true } }));
      expect(seenByA.map((row) => row.id)).not.toContain(response.body.id);
      expect(seenByB.map((row) => row.id)).toContain(response.body.id);
      const recipientA = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.phishingCampaignRecipient.findFirstOrThrow({ where: { id: ownA.id } }));
      expect(recipientA.reportedAt).toBeNull();
    });

    it('izolacja A/B zarządzania: lista A nie pokazuje tokenu B, odłączenie tokenu B przez osobę z A => 404 i token B działa dalej', async () => {
      const tokenA = await issueToken(orgA.users.e1);
      const tokenB = await issueToken(orgB.users.b1);
      const idB = (await tokenRows(orgB))[0].id;

      const listA = await request(server()).get('/report-tokens').set('Authorization', `Bearer ${orgA.users.e1.token}`).expect(200);
      expect(listA.body.map((row: { id: string }) => row.id)).not.toContain(idB);
      await request(server()).delete(`/report-tokens/${idB}`).set('Authorization', `Bearer ${orgA.admin.token}`).expect(404);
      await request(server()).delete(`/report-tokens/${idB}`).set('Authorization', `Bearer ${orgA.users.e1.token}`).expect(404);

      await me(tokenB).expect(200).expect({ email: orgB.users.b1.email, aiAnalysis: false });
      await me(tokenA).expect(200).expect({ email: orgA.users.e1.email, aiAnalysis: false });
    });

    it('sentinel lookupu obejmuje tylko SELECT report_addin_tokens: pod nim nie da się zmienić ani usunąć tokenu, inne tabele niewidoczne', async () => {
      const token = await issueToken(orgA.users.e1);
      const tokenHash = sha256Hex(token);

      const result = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.bypass_report_token_lookup', 'on', true)`;
        return {
          visible: await tx.reportAddinToken.count({ where: { tokenHash } }),
          updated: (await tx.reportAddinToken.updateMany({ where: { tokenHash }, data: { revokedAt: new Date() } })).count,
          deleted: (await tx.reportAddinToken.deleteMany({ where: { tokenHash } })).count,
          users: await tx.user.count(),
          reports: await tx.threatReport.count(),
          refreshTokens: await tx.refreshToken.count(),
        };
      });

      expect(result).toEqual({ visible: 1, updated: 0, deleted: 0, users: 0, reports: 0, refreshTokens: 0 });
      await me(token).expect(200);
    });

    it('RLS: tokeny niewidoczne bez kontekstu i z kontekstu innej organizacji; runCrossOrgQuery ich nie widzi; zapis do cudzej organizacji odrzucony', async () => {
      await issueToken(orgA.users.e1);

      expect(await prisma.reportAddinToken.count()).toBe(0);
      expect(await tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => tx.reportAddinToken.count({ where: { organizationId: orgA.organizationId } }))).toBe(0);
      expect(await tenantPrisma.runCrossOrgQuery((tx) => tx.reportAddinToken.count({ where: { organizationId: orgA.organizationId } }))).toBe(0);
      await expect(
        tenantPrisma.runInOrgContext(orgB.organizationId, (tx) =>
          tx.reportAddinToken.create({
            data: { organizationId: orgA.organizationId, userId: orgA.users.e1.id, tokenHash: sha256Hex('x'), expiresAt: new Date(Date.now() + DAY) },
          }),
        ),
      ).rejects.toThrow();
    });

    it('złożony FK: token nie może wskazywać osoby z innej organizacji', async () => {
      await expect(
        owner.reportAddinToken.create({
          data: { organizationId: orgA.organizationId, userId: orgB.users.b1.id, tokenHash: sha256Hex('fk'), expiresAt: new Date(Date.now() + DAY) },
        }),
      ).rejects.toThrow();
    });
  });
});
