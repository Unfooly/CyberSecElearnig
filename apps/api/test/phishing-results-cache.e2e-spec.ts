import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import request from 'supertest';
import { Role } from '@cyberszkolo/shared';
import { AppModule } from '../src/app.module';
import { AuthenticatedUser } from '../src/auth/interfaces/jwt-payload.interface';
import { EmailService } from '../src/email/email.service';
import { PhishingResultsService } from '../src/phishing/results/phishing-results.service';
import { sha256Hex } from '../src/phishing/token-hash';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

const HOUR = 3_600_000;
const JUSTIFICATION = 'Weryfikacja skuteczności szkoleń zgłaszania zagrożeń w organizacji.';

interface Org {
  organizationId: string;
  adminId: string;
  adminToken: string;
  users: Record<string, { id: string; token: string; recipientToken: string }>;
  campaignId: string;
}

// Agregaty wyników są odświeżane nie częściej niż raz na godzinę (ResultsSnapshotCache); widok osobowy bez opóźnienia.
// Ten spec WŁĄCZA cache (w testach domyślnie wyłączony) i sprawdza opóźnienie, wygasanie, izolację i świeżą autoryzację.
describe('Wyniki symulacji: migawka agregatów odświeżana co godzinę (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let results: PhishingResultsService;

  const suffix = Date.now();
  const domainSuffix = 'phishing-results-cache-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;
  let orgA: Org;
  let orgB: Org;

  beforeAll(async () => {
    process.env.PHISHING_EMAIL_DOMAIN = 'symulacje.example.test';
    process.env.RESULTS_CACHE_TTL_SECONDS = '3600';
    process.env.REDIS_KEY_PREFIX = `cache-e2e-${suffix}`;
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0); // patrz phishing-campaigns.e2e-spec.ts: równoległe żądania wymagają nasłuchującego serwera
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    results = app.get(PhishingResultsService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);
    orgA = await newOrg('a', ['a1', 'a2', 'a3', 'a4']);
    orgB = await newOrg('b', ['b1', 'b2', 'b3', 'b4']);
  }, 90_000);

  afterAll(async () => {
    delete process.env.RESULTS_CACHE_TTL_SECONDS;
    delete process.env.REDIS_KEY_PREFIX;
    delete process.env.PHISHING_EMAIL_DOMAIN;
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await app.close();
  });

  beforeEach(async () => {
    (app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> }).storage?.clear();
    // Migawka to stan na pełną godzinę (B-222). Chroni WYŁĄCZNIE przed przejściem granicy W TRAKCIE jednego testu z prawdziwym
    // zegarem (zgłoszenie i odczyty "przed/po" w tym samym teście). Testy, które sprawdzają stan po zgłoszeniu z WCZEŚNIEJSZEGO
    // testu, liczą okno od znacznika zgłoszenia (`windowOf`), a nie od zegara - granica między testami ich nie psuje.
    const toBoundary = HOUR - (Date.now() % HOUR);
    if (toBoundary < 30_000) await new Promise((resolve) => setTimeout(resolve, toBoundary + 1000));
  }, 60_000);

  const nextWindow = () => new Date(Math.floor(Date.now() / HOUR) * HOUR + HOUR);
  /** Ostatni początek okna migawki PRZED chwilą `date` (−1 ms: zdarzenie dokładnie na granicy należy już do okna, które ona otwiera). */
  const windowOf = (date: Date) => new Date(Math.floor((date.getTime() - 1) / HOUR) * HOUR);
  /** Znacznik zgłoszenia odbiorcy z bazy (zapisany przez API z prawdziwego zegara). */
  const reportedAtOf = async (org: Org, member: string) => {
    const recipient = await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaignRecipient.findFirst({ where: { organizationId: org.organizationId, userId: org.users[member].id }, select: { reportedAt: true } }),
    );
    return recipient!.reportedAt!;
  };

  async function newOrg(label: string, members: string[]): Promise<Org> {
    const { body } = await registerVerified(app, tenantPrisma, { email: email(label), password: DEFAULT_TEST_PASSWORD });
    const admin = await tenantPrisma.runAuthLookup({ email: email(label) });
    const organizationId = admin!.organizationId;
    const department = await tenantPrisma.runInOrgContext(organizationId, (tx) => tx.department.create({ data: { organizationId, name: 'Ops' } }));
    const campaign = await tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.phishingCampaign.create({
        data: {
          organizationId,
          name: `Kampania ${label}`,
          status: 'COMPLETED',
          audienceType: 'ALL',
          templateName: 'Kurier',
          subject: 'Twoja paczka czeka',
          bodyHtml: '<p><a href="{{trackingLink}}">x</a></p>',
          lessonHtml: '<p>l</p>',
          senderName: 'Kurier',
          senderLocalPart: 'kurier',
          windowStart: new Date(Date.now() - 5 * HOUR),
          windowEnd: new Date(Date.now() + 5 * HOUR),
          createdByEmail: email(label),
        },
      }),
    );
    const users: Org['users'] = {};
    for (const member of members) {
      const user = await tenantPrisma.runInOrgContext(organizationId, async (tx) =>
        tx.user.create({
          data: {
            organizationId,
            email: email(`${label}-${member}`),
            passwordHash: await bcrypt.hash(DEFAULT_TEST_PASSWORD, 4),
            role: 'EMPLOYEE',
            status: 'ACTIVE',
            emailVerifiedAt: new Date(),
            departmentId: department.id,
          },
        }),
      );
      const recipientToken = randomBytes(32).toString('base64url');
      await tenantPrisma.runInOrgContext(organizationId, (tx) =>
        tx.phishingCampaignRecipient.create({
          data: {
            organizationId,
            campaignId: campaign.id,
            userId: user.id,
            departmentId: department.id,
            departmentName: 'Ops',
            scheduledAt: new Date(Date.now() - 4 * HOUR),
            claimedAt: new Date(Date.now() - 4 * HOUR),
            sentAt: new Date(Date.now() - 4 * HOUR),
            // Migawka to stan na pełną godzinę i pomija odbiorców dodanych później (B-222) - fixtura "sprzed czterech godzin".
            createdAt: new Date(Date.now() - 4 * HOUR),
            tokenHash: sha256Hex(recipientToken),
          },
        }),
      );
      const login = await request(app.getHttpServer()).post('/auth/login').send({ email: email(`${label}-${member}`), password: DEFAULT_TEST_PASSWORD }).expect(200);
      users[member] = { id: user.id, token: login.body.accessToken, recipientToken };
    }
    return { organizationId, adminId: admin!.id, adminToken: body.accessToken, users, campaignId: campaign.id };
  }

  const get = (token: string, path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);
  const asAdmin = (org: Org, label: string): AuthenticatedUser => ({ userId: org.adminId, organizationId: org.organizationId, role: Role.ORG_ADMIN, email: email(label) });
  const report = (org: Org, member: string) =>
    request(app.getHttpServer())
      .post('/threat-reports')
      .set('Authorization', `Bearer ${org.users[member].token}`)
      .send({ sender: 'Kurier <kurier@symulacje.example.test>', subject: 'Twoja paczka czeka', body: `https://f.example/t/${org.users[member].recipientToken}` })
      .expect(201);
  const reportedInOverview = async (org: Org) => ((await get(org.adminToken, '/phishing/results/overview').expect(200)).body.total.reported as number);

  it('agregaty NIE zmieniają się w oknie godziny (zgłoszenie nie jest widoczne w czasie rzeczywistym), a widok osobowy pokazuje je od razu', async () => {
    const first = await get(orgA.adminToken, '/phishing/results/overview').expect(200);
    expect(first.body.total).toMatchObject({ delivered: 4, reported: 0 });
    await get(orgA.adminToken, `/phishing/results/campaigns/${orgA.campaignId}/departments`).expect(200); // rozgrzewa też migawkę kampanii

    await report(orgA, 'a1');

    // Agregaty: nadal stan sprzed zgłoszenia (przegląd, kampania i KPI dashboardu z tej samej godziny).
    expect(await reportedInOverview(orgA)).toBe(0);
    const campaign = await get(orgA.adminToken, `/phishing/results/campaigns/${orgA.campaignId}/departments`).expect(200);
    expect(campaign.body.total.reported).toBe(0);
    expect((await get(orgA.adminToken, '/dashboard/overview').expect(200)).body.phishingReportRate).toBe(0);
    expect(new Date(first.body.dataAsOf).getTime()).toBe(new Date((await get(orgA.adminToken, '/phishing/results/overview').expect(200)).body.dataAsOf).getTime());
    // Widok osobowy (audytowany) - bez opóźnienia.
    await request(app.getHttpServer()).post('/phishing/results/settings/personal-results').set('Authorization', `Bearer ${orgA.adminToken}`).send({ enabled: true, justification: JUSTIFICATION }).expect(200);
    const people = await get(orgA.adminToken, `/phishing/results/campaigns/${orgA.campaignId}/people?filter=REPORTED`).expect(200);
    expect(people.body.map((p: { email: string }) => p.email)).toEqual([email('a-a1')]);
  });

  it('zgłoszenie jest widoczne od następnej pełnej godziny (także KPI); dataAsOf to zawsze pełna godzina', async () => {
    const view = await get(orgA.adminToken, '/phishing/results/overview').expect(200);
    expect(new Date(view.body.dataAsOf).getTime() % HOUR).toBe(0); // stan na pełną godzinę (B-222)

    // Okno liczone od chwili zgłoszenia z testu 1 (nie od zegara): wynik nie zależy od tego, czy w międzyczasie minęła pełna godzina.
    const reportWindow = windowOf(await reportedAtOf(orgA, 'a1'));
    const stale = await results.overview(asAdmin(orgA, 'a'), new Date(reportWindow.getTime() + HOUR - 1000));
    const fresh = await results.overview(asAdmin(orgA, 'a'), new Date(reportWindow.getTime() + HOUR));

    expect(stale.total?.reported).toBe(0);
    expect(stale.dataAsOf.getTime()).toBe(reportWindow.getTime());
    expect(fresh.total).toMatchObject({ reported: 1, delivered: 4 });
    expect(fresh.dataAsOf.getTime()).toBe(reportWindow.getTime() + HOUR);
    const kpi = await results.susceptibilityKpi(orgA.organizationId, new Date(reportWindow.getTime() + HOUR + 1000));
    expect(kpi.reportRate).toBe(25);
  });

  it('wspólna faza (B-222): przegląd, strona kampanii i lista kampanii liczone w różnych minutach godziny dają ten sam dataAsOf i ten sam stan', async () => {
    const admin = asAdmin(orgA, 'a');
    const windowStart = new Date(nextWindow().getTime() + 2 * HOUR); // okno, którego żaden wcześniejszy test nie rozgrzał
    const at = (minutes: number) => new Date(windowStart.getTime() + minutes * 60_000);
    // Zdarzenia "w trakcie" okna: zgłoszenie a2 (10. min), kliknięcie i formularz a3 (20./21. min), wysyłka do a4 (20. min).
    // Mają być niewidoczne we WSZYSTKICH widokach tej godziny, także liczonych później - każda miara osobno (także SQL listy).
    const setRecipient = (member: string, data: Record<string, Date | null>) =>
      tenantPrisma.runInOrgContext(orgA.organizationId, (tx) =>
        tx.phishingCampaignRecipient.updateMany({ where: { organizationId: orgA.organizationId, userId: orgA.users[member].id }, data }),
      );
    await setRecipient('a2', { reportedAt: at(10) });
    await setRecipient('a3', { clickedAt: at(20), submittedAt: at(21) });
    await setRecipient('a4', { sentAt: at(20) });
    try {
      const overview = await results.overview(admin, at(5));
      const campaign = await results.campaignDepartments(admin, orgA.campaignId, at(30));
      const list = await results.campaignListResults(admin, at(55));
      const listed = list.results.get(orgA.campaignId);

      expect([overview.dataAsOf, campaign.dataAsOf, list.dataAsOf, listed?.dataAsOf].map((date) => date?.getTime())).toEqual(Array(4).fill(windowStart.getTime()));
      const before = { delivered: 3, clicked: 0, submitted: 0, reported: 1 };
      expect(overview.total).toMatchObject(before);
      expect(campaign.total).toMatchObject(before);
      expect(listed).toMatchObject(before);

      // Następna godzina: wszystkie widoki przechodzą razem na nowy stan (ze wszystkimi zdarzeniami z poprzedniej godziny).
      const nextOverview = await results.overview(admin, at(61));
      const nextList = await results.campaignListResults(admin, at(119));
      expect(nextOverview.dataAsOf.getTime()).toBe(at(60).getTime());
      expect(nextList.dataAsOf.getTime()).toBe(at(60).getTime());
      const after = { delivered: 4, clicked: 1, submitted: 1, reported: 2 };
      expect(nextOverview.total).toMatchObject(after);
      expect(nextList.results.get(orgA.campaignId)).toMatchObject(after);
    } finally {
      await setRecipient('a2', { reportedAt: null });
      await setRecipient('a3', { clickedAt: null, submittedAt: null });
      await setRecipient('a4', { sentAt: new Date(Date.now() - 4 * HOUR) });
    }
  });

  it('izolacja A/B: migawka organizacji A nigdy nie jest serwowana organizacji B; kampania A dla admina B to 404 także przy rozgrzanym cache', async () => {
    await get(orgA.adminToken, '/phishing/results/overview').expect(200);
    await get(orgA.adminToken, `/phishing/results/campaigns/${orgA.campaignId}/departments`).expect(200);

    const b = await get(orgB.adminToken, '/phishing/results/overview').expect(200);

    expect(b.body.total).toMatchObject({ delivered: 4, reported: 0 });
    await get(orgB.adminToken, `/phishing/results/campaigns/${orgA.campaignId}/departments`).expect(404);
    await report(orgB, 'b1');
    expect(await reportedInOverview(orgB)).toBe(0); // własna migawka B też trzyma godzinę
    // Migawki się nie mieszają: w następnej godzinie A ma 1 zgłoszenie (a1), a B w bieżącej nadal 0.
    expect((await results.overview(asAdmin(orgA, 'a'), nextWindow())).total?.reported).toBe(1);
    expect(await reportedInOverview(orgB)).toBe(0);
  });

  it('autoryzacja NIE jest cache\'owana: degradacja i dezaktywacja konta działają od razu, mimo rozgrzanej migawki', async () => {
    const manager = orgA.users.a2;
    await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.user.update({ where: { id: manager.id }, data: { role: 'DEPARTMENT_MANAGER' } }));
    const login = await request(app.getHttpServer()).post('/auth/login').send({ email: email('a-a2'), password: DEFAULT_TEST_PASSWORD }).expect(200);
    await get(login.body.accessToken, '/phishing/results/overview').expect(200); // manager widzi swój dział z migawki
    await get(orgA.adminToken, '/phishing/results/overview').expect(200);

    await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.user.update({ where: { id: manager.id }, data: { role: 'EMPLOYEE' } }));
    await get(login.body.accessToken, '/phishing/results/overview').expect(403);

    await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.user.update({ where: { id: orgA.adminId }, data: { status: 'INVITED' } }));
    await get(orgA.adminToken, '/phishing/results/overview').expect(403);
    await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.user.update({ where: { id: orgA.adminId }, data: { status: 'ACTIVE' } }));
  });

  it('kierownik działu widzi swój wiersz z tej samej migawki (bez sumy organizacji)', async () => {
    const manager = orgB.users.b2;
    await tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => tx.user.update({ where: { id: manager.id }, data: { role: 'DEPARTMENT_MANAGER' } }));
    const login = await request(app.getHttpServer()).post('/auth/login').send({ email: email('b-b2'), password: DEFAULT_TEST_PASSWORD }).expect(200);

    const view = await get(login.body.accessToken, '/phishing/results/overview').expect(200);

    expect(view.body.scope).toBe('DEPARTMENT');
    expect(view.body.total).toBeNull();
    expect(view.body.departments).toEqual([expect.objectContaining({ name: 'Ops', delivered: 4 })]);
    expect(view.body.dataAsOf).toEqual(expect.any(String));
    // Liczba zgłoszeń względem okna zgłoszenia b1 (test izolacji), nie zegara: w jego godzinie 0, od następnej 1.
    const managerUser: AuthenticatedUser = { userId: manager.id, organizationId: orgB.organizationId, role: Role.DEPARTMENT_MANAGER, email: email('b-b2') };
    const reportWindow = windowOf(await reportedAtOf(orgB, 'b1'));
    expect((await results.overview(managerUser, reportWindow)).departments).toEqual([expect.objectContaining({ name: 'Ops', delivered: 4, reported: 0 })]);
    expect((await results.overview(managerUser, new Date(reportWindow.getTime() + HOUR))).departments).toEqual([expect.objectContaining({ reported: 1 })]);
  });
});
