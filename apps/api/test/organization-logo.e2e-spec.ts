import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import sharp from 'sharp';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

// Własne logo organizacji i zmiana nazwy wyświetlanej (B-242, D-358): wgranie/usunięcie/odczyt logo (role, walidacja pliku, izolacja
// A/B, RLS), wpisy w „Historii zmian” dla logo i nazwy, kaskada przy usunięciu organizacji. e2e idzie wyłącznie na CI (CLAUDE.md, reguła 9).
describe('Logo i nazwa organizacji (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;

  const suffix = Date.now();
  const domainSuffix = 'org-logo-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;

  interface Org {
    id: string;
    adminId: string;
    adminEmail: string;
    adminToken: string;
  }
  let orgA: Org;
  let orgB: Org;
  let employeeToken: string;
  let managerToken: string;
  let blueLogo: Buffer;
  let yellowLogo: Buffer;

  const server = () => app.getHttpServer();
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const upload = (token: string, file: Buffer, filename = 'logo.png', contentType = 'image/png') =>
    request(server()).post('/organization/logo').set(auth(token)).attach('file', file, { filename, contentType });
  const getLogo = (token: string) => request(server()).get('/organization/logo').set(auth(token));
  const overview = async (token: string) => (await request(server()).get('/organization/me').set(auth(token)).expect(200)).body;
  const auditRows = (org: Org, kind: string) =>
    tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.organizationSettingsAudit.findMany({ where: { organizationId: org.id, kind }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    );
  const logoRow = (org: Org) => tenantPrisma.runInOrgContext(org.id, (tx) => tx.organizationLogo.findUnique({ where: { organizationId: org.id } }));

  async function newOrg(label: string): Promise<Org> {
    const adminEmail = email(`${label}-admin`);
    const { body } = await registerVerified(app, tenantPrisma, { email: adminEmail, password: DEFAULT_TEST_PASSWORD });
    const admin = await tenantPrisma.runAuthLookup({ email: adminEmail });
    return { id: admin!.organizationId, adminId: admin!.id, adminEmail, adminToken: body.accessToken };
  }

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    // Równoległe żądania - nasłuchujący serwer (CLAUDE.md, reguła 9).
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    const jwtService = app.get(JwtService);
    const configService = app.get(ConfigService);

    orgA = await newOrg('a');
    orgB = await newOrg('b');
    const sign = async (label: string, role: 'EMPLOYEE' | 'DEPARTMENT_MANAGER') => {
      const user = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.user.create({ data: { organizationId: orgA.id, email: email(label), passwordHash: 'unused-in-tests', role, status: 'ACTIVE' } }),
      );
      return jwtService.signAsync(
        { sub: user.id, organizationId: orgA.id, role, email: user.email },
        { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' },
      );
    };
    employeeToken = await sign('a-emp', 'EMPLOYEE');
    managerToken = await sign('a-mgr', 'DEPARTMENT_MANAGER');

    blueLogo = await sharp({ create: { width: 1600, height: 400, channels: 3, background: '#3355ff' } }).png().toBuffer();
    yellowLogo = await sharp({ create: { width: 200, height: 200, channels: 3, background: '#ffcc00' } }).jpeg().toBuffer();
  });

  // Plik wysyła ponad 10 wgrań na minutę (limit trasy; liczą się też odmowy 401/403) - licznik throttlera czyścimy przed każdym
  // testem, jak w users.e2e-spec.ts (globalny APP_GUARD, więc overrideGuard go nie wyłącza). Limity mają własne testy w auth.e2e-spec.ts.
  beforeEach(() => {
    app.get<ThrottlerStorageService>(ThrottlerStorage).storage.clear();
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { id: { in: [orgA?.id, orgB?.id].filter(Boolean) as string[] } } });
    await app.close();
  });

  describe('dostęp', () => {
    it('bez tokenu 401; pracownik i kierownik działu 403 na każdej trasie logo', async () => {
      await request(server()).get('/organization/logo').expect(401);
      await request(server()).post('/organization/logo').attach('file', blueLogo, 'logo.png').expect(401);
      await request(server()).delete('/organization/logo').expect(401);
      for (const token of [employeeToken, managerToken]) {
        await getLogo(token).expect(403);
        await upload(token, blueLogo).expect(403);
        await request(server()).delete('/organization/logo').set(auth(token)).expect(403);
      }
      expect(await logoRow(orgA)).toBeNull();
    });
  });

  describe('wgranie, odczyt, usunięcie', () => {
    it('brak logo: 404 i `logo: null` w przeglądzie organizacji', async () => {
      await getLogo(orgA.adminToken).expect(404);
      expect((await overview(orgA.adminToken)).logo).toBeNull();
    });

    it('wgranie zapisuje obraz zakodowany od nowa (PNG, najwyżej 512 px), odczyt oddaje go z nagłówkami; wpis w historii ze skrótem', async () => {
      const uploaded = (await upload(orgA.adminToken, blueLogo).expect(200)).body;
      expect(uploaded).toEqual({ hash: expect.stringMatching(/^[0-9a-f]{16}$/) });
      expect((await overview(orgA.adminToken)).logo).toEqual({ hash: uploaded.hash });

      const image = await getLogo(orgA.adminToken).buffer(true).expect(200);
      expect(image.headers['content-type']).toBe('image/png');
      expect(image.headers['x-content-type-options']).toBe('nosniff');
      expect(image.headers['cache-control']).toBe('private, max-age=300');
      expect(image.headers.etag).toBe(`"${uploaded.hash}"`);
      const meta = await sharp(image.body as Buffer).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(['png', 512, 128]);
      // W bazie jest wynik przetwarzania, nie plik od klienta.
      expect(Buffer.from((await logoRow(orgA))!.bytes).equals(blueLogo)).toBe(false);

      const [entry] = await auditRows(orgA, 'ORGANIZATION_LOGO');
      expect(entry).toMatchObject({ actorUserId: orgA.adminId, actorEmail: orgA.adminEmail, objectId: null, oldValue: { logo: null }, newValue: { logo: uploaded.hash } });
    });

    it('podmiana logo: nowy skrót i drugi wpis; ten sam plik ponownie - bez wpisu', async () => {
      const before = (await auditRows(orgA, 'ORGANIZATION_LOGO')).length;
      const first = (await overview(orgA.adminToken)).logo.hash;
      const replaced = (await upload(orgA.adminToken, yellowLogo, 'logo.jpg', 'image/jpeg').expect(200)).body.hash;
      expect(replaced).not.toBe(first);
      await upload(orgA.adminToken, yellowLogo, 'logo.jpg', 'image/jpeg').expect(200);

      const entries = (await auditRows(orgA, 'ORGANIZATION_LOGO')).slice(before);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ oldValue: { logo: first }, newValue: { logo: replaced } });
    });

    it('zły plik: SVG, tekst, podrobiony nagłówek PNG, brak pliku, plik ponad limit i dodatkowe pole => 4xx, logo bez zmian', async () => {
      const current = (await logoRow(orgA))!.hash;
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'utf8');
      const fakePng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('to nie obraz', 'utf8')]);
      await upload(orgA.adminToken, svg, 'logo.svg', 'image/svg+xml').expect(400);
      // Nazwa i Content-Type podaje klient - nie decydują o niczym.
      await upload(orgA.adminToken, svg, 'logo.png', 'image/png').expect(400);
      await upload(orgA.adminToken, Buffer.from('zwykły tekst', 'utf8')).expect(400);
      await upload(orgA.adminToken, fakePng).expect(400);
      await request(server()).post('/organization/logo').set(auth(orgA.adminToken)).expect(400);
      const tooBig = await upload(orgA.adminToken, Buffer.alloc(2 * 1024 * 1024 + 1024, 1));
      expect(tooBig.status).toBe(413);
      const withField = await request(server()).post('/organization/logo').set(auth(orgA.adminToken)).field('organizationId', orgB.id).attach('file', blueLogo, 'logo.png');
      expect(withField.status).toBeGreaterThanOrEqual(400);
      expect(withField.status).toBeLessThan(500);
      expect((await logoRow(orgA))!.hash).toBe(current);
    });

    it('usunięcie: 204, potem 404 i `logo: null`; wpis w historii; ponowne usunięcie nic nie dopisuje', async () => {
      const before = (await auditRows(orgA, 'ORGANIZATION_LOGO')).length;
      const current = (await logoRow(orgA))!.hash;
      await request(server()).delete('/organization/logo').set(auth(orgA.adminToken)).expect(204);
      await getLogo(orgA.adminToken).expect(404);
      expect((await overview(orgA.adminToken)).logo).toBeNull();
      await request(server()).delete('/organization/logo').set(auth(orgA.adminToken)).expect(204);

      const entries = (await auditRows(orgA, 'ORGANIZATION_LOGO')).slice(before);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ oldValue: { logo: current }, newValue: { logo: null } });
    });

    it('równoległe wgrania: jedno logo, spójne pary przed/po w historii', async () => {
      const before = (await auditRows(orgA, 'ORGANIZATION_LOGO')).length;
      const results = await Promise.allSettled([upload(orgA.adminToken, blueLogo), upload(orgA.adminToken, yellowLogo, 'logo.jpg', 'image/jpeg')]);
      expect(results.map((result) => (result.status === 'fulfilled' ? result.value.status : 0))).toEqual([200, 200]);

      const entries = (await auditRows(orgA, 'ORGANIZATION_LOGO')).slice(before);
      expect(entries).toHaveLength(2);
      // Kolejność po blokadzie, nie po `createdAt` (to czas startu transakcji): jeden wpis zaczyna od braku logo, drugi od wartości,
      // na której skończył pierwszy, a w bazie jest wartość z drugiego.
      const values = entries.map((entry) => ({ from: (entry.oldValue as { logo: string | null }).logo, to: (entry.newValue as { logo: string }).logo }));
      const first = values.find((value) => value.from === null)!;
      const second = values.find((value) => value.from !== null)!;
      expect(first).toBeDefined();
      expect(second.from).toBe(first.to);
      expect((await logoRow(orgA))!.hash).toBe(second.to);
    });
  });

  describe('izolacja A/B', () => {
    it('organizacja B nie widzi, nie podmienia i nie usuwa logo organizacji A', async () => {
      const hashA = (await logoRow(orgA))!.hash;
      await getLogo(orgB.adminToken).expect(404);
      expect((await overview(orgB.adminToken)).logo).toBeNull();

      await request(server()).delete('/organization/logo').set(auth(orgB.adminToken)).expect(204);
      expect((await logoRow(orgA))!.hash).toBe(hashA);

      const hashB = (await upload(orgB.adminToken, yellowLogo, 'logo.jpg', 'image/jpeg').expect(200)).body.hash;
      expect((await logoRow(orgA))!.hash).toBe(hashA);
      expect((await logoRow(orgB))!.hash).toBe(hashB);
      expect(await auditRows(orgB, 'ORGANIZATION_LOGO')).toHaveLength(1);
    });

    it('RLS: kontekst innej organizacji i połączenie bez kontekstu nie widzą logo; zapis cudzego wiersza jest odrzucany', async () => {
      expect(await tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.organizationLogo.findMany({ where: { organizationId: orgA.id } }))).toEqual([]);
      expect(await tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.organizationLogo.count())).toBe(1);
      expect(await tenantPrisma.runCrossOrgQuery((tx) => tx.organizationLogo.count({ where: { organizationId: { in: [orgA.id, orgB.id] } } }))).toBe(0);
      expect(await prisma.organizationLogo.count({ where: { organizationId: { in: [orgA.id, orgB.id] } } })).toBe(0);

      await expect(
        tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.organizationLogo.updateMany({ where: { organizationId: orgA.id }, data: { hash: '0000000000000000' } })),
      ).resolves.toEqual({ count: 0 });
      const third = await newOrg('c');
      try {
        await expect(
          tenantPrisma.runInOrgContext(orgB.id, (tx) =>
            tx.organizationLogo.create({ data: { organizationId: third.id, mimeType: 'image/png', bytes: Buffer.from([1]), hash: '0000000000000000' } }),
          ),
        ).rejects.toThrow();
      } finally {
        await prisma.organization.deleteMany({ where: { id: third.id } });
      }
    });
  });

  describe('nazwa wyświetlana', () => {
    it('zmiana nazwy przez PATCH /organization/settings: nowa nazwa w przeglądzie i wpis w historii; ta sama nazwa - bez wpisu', async () => {
      const oldName = (await overview(orgA.adminToken)).name;
      const newName = `Nowa Nazwa ${suffix}`;
      const patched = await request(server()).patch('/organization/settings').set(auth(orgA.adminToken)).send({ name: `  ${newName}  ` }).expect(200);
      expect(patched.body.name).toBe(newName);
      await request(server()).patch('/organization/settings').set(auth(orgA.adminToken)).send({ name: newName }).expect(200);

      const entries = await auditRows(orgA, 'ORGANIZATION_NAME');
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ actorUserId: orgA.adminId, actorEmail: orgA.adminEmail, oldValue: { name: oldName }, newValue: { name: newName } });

      const history = (await request(server()).get('/organization/settings/history').set(auth(orgA.adminToken)).expect(200)).body;
      expect(history.items.some((item: { kind: string }) => item.kind === 'ORGANIZATION_NAME')).toBe(true);
      // Nazwa organizacji B bez zmian, w jej historii nic.
      expect((await overview(orgB.adminToken)).name).not.toBe(newName);
      expect(await auditRows(orgB, 'ORGANIZATION_NAME')).toHaveLength(0);
    });

    it('zła nazwa (za krótka, za długa, znaki sterujące, nie tekst) => 400 bez zmiany; pracownik 403', async () => {
      const current = (await overview(orgA.adminToken)).name;
      for (const name of ['A', 'x'.repeat(256), 'zła\u0000nazwa', 'kierunek\u202Enazwa', 5, null]) {
        await request(server()).patch('/organization/settings').set(auth(orgA.adminToken)).send({ name }).expect(400);
      }
      await request(server()).patch('/organization/settings').set(auth(employeeToken)).send({ name: 'Przejęta' }).expect(403);
      expect((await overview(orgA.adminToken)).name).toBe(current);
      expect(await auditRows(orgA, 'ORGANIZATION_NAME')).toHaveLength(1);
    });
  });

  it('usunięcie organizacji kasuje logo (kaskada)', async () => {
    const temp = await newOrg('d');
    await upload(temp.adminToken, blueLogo).expect(200);
    expect(await logoRow(temp)).not.toBeNull();
    await prisma.organization.deleteMany({ where: { id: temp.id } });
    // Odczyt w kontekście tej organizacji (RLS pokazałby jej wiersz, gdyby został).
    expect(await tenantPrisma.runInOrgContext(temp.id, (tx) => tx.organizationLogo.count())).toBe(0);
  });
});
