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
import { ORGANIZATION_DAILY_LIMIT, USER_DAILY_LIMIT } from '../src/threat-reports/analysis/mail-analysis.service';
import { MailAnalysisOutcome, MailAnalyzer, MailAnalyzerUnavailableError, MailForAnalysis } from '../src/threat-reports/analysis/mail-analyzer';
import { DEFAULT_TEST_PASSWORD, createVerifiedUser } from './helpers/auth';

const DAY = 24 * 3_600_000;
const SENDER_DOMAIN = 'symulacje.example.test';

/** Atrapa dostawcy AI: zapamiętuje, co dostała, i zwraca zaprogramowany wynik. */
class FakeMailAnalyzer extends MailAnalyzer {
  configured = true;
  calls: MailForAnalysis[] = [];
  next: () => Promise<MailAnalysisOutcome> = async () => ({ kind: 'ok', json: '{"level":"high","reasons":["Domena nadawcy udaje PayPal."]}' });
  isConfigured(): boolean {
    return this.configured;
  }
  analyze(mail: MailForAnalysis): Promise<MailAnalysisOutcome> {
    this.calls.push(mail);
    return this.next();
  }
}

/**
 * „Sprawdź maila” → „Oceń dokładniej (AI)” (D-288): trasa wyłącznie dla tokenu dodatku, ocena włączana przez ORG_ADMIN (domyślnie
 * wyłączona), limity per osoba i organizacja w bazie, nic z treści nie jest zapisywane; zgłoszenie „po analizie” trafia do wyników.
 */
