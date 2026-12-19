import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { MAX_CAMPAIGN_DRAFTS } from '../src/phishing/campaigns/campaign-drafts.service';
import { PhishingSendQueue, SendQueueItem } from '../src/phishing/campaigns/phishing-send-queue';
import { PhishingMailMessage, PhishingMailTransport } from '../src/phishing/transport/phishing-mail-transport';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

class FakeQueue extends PhishingSendQueue {
  enqueued: SendQueueItem[] = [];
  async enqueue(items: SendQueueItem[]) {
    this.enqueued.push(...items);
  }
  async remove() {
    // szkice niczego nie usuwają z kolejki
  }
}

class FakeTransport extends PhishingMailTransport {
  readonly name = 'fake';
  sent: PhishingMailMessage[] = [];
  async send(message: PhishingMailMessage) {
    this.sent.push(message);
    return { providerMessageId: 'provider-1' };
  }
}

const HOUR = 3_600_000;

/**
 * Szkice kampanii (D-357): `phishing_campaign_drafts` pod RLS organizacji, bez wyjątków od Zasady nr 1. Szkic nic nie wysyła;
 * uruchomienie kampanii z `draftId` usuwa szkic w transakcji tworzenia.
 */
describe('Szkice kampanii symulacji (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  const queue = new FakeQueue();
  const transport = new FakeTransport();

  const suffix = Date.now();
  const domainSuffix = 'phishing-drafts-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label}.${domainSuffix}`;

  type Org = { token: string; organizationId: string; departmentId: string; userId: string; invitedId: string };
  let orgA: Org;
  let orgB: Org;

  beforeAll(async () => {
    process.env.PHISHING_EMAIL_DOMAIN = 'symulacje.example.test';
    process.env.PHISHING_LANDING_BASE_URL = 'https://landing.example.test';
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PhishingSendQueue)
      .useValue(queue)
      .overrideProvider(PhishingMailTransport)
      .useValue(transport)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);

    orgA = await newOrg('a');
    orgB = await newOrg('b');
    await prisma.organization.updateMany({ where: { id: { in: [orgA.organizationId, orgB.organizationId] } }, data: { seatsLimit: 1000 } });
  });

  afterAll(async () => {
    delete process.env.PHISHING_EMAIL_DOMAIN;
    delete process.env.PHISHING_LANDING_BASE_URL;
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await app.close();
  });

  beforeEach(() => {
    clearThrottle();
    queue.enqueued = [];
    transport.sent = [];
  });

  afterEach(async () => {
    for (const org of [orgA, orgB]) {
      await tenantPrisma.runInOrgContext(org.organizationId, async (tx) => {
        await tx.phishingCampaignDraft.deleteMany({ where: { organizationId: org.organizationId } });
        await tx.phishingCampaign.deleteMany({ where: { organizationId: org.organizationId } });
      });
    }
  });

  function clearThrottle() {
    const storage = app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> };
    storage.storage?.clear();
  }

  async function addUser(organizationId: string, label: string, departmentId: string | null, role: 'EMPLOYEE' | 'DEPARTMENT_MANAGER' = 'EMPLOYEE', status: 'ACTIVE' | 'INVITED' = 'ACTIVE') {
    const user = await tenantPrisma.runInOrgContext(organizationId, async (tx) =>
      tx.user.create({
        data: { organizationId, email: email(label), passwordHash: await bcrypt.hash(DEFAULT_TEST_PASSWORD, 4), role, status, departmentId, emailVerifiedAt: new Date() },
      }),
    );
    return user.id;
  }

  async function newOrg(label: string): Promise<Org> {
    const credentials = { email: email(label), password: DEFAULT_TEST_PASSWORD };
    const { body } = await registerVerified(app, tenantPrisma, credentials);
    const admin = await tenantPrisma.runAuthLookup({ email: credentials.email });
    const organizationId = admin!.organizationId;
    const department = await tenantPrisma.runInOrgContext(organizationId, (tx) => tx.department.create({ data: { organizationId, name: `Dział ${label}` } }));
    const userId = await addUser(organizationId, `${label}-pracownik`, department.id);
    const invitedId = await addUser(organizationId, `${label}-zaproszony`, null, 'EMPLOYEE', 'INVITED');
    return { token: body.accessToken, organizationId, departmentId: department.id, userId, invitedId };
  }

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());
  const get = (token: string, path: string) => http().get(path).set(auth(token));
  const post = (token: string, path: string, body: unknown = {}) => http().post(path).set(auth(token)).send(body as object);
  const put = (token: string, path: string, body: unknown = {}) => http().put(path).set(auth(token)).send(body as object);
  const del = (token: string, path: string) => http().delete(path).set(auth(token));
  const DRAFTS = '/phishing/campaign-drafts';

  async function kurierTemplateId(token = orgA.token) {
    const list = await get(token, '/phishing/templates').expect(200);
    return list.body.find((t: { key: string }) => t.key === 'kurier').id as string;
  }

  const draftsInDb = (org: Org) =>
    tenantPrisma.runInOrgContext(org.organizationId, (tx) => tx.phishingCampaignDraft.findMany({ where: { organizationId: org.organizationId } }));

  describe('dostęp i uprawnienia', () => {
    it('bez tokenu 401; EMPLOYEE i DEPARTMENT_MANAGER 403 na każdym endpoincie szkiców', async () => {
      await addUser(orgA.organizationId, 'a-kierownik', orgA.departmentId, 'DEPARTMENT_MANAGER');
      const login = async (label: string) => (await http().post('/auth/login').send({ email: email(label), password: DEFAULT_TEST_PASSWORD }).expect(200)).body.accessToken as string;
      const employeeToken = await login('a-pracownik');
      const managerToken = await login('a-kierownik');
      const draft = (await post(orgA.token, DRAFTS, { name: 'Szkic' }).expect(201)).body;

      const calls: ['get' | 'post' | 'put' | 'delete', string][] = [
        ['get', DRAFTS],
        ['post', DRAFTS],
        ['get', `${DRAFTS}/${draft.id}`],
        ['put', `${DRAFTS}/${draft.id}`],
        ['delete', `${DRAFTS}/${draft.id}`],
      ];
      for (const [method, path] of calls) {
        const call = (token?: string) => {
          const req = method === 'get' || method === 'delete' ? http()[method](path) : http()[method](path).send({});
          return token ? req.set(auth(token)) : req;
        };
        expect([method, path, (await call()).status]).toEqual([method, path, 401]);
        expect([method, path, (await call(employeeToken)).status]).toEqual([method, path, 403]);
        expect([method, path, (await call(managerToken)).status]).toEqual([method, path, 403]);
      }
      expect(await draftsInDb(orgA)).toHaveLength(1); // nic się nie zmieniło
    });

    it('organizacja PENDING (niezweryfikowana domena): 403 na szkicach', async () => {
      const { body } = await registerVerified(app, tenantPrisma, { email: email('pending'), password: DEFAULT_TEST_PASSWORD }, { activateOrganization: false });
      for (const response of [await get(body.accessToken, DRAFTS), await post(body.accessToken, DRAFTS, { name: 'x' })]) {
        expect([response.status, response.body.code]).toEqual([403, 'ORGANIZATION_PENDING_DOMAIN_VERIFICATION']);
      }
    });
  });

  describe('zapis i odczyt', () => {
    it('pusty szkic, potem uzupełnianie polami; lista bez identyfikatorów osób, szczegóły z osobami i działami', async () => {
      const created = (await post(orgA.token, DRAFTS, {}).expect(201)).body;
      expect(created).toMatchObject({ name: '', templateId: null, audienceType: 'ALL', departmentIds: [], users: [], windowStart: null, windowEnd: null });
      expect(Object.keys(created).sort()).toEqual(['audienceType', 'departmentIds', 'id', 'name', 'templateId', 'updatedAt', 'users', 'windowEnd', 'windowStart']);

      const templateId = await kurierTemplateId();
      const windowStart = new Date(Date.now() + HOUR).toISOString();
      const windowEnd = new Date(Date.now() + 3 * HOUR).toISOString();
      const updated = (
        await put(orgA.token, `${DRAFTS}/${created.id}`, { name: '  Kampania Q1  ', templateId, audience: { type: 'USERS', userIds: [orgA.userId] }, windowStart, windowEnd }).expect(200)
      ).body;
      expect(updated).toMatchObject({ id: created.id, name: 'Kampania Q1', templateId, audienceType: 'USERS', departmentIds: [], windowStart, windowEnd });
      expect(updated.users).toEqual([{ id: orgA.userId, email: email('a-pracownik'), firstName: null, lastName: null, department: { id: orgA.departmentId, name: 'Dział a' } }]);

      // Częściowa aktualizacja: samo okno wyczyszczone, reszta zostaje.
      const partial = (await put(orgA.token, `${DRAFTS}/${created.id}`, { windowStart: null, windowEnd: null }).expect(200)).body;
      expect(partial).toMatchObject({ name: 'Kampania Q1', templateId, audienceType: 'USERS', windowStart: null, windowEnd: null });
      expect(partial.users).toHaveLength(1);

      const list = (await get(orgA.token, DRAFTS).expect(200)).body;
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ id: created.id, name: 'Kampania Q1', templateId, templateName: expect.any(String), audienceType: 'USERS', departmentCount: 0, userCount: 1 });
      expect(Object.keys(list[0]).sort()).toEqual(['audienceType', 'departmentCount', 'id', 'name', 'templateId', 'templateName', 'updatedAt', 'userCount', 'windowEnd', 'windowStart']);
      expect(JSON.stringify(list)).not.toContain(orgA.userId);
      expect((await get(orgA.token, `${DRAFTS}/${created.id}`).expect(200)).body).toEqual(partial);
    });

    it('zmiana rodzaju grona czyści listy poprzedniego rodzaju; działy zapisane dla DEPARTMENTS', async () => {
      const draft = (await post(orgA.token, DRAFTS, { audience: { type: 'USERS', userIds: [orgA.userId] } }).expect(201)).body;
      const updated = (await put(orgA.token, `${DRAFTS}/${draft.id}`, { audience: { type: 'DEPARTMENTS', departmentIds: [orgA.departmentId] } }).expect(200)).body;
      expect(updated).toMatchObject({ audienceType: 'DEPARTMENTS', departmentIds: [orgA.departmentId], users: [] });
      const [row] = await draftsInDb(orgA);
      expect([row.userIds, row.departmentIds]).toEqual([[], [orgA.departmentId]]);
    });

    it('walidacja: nadmiarowe listy, nieznane pola, zły identyfikator, za długa nazwa, zła data => 400 i brak zapisu', async () => {
      const bodies: unknown[] = [
        { audience: { type: 'ALL', userIds: [orgA.userId] } },
        { audience: { type: 'USERS', departmentIds: [orgA.departmentId] } },
        { audience: { type: 'USERS', userIds: ['../x'] } },
        { organizationId: orgB.organizationId },
        { templateId: 'nie ma takiego' },
        { templateId: 'nieistniejacy-szablon' },
        { name: 'x'.repeat(121) },
        { name: 'zła\u0000nazwa' },
        // null tam, gdzie pole nie ma wartości pustej: 400, nie błąd serwera.
        { name: null },
        { audience: null },
        { audience: 'ALL' },
        { windowStart: 'jutro' },
        // Konto zaproszone (nieaktywne) nie może być odbiorcą - jak w kampanii.
        { audience: { type: 'USERS', userIds: [orgA.invitedId] } },
      ];
      for (const body of bodies) {
        expect([JSON.stringify(body), (await post(orgA.token, DRAFTS, body)).status]).toEqual([JSON.stringify(body), 400]);
      }
      expect(await draftsInDb(orgA)).toHaveLength(0);
    });

    it(`limit ${MAX_CAMPAIGN_DRAFTS} szkiców na organizację: kolejny => 409 TOO_MANY_DRAFTS, także przy równoległych zapisach`, async () => {
      await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) =>
        tx.phishingCampaignDraft.createMany({ data: Array.from({ length: MAX_CAMPAIGN_DRAFTS - 1 }, (_, index) => ({ organizationId: orgA.organizationId, name: `Szkic ${index}` })) }),
      );
      const results = await Promise.allSettled([1, 2, 3].map((n) => post(orgA.token, DRAFTS, { name: `Równoległy ${n}` })));
      const statuses = results.map((result) => (result.status === 'fulfilled' ? result.value.status : 0)).sort();
      expect(statuses).toEqual([201, 409, 409]);
      const refused = results.find((result) => result.status === 'fulfilled' && result.value.status === 409) as PromiseFulfilledResult<request.Response>;
      expect(refused.value.body.code).toBe('TOO_MANY_DRAFTS');
      expect(await draftsInDb(orgA)).toHaveLength(MAX_CAMPAIGN_DRAFTS);
      // Limit jest per organizacja.
      await post(orgB.token, DRAFTS, { name: 'Szkic B' }).expect(201);
    });

    it('usunięte konto i dział znikają ze szkicu przy odczycie; usunięty szablon = brak szablonu', async () => {
      const departmentId = (await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.department.create({ data: { organizationId: orgA.organizationId, name: 'Tymczasowy' } }))).id;
      const userId = await addUser(orgA.organizationId, `a-tymczasowy-${Date.now()}`, null);
      const template = (await post(orgA.token, `/phishing/templates/${await kurierTemplateId()}/clone`, { name: `Kopia do szkicu ${Date.now()}` }).expect(201)).body;
      const byUsers = (await post(orgA.token, DRAFTS, { templateId: template.id, audience: { type: 'USERS', userIds: [userId, orgA.userId] } }).expect(201)).body;
      const byDepartments = (await post(orgA.token, DRAFTS, { audience: { type: 'DEPARTMENTS', departmentIds: [departmentId, orgA.departmentId] } }).expect(201)).body;

      await tenantPrisma.runInOrgContext(orgA.organizationId, async (tx) => {
        await tx.user.deleteMany({ where: { id: userId, organizationId: orgA.organizationId } });
        await tx.department.deleteMany({ where: { id: departmentId, organizationId: orgA.organizationId } });
        await tx.phishingTemplate.deleteMany({ where: { id: template.id, organizationId: orgA.organizationId } });
      });

      const users = (await get(orgA.token, `${DRAFTS}/${byUsers.id}`).expect(200)).body;
      expect(users.users.map((user: { id: string }) => user.id)).toEqual([orgA.userId]);
      expect(users.templateId).toBeNull();
      expect((await get(orgA.token, `${DRAFTS}/${byDepartments.id}`).expect(200)).body.departmentIds).toEqual([orgA.departmentId]);
      const list = (await get(orgA.token, DRAFTS).expect(200)).body as { id: string; templateId: string | null; templateName: string | null; userCount: number; departmentCount: number }[];
      const listed = list.find((item) => item.id === byUsers.id)!;
      expect([listed.templateId, listed.templateName]).toEqual([null, null]);
      // Liczniki na liście liczą to samo, co pokaże kreator (bez usuniętych).
      expect(listed.userCount).toBe(1);
      expect(list.find((item) => item.id === byDepartments.id)!.departmentCount).toBe(1);
    });
  });

  describe('izolacja A/B', () => {
    it('organizacja B nie widzi, nie zmienia i nie usuwa szkicu organizacji A; nie zapisze cudzych identyfikatorów', async () => {
      const draft = (await post(orgA.token, DRAFTS, { name: 'Poufny szkic A', audience: { type: 'USERS', userIds: [orgA.userId] } }).expect(201)).body;

      expect((await get(orgB.token, DRAFTS).expect(200)).body).toEqual([]);
      for (const response of [
        await get(orgB.token, `${DRAFTS}/${draft.id}`),
        await put(orgB.token, `${DRAFTS}/${draft.id}`, { name: 'Przejęty' }),
        await del(orgB.token, `${DRAFTS}/${draft.id}`),
      ]) {
        expect([response.status, response.body.code]).toEqual([404, 'DRAFT_NOT_FOUND']);
      }
      // Cudze osoby, działy i szablon organizacji wyglądają jak nieistniejące - ten sam błąd.
      const templateA = (await post(orgA.token, `/phishing/templates/${await kurierTemplateId()}/clone`, { name: `Szablon A ${Date.now()}` }).expect(201)).body;
      for (const body of [
        { audience: { type: 'USERS', userIds: [orgA.userId] } },
        { audience: { type: 'DEPARTMENTS', departmentIds: [orgA.departmentId] } },
        { templateId: templateA.id },
      ]) {
        const response = await post(orgB.token, DRAFTS, body);
        expect([response.status, response.body.code]).toEqual([400, 'INVALID_DRAFT']);
      }
      expect(await draftsInDb(orgB)).toHaveLength(0);

      const [row] = await draftsInDb(orgA);
      expect([row.name, row.userIds]).toEqual(['Poufny szkic A', [orgA.userId]]);
      await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.phishingTemplate.deleteMany({ where: { id: templateA.id, organizationId: orgA.organizationId } }));
    });

    it('RLS: pod kontekstem innej organizacji tabela jest pusta i nie przyjmuje cudzego wiersza; bez kontekstu nic nie widać', async () => {
      await post(orgA.token, DRAFTS, { name: 'Szkic A' }).expect(201);
      const seenByB = await tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => tx.phishingCampaignDraft.findMany());
      expect(seenByB).toEqual([]);
      await expect(
        tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => tx.phishingCampaignDraft.create({ data: { organizationId: orgA.organizationId, name: 'Podrzucony' } })),
      ).rejects.toThrow();
      const changed = await tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => tx.phishingCampaignDraft.updateMany({ data: { name: 'Zmieniony' } }));
      expect(changed.count).toBe(0);
      // Generyczny odczyt międzyorganizacyjny (wyjątek 7) tej tabeli nie widzi - polityka nie zna sentinela bypass.
      expect(await tenantPrisma.runCrossOrgQuery((tx) => tx.phishingCampaignDraft.count())).toBe(0);
      expect(await prisma.phishingCampaignDraft.count()).toBe(0);
      expect((await draftsInDb(orgA))[0].name).toBe('Szkic A');
    });
  });

  describe('usuwanie i uruchomienie kampanii ze szkicu', () => {
    const launchBody = async (overrides: Record<string, unknown> = {}, token = orgA.token) => ({
      name: 'Kampania ze szkicu',
      templateId: await kurierTemplateId(token),
      audience: { type: 'ALL' },
      windowStart: new Date(Date.now() + 60_000).toISOString(),
      windowEnd: new Date(Date.now() + 2 * HOUR).toISOString(),
      acknowledged: true,
      ...overrides,
    });

    it('DELETE usuwa szkic (204), drugi raz 404', async () => {
      const draft = (await post(orgA.token, DRAFTS, { name: 'Do usunięcia' }).expect(201)).body;
      await del(orgA.token, `${DRAFTS}/${draft.id}`).expect(204);
      await del(orgA.token, `${DRAFTS}/${draft.id}`).expect(404);
      expect(await draftsInDb(orgA)).toHaveLength(0);
    });

    it('szkic niczego nie wysyła i nie tworzy kampanii; kampania z draftId usuwa ten szkic, inne zostają', async () => {
      const draft = (await post(orgA.token, DRAFTS, { name: 'Kampania ze szkicu', audience: { type: 'ALL' } }).expect(201)).body;
      const other = (await post(orgA.token, DRAFTS, { name: 'Inny szkic' }).expect(201)).body;
      expect(queue.enqueued).toHaveLength(0);
      expect(transport.sent).toHaveLength(0);
      expect((await get(orgA.token, '/phishing/campaigns').expect(200)).body).toEqual([]);

      await post(orgA.token, '/phishing/campaigns', await launchBody({ draftId: draft.id })).expect(201);
      expect((await draftsInDb(orgA)).map((row) => row.id)).toEqual([other.id]);
    });

    it('nieudane uruchomienie (błąd walidacji okna) zostawia szkic; cudzy draftId nie usuwa szkicu innej organizacji', async () => {
      const draftA = (await post(orgA.token, DRAFTS, { name: 'Szkic A' }).expect(201)).body;
      const past = { windowStart: new Date(Date.now() - 3 * HOUR).toISOString(), windowEnd: new Date(Date.now() - 2 * HOUR).toISOString() };
      await post(orgA.token, '/phishing/campaigns', await launchBody({ draftId: draftA.id, ...past })).expect(400);
      expect(await draftsInDb(orgA)).toHaveLength(1);

      await post(orgB.token, '/phishing/campaigns', await launchBody({ draftId: draftA.id }, orgB.token)).expect(201);
      expect((await draftsInDb(orgA)).map((row) => row.id)).toEqual([draftA.id]);
    });

    it('usunięcie organizacji kasuje szkice (kaskada; sprzątanie PENDING się nie zatnie)', async () => {
      const temp = await newOrg(`kaskada-${Date.now()}`);
      await post(temp.token, DRAFTS, { name: 'Szkic do kaskady' }).expect(201);
      await prisma.organization.delete({ where: { id: temp.organizationId } });
      expect(await tenantPrisma.runInOrgContext(temp.organizationId, (tx) => tx.phishingCampaignDraft.count())).toBe(0);
    });
  });
});
