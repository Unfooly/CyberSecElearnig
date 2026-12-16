import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { MAX_DIFFICULTY_ITEMS } from '../src/users/dto/department-difficulty.dto';
import { registerVerified } from './helpers/auth';

// Dashboard etap C2 (D-242): trudność symulacji per dział (`departments.simulationDifficulty`, domyślnie MEDIUM). Na razie wyłącznie
// etykieta przy wyborze szablonu kampanii. PUT /users/departments/simulation-difficulty (ORG_ADMIN, jedna transakcja, cudzy dział = 404
// bez zmian), lista działów i wiersze /dashboard/risk z trudnością. Role, walidacja, izolacja A/B, ograniczenie typu w bazie.
describe('Trudność symulacji działów (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domainSuffix = 'department-difficulty-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;

  interface Org {
    id: string;
    adminToken: string;
    departments: Record<string, string>;
  }
  let orgA: Org;
  let orgB: Org;
  const tokens: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const sign = (sub: string, organizationId: string, role: string, mail: string) =>
    jwtService.signAsync({ sub, organizationId, role, email: mail }, { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' });
  const put = (token: string, body: unknown) => api().put('/users/departments/simulation-difficulty').set('Authorization', `Bearer ${token}`).send(body as object);
  const listDepartments = async (org: Org) =>
    (await api().get('/users/departments').set('Authorization', `Bearer ${org.adminToken}`).expect(200)).body as { id: string; name: string; simulationDifficulty: string }[];
  const difficultyInDb = async (org: Org, departmentId: string) =>
    (await tenantPrisma.runInOrgContext(org.id, (tx) => tx.department.findFirst({ where: { organizationId: org.id, id: departmentId }, select: { simulationDifficulty: true } })))
      ?.simulationDifficulty;

  async function newOrg(label: string, departmentNames: string[]): Promise<Org> {
    const adminEmail = email(label);
    await registerVerified(app, tenantPrisma, { email: adminEmail, password: 'SuperSecret123!' });
    const admin = await tenantPrisma.runAuthLookup({ email: adminEmail });
    const id = admin!.organizationId;
    const departments: Record<string, string> = {};
    for (const name of departmentNames) {
      const department = await tenantPrisma.runInOrgContext(id, (tx) => tx.department.create({ data: { organizationId: id, name } }));
      departments[name] = department.id;
    }
    return { id, adminToken: await sign(admin!.id, id, 'ORG_ADMIN', adminEmail), departments };
  }

  async function addUser(org: Org, label: string, role: 'EMPLOYEE' | 'DEPARTMENT_MANAGER' | 'SUPER_ADMIN', departmentId: string | null) {
    const user = await tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.user.create({
        data: { organizationId: org.id, email: email(label), passwordHash: 'unused-in-tests', role, status: 'ACTIVE', emailVerifiedAt: new Date(), departmentId },
      }),
    );
    tokens[label] = await sign(user.id, org.id, role, email(label));
  }

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jwtService = app.get(JwtService);
    configService = app.get(ConfigService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);

    // A: Finanse (5 osób - własny wiersz ryzyka); Sprzedaż (3 osoby), Logistyka (bez osób) i konta bez działu (admin, operator) razem
    // w „Pozostałych działach” (3 + 2 = 5, więc wiersz zbiorczy nie wciąga Finansów).
    orgA = await newOrg('a', ['Finanse', 'Sprzedaż', 'Logistyka']);
    for (let i = 1; i <= 4; i += 1) await addUser(orgA, `a-fin${i}`, 'EMPLOYEE', orgA.departments.Finanse);
    await addUser(orgA, 'a-manager', 'DEPARTMENT_MANAGER', orgA.departments.Finanse);
    await addUser(orgA, 'a-s1', 'EMPLOYEE', orgA.departments['Sprzedaż']);
    await addUser(orgA, 'a-s2', 'EMPLOYEE', orgA.departments['Sprzedaż']);
    await addUser(orgA, 'a-employee', 'EMPLOYEE', orgA.departments['Sprzedaż']);
    await addUser(orgA, 'a-super', 'SUPER_ADMIN', null);
    // B: Kadry z 6 osobami (admin też w Kadrach - bez kont poza działem, więc bez wiersza zbiorczego wciągającego Kadry) - własny wiersz
    // ryzyka; test izolacji sprawdza identyfikatory działów w wierszach B.
    orgB = await newOrg('b', ['Kadry']);
    for (let i = 1; i <= 5; i += 1) await addUser(orgB, `b-k${i}`, 'EMPLOYEE', orgB.departments.Kadry);
    await tenantPrisma.runInOrgContext(orgB.id, (tx) =>
      tx.user.updateMany({ where: { organizationId: orgB.id, email: email('b') }, data: { departmentId: orgB.departments.Kadry } }),
    );
  }, 90_000);

  beforeEach(() => {
    const storage = app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> };
    storage.storage?.clear();
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await app.close();
  });

  describe('migracja', () => {
    it('nowe działy mają MEDIUM; lista działów zwraca trudność', async () => {
      expect(await listDepartments(orgA)).toEqual([
        { id: orgA.departments.Finanse, name: 'Finanse', simulationDifficulty: 'MEDIUM', people: 5 },
        { id: orgA.departments.Logistyka, name: 'Logistyka', simulationDifficulty: 'MEDIUM', people: 0 },
        { id: orgA.departments['Sprzedaż'], name: 'Sprzedaż', simulationDifficulty: 'MEDIUM', people: 3 },
      ]);
    });

    it('baza odrzuca wartość spoza typu (enum), także z pominięciem walidacji API', async () => {
      await expect(
        tenantPrisma.runInOrgContext(orgA.id, (tx) =>
          tx.$executeRaw`UPDATE "departments" SET "simulationDifficulty" = ${'EXTREME'}::"SimulationDifficulty" WHERE "id" = ${orgA.departments.Logistyka}`,
        ),
      ).rejects.toThrow();
      expect(await difficultyInDb(orgA, orgA.departments.Logistyka)).toBe('MEDIUM');
    });
  });

  describe('PUT /users/departments/simulation-difficulty', () => {
    it('ORG_ADMIN ustawia kilka działów naraz; odpowiedź = lista działów po zapisie', async () => {
      const response = await put(orgA.adminToken, {
        items: [
          { departmentId: orgA.departments.Finanse, difficulty: 'HARD' },
          { departmentId: orgA.departments['Sprzedaż'], difficulty: 'EASY' },
        ],
      }).expect(200);
      expect(response.body).toEqual(
        expect.arrayContaining([
          { id: orgA.departments.Finanse, name: 'Finanse', simulationDifficulty: 'HARD', people: 5 },
          { id: orgA.departments['Sprzedaż'], name: 'Sprzedaż', simulationDifficulty: 'EASY', people: 3 },
          { id: orgA.departments.Logistyka, name: 'Logistyka', simulationDifficulty: 'MEDIUM', people: 0 },
        ]),
      );
      expect(await difficultyInDb(orgA, orgA.departments.Finanse)).toBe('HARD');
    });

    it('walidacja: zły poziom, pusta lista, powtórzony dział, obce pole i za dużo działów - 400 bez zmian', async () => {
      const finance = orgA.departments.Finanse;
      const before = await difficultyInDb(orgA, finance);
      await put(orgA.adminToken, { items: [{ departmentId: finance, difficulty: 'EXTREME' }] }).expect(400);
      await put(orgA.adminToken, { items: [] }).expect(400);
      await put(orgA.adminToken, { items: 'HARD' }).expect(400);
      await put(orgA.adminToken, { items: [{ departmentId: finance, difficulty: 'EASY' }, { departmentId: finance, difficulty: 'VERY_HARD' }] }).expect(400);
      await put(orgA.adminToken, { items: [{ departmentId: finance, difficulty: 'EASY', organizationId: orgB.id }] }).expect(400);
      await put(orgA.adminToken, { items: [{ departmentId: '../x', difficulty: 'EASY' }] }).expect(400);
      const tooMany = Array.from({ length: MAX_DIFFICULTY_ITEMS + 1 }, (_, i) => ({ departmentId: `dzial-${i}`, difficulty: 'EASY' }));
      await put(orgA.adminToken, { items: tooMany }).expect(400);
      expect(await difficultyInDb(orgA, finance)).toBe(before);
    });

    it('izolacja A/B: dział organizacji B w żądaniu A => 404 (jak nieistniejący) i ŻADNA zmiana, także działu A z tego samego żądania', async () => {
      const foreign = await put(orgA.adminToken, {
        items: [
          { departmentId: orgA.departments.Logistyka, difficulty: 'VERY_HARD' },
          { departmentId: orgB.departments.Kadry, difficulty: 'VERY_HARD' },
        ],
      }).expect(404);
      const missing = await put(orgA.adminToken, { items: [{ departmentId: 'nieistniejacy-dzial', difficulty: 'VERY_HARD' }] }).expect(404);
      expect(foreign.body.message).toBe(missing.body.message);
      expect(JSON.stringify(foreign.body)).not.toContain('Kadry');
      expect(await difficultyInDb(orgA, orgA.departments.Logistyka)).toBe('MEDIUM');
      expect(await difficultyInDb(orgB, orgB.departments.Kadry)).toBe('MEDIUM');
      // B widzi wyłącznie swoje działy.
      expect((await listDepartments(orgB)).map((department) => department.name)).toEqual(['Kadry']);
    });

    it('role: EMPLOYEE, DEPARTMENT_MANAGER i SUPER_ADMIN - 403; bez tokena - 401', async () => {
      const body = { items: [{ departmentId: orgA.departments.Logistyka, difficulty: 'EASY' }] };
      await put(tokens['a-employee'], body).expect(403);
      await put(tokens['a-manager'], body).expect(403);
      await put(tokens['a-super'], body).expect(403);
      await api().put('/users/departments/simulation-difficulty').send(body).expect(401);
      expect(await difficultyInDb(orgA, orgA.departments.Logistyka)).toBe('MEDIUM');
    });

    it('lista działów z trudnością: EMPLOYEE i DEPARTMENT_MANAGER - 403', async () => {
      await api().get('/users/departments').set('Authorization', `Bearer ${tokens['a-employee']}`).expect(403);
      await api().get('/users/departments').set('Authorization', `Bearer ${tokens['a-manager']}`).expect(403);
    });
  });

  describe('GET /dashboard/risk', () => {
    it('wiersz działu ma jego trudność; „Pozostałe działy” - null; organizacja bez pola; B bez danych A', async () => {
      const response = await api().get('/dashboard/risk').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
      const rows = response.body.departments as { kind: string; name: string; simulationDifficulty: string | null }[];
      expect(rows.find((row) => row.kind === 'DEPARTMENT')).toMatchObject({ name: 'Finanse', simulationDifficulty: 'HARD' });
      for (const row of rows.filter((item) => item.kind !== 'DEPARTMENT')) expect(row.simulationDifficulty).toBeNull();
      expect(rows.some((row) => row.kind === 'OTHER')).toBe(true);
      expect(response.body.organization).not.toHaveProperty('simulationDifficulty');

      // B: każdy wiersz działu wskazuje wyłącznie dział B (albo null dla wierszy zbiorczych).
      const b = await api().get('/dashboard/risk').set('Authorization', `Bearer ${orgB.adminToken}`).expect(200);
      const bDepartmentIds = new Set(Object.values(orgB.departments));
      const bRows = b.body.departments as { kind: string; departmentId: string | null; simulationDifficulty: string | null }[];
      expect(bRows.find((row) => row.kind === 'DEPARTMENT')).toMatchObject({ departmentId: orgB.departments.Kadry, simulationDifficulty: 'MEDIUM' });
      for (const row of bRows) {
        if (row.departmentId !== null) expect(bDepartmentIds.has(row.departmentId)).toBe(true);
      }
    });
  });
});
