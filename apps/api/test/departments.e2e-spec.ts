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
import { registerVerified } from './helpers/auth';

// Zakładka „Działy” i zbiorcza zmiana działu na stronie Zespół (D-351): POST/PATCH/DELETE /users/departments, PATCH /users/bulk/department.
describe('Zarządzanie działami (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domainSuffix = 'departments-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;

  interface Org {
    id: string;
    token: string;
  }
  interface DepartmentRow {
    id: string;
    name: string;
    people: number;
  }
  let orgA: Org;
  let orgB: Org;
  const people: Record<string, { id: string; token: string }> = {};
  let foreignDepartment: string;

  const sign = (sub: string, organizationId: string, role: string, mail: string) =>
    jwtService.signAsync({ sub, organizationId, role, email: mail }, { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' });
  const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, token: string) =>
    request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${token}`);
  const list = async (org: Org) => (await call('get', '/users/departments', org.token).expect(200)).body as DepartmentRow[];
  const create = async (org: Org, name: string) => {
    const response = await call('post', '/users/departments', org.token).send({ name }).expect(201);
    return (response.body as DepartmentRow[]).find((row) => row.name === name)!.id;
  };
  const departmentOf = async (org: Org, userId: string) =>
    (await tenantPrisma.runInOrgContext(org.id, (tx) => tx.user.findFirst({ where: { organizationId: org.id, id: userId }, select: { departmentId: true } })))?.departmentId;

  async function newOrg(label: string): Promise<Org> {
    await registerVerified(app, tenantPrisma, { email: email(label), password: 'SuperSecret123!' });
    const admin = await tenantPrisma.runAuthLookup({ email: email(label) });
    return { id: admin!.organizationId, token: await sign(admin!.id, admin!.organizationId, 'ORG_ADMIN', email(label)) };
  }

  async function addUser(org: Org, label: string, role: 'EMPLOYEE' | 'DEPARTMENT_MANAGER' | 'SUPER_ADMIN' = 'EMPLOYEE') {
    const user = await tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.user.create({ data: { organizationId: org.id, email: email(label), passwordHash: 'unused-in-tests', role, status: 'ACTIVE', emailVerifiedAt: new Date() } }),
    );
    people[label] = { id: user.id, token: await sign(user.id, org.id, role, email(label)) };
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

    orgA = await newOrg('a');
    orgB = await newOrg('b');
    await addUser(orgA, 'a-e1');
    await addUser(orgA, 'a-e2');
    await addUser(orgA, 'a-manager', 'DEPARTMENT_MANAGER');
    await addUser(orgA, 'a-super', 'SUPER_ADMIN');
    await addUser(orgB, 'b-e1');
    foreignDepartment = await create(orgB, 'Kadry');
  }, 90_000);

  beforeEach(() => {
    const storage = app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> };
    storage.storage?.clear();
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await app.close();
  });

  it('dodanie, zmiana nazwy, przypisanie osób, odmowa usunięcia działu z osobami, usunięcie pustego', async () => {
    const id = await create(orgA, 'Sprzedaż');
    expect(await list(orgA)).toEqual([expect.objectContaining({ id, name: 'Sprzedaż', people: 0 })]);

    const renamed = await call('patch', `/users/departments/${id}`, orgA.token).send({ name: ' Sprzedaż   krajowa ' }).expect(200);
    expect(renamed.body).toEqual([expect.objectContaining({ id, name: 'Sprzedaż krajowa' })]);

    const userIds = [people['a-e1'].id, people['a-e2'].id];
    expect((await call('patch', '/users/bulk/department', orgA.token).send({ userIds, departmentId: id }).expect(200)).body).toEqual({ updated: 2 });
    expect((await list(orgA))[0].people).toBe(2);

    await call('delete', `/users/departments/${id}`, orgA.token).expect(409);
    expect(await departmentOf(orgA, userIds[0])).toBe(id);

    await call('patch', '/users/bulk/department', orgA.token).send({ userIds, departmentId: null }).expect(200);
    expect((await call('delete', `/users/departments/${id}`, orgA.token).expect(200)).body).toEqual([]);
  });

  it('ta sama nazwa (także inną wielkością liter i równolegle) => 409; w innej organizacji wolna; zła nazwa => 400', async () => {
    const id = await create(orgA, 'Logistyka');
    await call('post', '/users/departments', orgA.token).send({ name: 'logistyka' }).expect(409);
    // „Kadry” istnieje w organizacji B - dla A nazwa jest wolna, a odpowiedź zawiera tylko działy A.
    const own = await call('post', '/users/departments', orgA.token).send({ name: 'Kadry' }).expect(201);
    expect((own.body as DepartmentRow[]).map((row) => row.id)).not.toContain(foreignDepartment);

    const parallel = await Promise.allSettled([1, 2, 3].map(() => call('post', '/users/departments', orgA.token).send({ name: 'Zarząd' })));
    const statuses = parallel.map((result) => (result.status === 'fulfilled' ? result.value.status : 0)).sort();
    expect(statuses).toEqual([201, 409, 409]);

    for (const name of ['', '=1+1', 'a'.repeat(101)]) await call('post', '/users/departments', orgA.token).send({ name }).expect(400);
    await call('patch', `/users/departments/${id}`, orgA.token).send({ name: 'Magazyn', organizationId: orgB.id }).expect(400);
  });

  it('izolacja A/B: cudzy dział i cudza osoba => 404 jak nieistniejące, bez żadnej zmiany', async () => {
    const own = await create(orgA, 'Marketing');
    const [mine, foreign] = [people['a-e1'].id, people['b-e1'].id];

    const rename = await call('patch', `/users/departments/${foreignDepartment}`, orgA.token).send({ name: 'Przejęty' }).expect(404);
    const missing = await call('patch', '/users/departments/nieistniejacy', orgA.token).send({ name: 'Przejęty' }).expect(404);
    expect(rename.body.message).toBe(missing.body.message);
    await call('delete', `/users/departments/${foreignDepartment}`, orgA.token).expect(404);
    await call('patch', '/users/bulk/department', orgA.token).send({ userIds: [mine], departmentId: foreignDepartment }).expect(404);
    // Cudza osoba w zestawie wycofuje także zmianę własnej.
    await call('patch', '/users/bulk/department', orgA.token).send({ userIds: [mine, foreign], departmentId: own }).expect(404);

    expect(await departmentOf(orgA, mine)).toBeNull();
    expect(await departmentOf(orgB, foreign)).toBeNull();
    expect(await list(orgB)).toEqual([expect.objectContaining({ id: foreignDepartment, name: 'Kadry', people: 0 })]);
  });

  it('role: EMPLOYEE, DEPARTMENT_MANAGER i SUPER_ADMIN => 403; bez tokena => 401', async () => {
    const bulk = { userIds: [people['a-e1'].id], departmentId: null };
    for (const label of ['a-e1', 'a-manager', 'a-super']) {
      const { token } = people[label];
      await call('post', '/users/departments', token).send({ name: 'Nowy' }).expect(403);
      await call('patch', '/users/departments/d1', token).send({ name: 'Nowy' }).expect(403);
      await call('delete', '/users/departments/d1', token).expect(403);
      await call('patch', '/users/bulk/department', token).send(bulk).expect(403);
    }
    const anonymous = request(app.getHttpServer());
    await anonymous.post('/users/departments').send({ name: 'Nowy' }).expect(401);
    await anonymous.delete('/users/departments/d1').expect(401);
    await anonymous.patch('/users/bulk/department').send(bulk).expect(401);
  });
});