describe('Ocena maila przez AI w dodatku (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let owner: PrismaClient;
  const analyzer = new FakeMailAnalyzer();

  const suffix = Date.now();
  const domainSuffix = 'mail-analysis-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label}.${domainSuffix}`;

  type Org = { organizationId: string; campaignId: string; adminJwt: string; employeeId: string; employeeJwt: string };
  let orgA: Org;
  let orgB: Org;

  beforeAll(async () => {
    process.env.PHISHING_EMAIL_DOMAIN = SENDER_DOMAIN;
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailAnalyzer)
      .useValue(analyzer)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0); // równoległe żądania wymagają nasłuchującego serwera (CLAUDE.md, reguła 9)
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);
    owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    orgA = await newOrg('a');
    orgB = await newOrg('b');
  }, 60_000);

  afterAll(async () => {
    delete process.env.PHISHING_EMAIL_DOMAIN;
    await owner?.$disconnect();
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await app.close();
  });

  beforeEach(async () => {
    (app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> }).storage?.clear();
    analyzer.configured = true;
    analyzer.calls = [];
    analyzer.next = async () => ({ kind: 'ok', json: '{"level":"high","reasons":["Domena nadawcy udaje PayPal."]}' });
    await owner.organization.updateMany({ where: { id: { in: [orgA.organizationId, orgB.organizationId] } }, data: { mailAnalysisAiEnabled: false } });
  });

  afterEach(async () => {
    const organizationIds = [orgA.organizationId, orgB.organizationId];
    await owner.mailAnalysisRequest.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await owner.threatReport.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await owner.phishingCampaignRecipient.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await owner.reportAddinToken.deleteMany({ where: { organizationId: { in: organizationIds } } });
  });

  const server = () => app.getHttpServer();
  const login = async (address: string): Promise<string> =>
    (await request(server()).post('/auth/login').send({ email: address, password: DEFAULT_TEST_PASSWORD }).expect(200)).body.accessToken;

  async function newOrg(label: string): Promise<Org> {
    const adminEmail = email(label);
    const { organizationId } = await createVerifiedUser(app, tenantPrisma, { email: adminEmail, password: DEFAULT_TEST_PASSWORD });
    const employeeEmail = email(`${label}-e1`);
    const employee = await tenantPrisma.runInOrgContext(organizationId, async (tx) =>
      tx.user.create({
        data: { organizationId, email: employeeEmail, passwordHash: await bcrypt.hash(DEFAULT_TEST_PASSWORD, 4), role: 'EMPLOYEE', status: 'ACTIVE', emailVerifiedAt: new Date() },
      }),
    );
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
    return { organizationId, campaignId: campaign.id, adminJwt: await login(adminEmail), employeeId: employee.id, employeeJwt: await login(employeeEmail) };
  }

  const issueToken = async (org: Org): Promise<string> =>
    (await request(server()).post('/report-tokens').set('Authorization', `Bearer ${org.employeeJwt}`).expect(201)).body.token;
  const enableAi = (org: Org, enabled = true) =>
    request(server()).patch('/organization/settings').set('Authorization', `Bearer ${org.adminJwt}`).send({ mailAnalysisAiEnabled: enabled }).expect(200);
  const analyze = (token: string, body: Record<string, unknown> = MAIL) =>
    request(server()).post('/threat-reports/addin/analyze').set('X-Report-Token', token).send(body);
  const MAIL = {
    sender: 'PayPal <service@paypa1.com>',
    subject: 'Twoje konto zostanie zablokowane',
    body: 'Zaloguj się w ciągu 24 godzin.',
    headers: 'To: anna@firma.example\r\nAuthentication-Results: dmarc=fail action=none\r\nFrom: PayPal <service@paypa1.com>',
    links: [{ href: 'https://evil.example/login', text: 'https://www.paypal.com' }],
  };
  const requestRows = (org: Org) =>
    tenantPrisma.runInOrgContext(org.organizationId, (tx) => tx.mailAnalysisRequest.findMany({ where: { organizationId: org.organizationId } }));

  it('domyślnie wyłączona: /me mówi aiAnalysis=false, ocena = 403 bez wywołania dostawcy i bez wiersza limitu', async () => {
    const token = await issueToken(orgA);
    expect((await request(server()).get('/threat-reports/addin/me').set('X-Report-Token', token).expect(200)).body.aiAnalysis).toBe(false);

    const response = await analyze(token).expect(403);
    expect(response.body.code).toBe('MAIL_ANALYSIS_DISABLED');
    expect(analyzer.calls).toHaveLength(0);
    expect(await requestRows(orgA)).toHaveLength(0);
  });

  it('włączona przez ORG_ADMIN (wpis w dzienniku ustawień): ocena wraca, do dostawcy idą tylko nagłówki nadawcy, nic z treści nie jest zapisane', async () => {
    await enableAi(orgA);
    const audit = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) =>
      tx.organizationSettingsAudit.findMany({ where: { organizationId: orgA.organizationId, kind: 'MAIL_ANALYSIS_AI' } }),
    );
    expect(audit.map((entry) => entry.newValue)).toEqual([{ enabled: true }]);
    const token = await issueToken(orgA);
    expect((await request(server()).get('/threat-reports/addin/me').set('X-Report-Token', token).expect(200)).body.aiAnalysis).toBe(true);

    const response = await analyze(token).expect(200);

    expect(response.body).toEqual({ level: 'high', reasons: ['Domena nadawcy udaje PayPal.'] });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(analyzer.calls).toHaveLength(1);
    expect(analyzer.calls[0].headers).toBe('Authentication-Results: dmarc=fail action=none\nFrom: PayPal <service@paypa1.com>');
    expect(analyzer.calls[0].links).toEqual(MAIL.links);
    const rows = await requestRows(orgA);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(['createdAt', 'id', 'organizationId', 'userId']);
    expect(await owner.threatReport.count({ where: { organizationId: orgA.organizationId } })).toBe(0);
  });

  it('izolacja: włączenie w organizacji A nie włącza B; token z B nie korzysta z ustawienia ani limitu A', async () => {
    await enableAi(orgA);
    const tokenB = await issueToken(orgB);
    expect((await analyze(tokenB).expect(403)).body.code).toBe('MAIL_ANALYSIS_DISABLED');
    expect(await requestRows(orgA)).toHaveLength(0);
  });

  it('limit organizacji (200 na dobę) liczy tylko jej wiersze: wyczerpany w B nie blokuje A; w B kolejna ocena 429 bez wywołania dostawcy', async () => {
    await enableAi(orgA);
    await enableAi(orgB);
    const now = Date.now();
    // Wiersze innej osoby z B (admina) - pracownik B ma wolny własny limit, blokuje go wyłącznie limit organizacji.
    const adminB = await owner.user.findFirstOrThrow({ where: { organizationId: orgB.organizationId, role: 'ORG_ADMIN' }, select: { id: true } });
    await owner.mailAnalysisRequest.createMany({
      data: Array.from({ length: ORGANIZATION_DAILY_LIMIT }, (_value, index) => ({
        organizationId: orgB.organizationId,
        userId: adminB.id,
        createdAt: new Date(now - 2 * 3_600_000 - index * 1000),
      })),
    });

    const limited = (await analyze(await issueToken(orgB)).expect(429)).body;
    expect(limited.code).toBe('MAIL_ANALYSIS_LIMIT');
    expect(limited.message).toContain('organizacja');
    expect(analyzer.calls).toHaveLength(0);
    await analyze(await issueToken(orgA)).expect(200);
  });

  it('wiersze limitu starsze niż doba nic nie liczą i są usuwane przy kolejnej ocenie w organizacji', async () => {
    await enableAi(orgA);
    await owner.mailAnalysisRequest.createMany({
      data: Array.from({ length: USER_DAILY_LIMIT }, () => ({ organizationId: orgA.organizationId, userId: orgA.employeeId, createdAt: new Date(Date.now() - 2 * DAY) })),
    });
    await analyze(await issueToken(orgA)).expect(200);
    expect(await requestRows(orgA)).toHaveLength(1);
  });

  it('bez tokenu dodatku, z JWT panelu albo z nieznanym tokenem: 401 bez wywołania dostawcy', async () => {
    await enableAi(orgA);
    await request(server()).post('/threat-reports/addin/analyze').send(MAIL).expect(401);
    await request(server()).post('/threat-reports/addin/analyze').set('Authorization', `Bearer ${orgA.employeeJwt}`).send(MAIL).expect(401);
    await analyze(randomBytes(32).toString('base64url')).expect(401);
    expect(analyzer.calls).toHaveLength(0);
  });

  it('limit osoby (5 na dobę): oceny sprzed kilku godzin liczą się, starsze niż doba nie; kolejna 429 bez wywołania dostawcy', async () => {
    await enableAi(orgA);
    const now = Date.now();
    await owner.mailAnalysisRequest.createMany({
      data: [
        ...Array.from({ length: USER_DAILY_LIMIT - 1 }, (_value, index) => ({ organizationId: orgA.organizationId, userId: orgA.employeeId, createdAt: new Date(now - (index + 2) * 3_600_000) })),
        { organizationId: orgA.organizationId, userId: orgA.employeeId, createdAt: new Date(now - DAY - 60_000) },
      ],
    });
    const token = await issueToken(orgA);
    await analyze(token).expect(200);
    const limited = (await analyze(token).expect(429)).body;
    expect(limited).toMatchObject({ code: 'MAIL_ANALYSIS_LIMIT', message: `Wykorzystano dzienny limit ${USER_DAILY_LIMIT} ocen AI. Spróbuj jutro.` });
    expect(analyzer.calls).toHaveLength(1);
  });

  it('limit osoby: równoległe żądania nie przekraczają limitu; wyczerpany limit osoby z A nie dotyczy B', async () => {
    await enableAi(orgA);
    const token = await issueToken(orgA);
    const results = await Promise.allSettled(Array.from({ length: USER_DAILY_LIMIT + 5 }, () => analyze(token)));
    const statuses = results.map((result) => (result.status === 'fulfilled' ? result.value.status : 0));
    expect(statuses.filter((status) => status === 200)).toHaveLength(USER_DAILY_LIMIT);
    expect(statuses.filter((status) => status === 429)).toHaveLength(5);
    expect(analyzer.calls).toHaveLength(USER_DAILY_LIMIT);

    // Izolacja limitu: wyczerpany limit osoby z A nie dotyczy B, a B widzi wyłącznie swoje wiersze.
    await enableAi(orgB);
    await analyze(await issueToken(orgB)).expect(200);
    const rowsB = await requestRows(orgB);
    expect(rowsB).toHaveLength(1);
    expect(rowsB[0].userId).toBe(orgB.employeeId);
    expect(await tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => tx.mailAnalysisRequest.count())).toBe(1);
  });

  it('awaria dostawcy: 503 i zwolniony limit; odmowa albo zła odpowiedź modelu: 422 (limit zużyty); poziom „safe” odrzucony', async () => {
    await enableAi(orgA);
    const token = await issueToken(orgA);
    analyzer.next = async () => {
      throw new MailAnalyzerUnavailableError();
    };
    expect((await analyze(token).expect(503)).body.code).toBe('MAIL_ANALYSIS_UNAVAILABLE');
    expect(await requestRows(orgA)).toHaveLength(0);

    analyzer.next = async () => ({ kind: 'refused' });
    expect((await analyze(token).expect(422)).body.code).toBe('MAIL_ANALYSIS_FAILED');
    analyzer.next = async () => ({ kind: 'ok', json: '{"level":"safe","reasons":["Wiadomość jest bezpieczna."]}' });
    await analyze(token).expect(422);
    expect(await requestRows(orgA)).toHaveLength(2);

    analyzer.configured = false;
    await analyze(token).expect(503);
  });

  it('walidacja: za długa treść i za dużo linków = 400 bez wywołania dostawcy', async () => {
    await enableAi(orgA);
    const token = await issueToken(orgA);
    await analyze(token, { ...MAIL, body: 'x'.repeat(20_001) }).expect(400);
    await analyze(token, { ...MAIL, links: Array.from({ length: 31 }, () => ({ href: 'https://a.example', text: 'a' })) }).expect(400);
    expect(analyzer.calls).toHaveLength(0);
  });

  it('zgłoszenie „po analizie” z dodatku: zapisane przy zgłoszeniu i odbiorcy symulacji; z formularza w panelu - ignorowane', async () => {
    const trackingToken = randomBytes(32).toString('base64url');
    const recipient = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) =>
      tx.phishingCampaignRecipient.create({
        data: {
          organizationId: orgA.organizationId,
          campaignId: orgA.campaignId,
          userId: orgA.employeeId,
          scheduledAt: new Date(Date.now() - 60_000),
          claimedAt: new Date(),
          sentAt: new Date(),
          tokenHash: sha256Hex(trackingToken),
        },
      }),
    );
    const token = await issueToken(orgA);
    const report = await request(server())
      .post('/threat-reports/addin')
      .set('X-Report-Token', token)
      .send({ sender: 'Kurier', subject: 'Twoja paczka', body: `Odbierz: https://landing.example/t/${trackingToken}`, afterAnalysis: true })
      .expect(201);
    expect(report.body.isSimulation).toBe(true);
    const row = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.phishingCampaignRecipient.findFirstOrThrow({ where: { id: recipient.id } }));
    expect(row.reportedAfterAnalysis).toBe(true);
    const fromAddin = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.threatReport.findFirstOrThrow({ where: { id: report.body.id } }));
    expect(fromAddin.afterAnalysis).toBe(true);

    const web = await request(server())
      .post('/threat-reports')
      .set('Authorization', `Bearer ${orgA.adminJwt}`)
      .send({ sender: 'Obcy <x@evil.example>', subject: 'Faktura', afterAnalysis: true })
      .expect(201);
    const stored = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.threatReport.findFirstOrThrow({ where: { id: web.body.id } }));
    expect(stored.afterAnalysis).toBe(false);
  });
});
