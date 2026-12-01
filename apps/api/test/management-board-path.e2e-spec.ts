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

const DAY = 24 * 3_600_000;
const JUSTIFICATION = 'Wskazanie osób z kierownictwa do szkolenia NIS2 dla zarządu.';

// Dashboard etap C1 (D-241): oznaczenie kierownictwa (`users.isManagement`, PATCH /users/:id) i ścieżka NIS2 dla zarządu
// (`learning_paths.isBoardPath`, najwyżej jedna w organizacji - częściowy indeks unikalny). Grupa ryzyka „Kierownictwo bez ścieżki NIS2”,
// linia kierownictwa w karcie zgodności, sekcja w pakiecie dowodów i lista osób (wyniki osobowe). Role, walidacja, izolacja A/B.
describe('Kierownictwo i ścieżka NIS2 dla zarządu (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domainSuffix = 'management-board-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;
  const courseIds: string[] = [];

  interface Org {
    id: string;
    adminToken: string;
    employeeToken: string;
    departmentId: string;
    users: Record<string, string>;
  }
  let orgA: Org;
  let orgB: Org;

  const api = () => request(app.getHttpServer());
  const sign = (sub: string, organizationId: string, role: string, mail: string) =>
    jwtService.signAsync({ sub, organizationId, role, email: mail }, { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' });

  async function newOrg(label: string): Promise<Org> {
    const adminEmail = email(label);
    await registerVerified(app, tenantPrisma, { email: adminEmail, password: 'SuperSecret123!' });
    const admin = await tenantPrisma.runAuthLookup({ email: adminEmail });
    const id = admin!.organizationId;
    const department = await tenantPrisma.runInOrgContext(id, (tx) => tx.department.create({ data: { organizationId: id, name: `Zarząd ${label}` } }));
    const org: Org = { id, adminToken: await sign(admin!.id, id, 'ORG_ADMIN', adminEmail), employeeToken: '', departmentId: department.id, users: {} };
    return org;
  }

  async function addUser(org: Org, label: string, options: { role?: 'EMPLOYEE' | 'SUPER_ADMIN'; status?: 'ACTIVE' | 'INVITED'; name?: [string, string] } = {}) {
    const role = options.role ?? 'EMPLOYEE';
    const user = await tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.user.create({
        data: {
          organizationId: org.id,
          email: email(label),
          passwordHash: 'unused-in-tests',
          role,
          status: options.status ?? 'ACTIVE',
          emailVerifiedAt: options.status === 'INVITED' ? null : new Date(Date.now() - 100 * DAY),
          firstName: options.name?.[0] ?? null,
          lastName: options.name?.[1] ?? null,
          departmentId: role === 'EMPLOYEE' ? org.departmentId : null,
        },
      }),
    );
    org.users[label] = user.id;
    return user.id;
  }

  const patchUser = (token: string, userId: string, body: Record<string, unknown>) => api().patch(`/users/${userId}`).set('Authorization', `Bearer ${token}`).send(body);
  const pathBody = (name: string, isBoardPath?: boolean) => ({
    name,
    courses: courseIds.map((courseId) => ({ courseId, dueInDays: 14 })),
    ...(isBoardPath === undefined ? {} : { isBoardPath }),
  });
  const listPaths = async (org: Org) =>
    (await api().get('/learning-paths').set('Authorization', `Bearer ${org.adminToken}`).expect(200)).body as { id: string; name: string; isBoardPath: boolean }[];
  const boardPaths = (org: Org) => tenantPrisma.runInOrgContext(org.id, (tx) => tx.learningPath.findMany({ where: { organizationId: org.id, isBoardPath: true }, select: { id: true } }));
  const get = (token: string, path: string) => api().get(path).set('Authorization', `Bearer ${token}`);
  const managementRow = async (org: Org) =>
    ((await get(org.adminToken, '/dashboard/insights?days=30').expect(200)).body.riskGroups.groups as { kind: string }[]).find((group) => group.kind === 'MANAGEMENT_NIS2');

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    // listen(0): test równoległych zmian ścieżki zarządu wysyła żądania naraz (CLAUDE.md, reguła 9).
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jwtService = app.get(JwtService);
    configService = app.get(ConfigService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);

    for (const title of ['NIS2 dla zarządu', 'Odpowiedzialność kierownictwa']) {
      const course = await prisma.course.create({
        data: { title: `${title} ${suffix}`, category: 'GENERAL_AWARENESS', durationMinutes: 20, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
      });
      courseIds.push(course.id);
    }

    // A: kierownictwo m1-m3, m5, m6 (aktywne), m4 (zaproszone - poza liczeniem), pracownik e1, operator platformy w organizacji.
    orgA = await newOrg('a');
    await addUser(orgA, 'a-m1', { name: ['Anna', 'Prezes'] });
    await addUser(orgA, 'a-m2', { name: ['Bogdan', 'Wiceprezes'] });
    await addUser(orgA, 'a-m3', { name: ['Cezary', 'Członek'] });
    await addUser(orgA, 'a-m4', { status: 'INVITED', name: ['Dorota', 'Zaproszona'] });
    await addUser(orgA, 'a-m5');
    await addUser(orgA, 'a-m6', { name: ['Ewa', 'Rada'] });
    await addUser(orgA, 'a-e1', { name: ['Filip', 'Pracownik'] });
    await addUser(orgA, 'a-super', { role: 'SUPER_ADMIN' });
    orgA.employeeToken = await sign(orgA.users['a-e1'], orgA.id, 'EMPLOYEE', email('a-e1'));

    orgB = await newOrg('b');
    await addUser(orgB, 'b-m1', { name: ['Bruno', 'Zarządca'] });
  }, 90_000);

  beforeEach(() => {
    const storage = app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> };
    storage.storage?.clear();
  });

  afterAll(async () => {
    // Najpierw organizacje (kasują przypisania, zapisy i certyfikaty kaskadowo), potem kursy (RESTRICT).
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
    await app.close();
  });

  describe('migracja: kolumny i częściowy indeks unikalny', () => {
    it('istniejące i nowe wiersze domyślnie false; dwie ścieżki zarządu w jednej organizacji odrzucone przez bazę (P2002), w dwóch - dozwolone', async () => {
      const user = await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.user.findFirst({ where: { organizationId: orgA.id, id: orgA.users['a-e1'] } }));
      expect(user?.isManagement).toBe(false);

      const create = (org: Org, name: string, isBoardPath: boolean) =>
        tenantPrisma.runInOrgContext(org.id, (tx) => tx.learningPath.create({ data: { organizationId: org.id, name, isBoardPath } }));
      const first = await create(orgA, 'Zarząd 1', true);
      const plain = await create(orgA, 'Zwykła', false);
      expect(plain.isBoardPath).toBe(false);
      await create(orgA, 'Zwykła 2', false);
      await expect(create(orgA, 'Zarząd 2', true)).rejects.toMatchObject({ code: 'P2002' });
      const other = await create(orgB, 'Zarząd B', true);

      // RLS bez zmian: bez kontekstu organizacji surowy klient nie widzi ścieżek ani kont (fail-closed).
      expect(await prisma.learningPath.findMany({ where: { id: { in: [first.id, other.id] } } })).toEqual([]);
      expect(await prisma.user.findMany({ where: { id: orgA.users['a-m1'] } })).toEqual([]);

      for (const org of [orgA, orgB]) await tenantPrisma.runInOrgContext(org.id, (tx) => tx.learningPath.deleteMany({ where: { organizationId: org.id } }));
    });
  });

  describe('PATCH /users/:id - isManagement', () => {
    it('ORG_ADMIN oznacza kierownictwo; odpowiedź i lista zwracają isManagement', async () => {
      const response = await patchUser(orgA.adminToken, orgA.users['a-m1'], { isManagement: true }).expect(200);
      expect(response.body).toMatchObject({ id: orgA.users['a-m1'], isManagement: true });
      for (const label of ['a-m2', 'a-m3', 'a-m4', 'a-m5', 'a-m6']) await patchUser(orgA.adminToken, orgA.users[label], { isManagement: true }).expect(200);
      await patchUser(orgB.adminToken, orgB.users['b-m1'], { isManagement: true }).expect(200);

      const list = await get(orgA.adminToken, '/users?pageSize=50').expect(200);
      const flags = Object.fromEntries((list.body.items as { id: string; isManagement: boolean }[]).map((item) => [item.id, item.isManagement]));
      expect(flags[orgA.users['a-m1']]).toBe(true);
      expect(flags[orgA.users['a-e1']]).toBe(false);
    });

    it('izolacja: administrator B nie zmieni osoby z A (404), flaga bez zmian', async () => {
      await patchUser(orgB.adminToken, orgA.users['a-e1'], { isManagement: true }).expect(404);
      await patchUser(orgB.adminToken, orgA.users['a-m1'], { isManagement: false }).expect(404);
      const rows = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.user.findMany({ where: { organizationId: orgA.id, id: { in: [orgA.users['a-e1'], orgA.users['a-m1']] } }, select: { id: true, isManagement: true } }),
      );
      expect(Object.fromEntries(rows.map((row) => [row.id, row.isManagement]))).toEqual({ [orgA.users['a-e1']]: false, [orgA.users['a-m1']]: true });
    });

    it('role i walidacja: pracownik 403; operator platformy 400; wartość nie-boolean 400', async () => {
      await patchUser(orgA.employeeToken, orgA.users['a-e1'], { isManagement: true }).expect(403);
      await patchUser(orgA.adminToken, orgA.users['a-super'], { isManagement: true }).expect(400);
      await patchUser(orgA.adminToken, orgA.users['a-e1'], { isManagement: 'true' }).expect(400);
      await patchUser(orgA.adminToken, orgA.users['a-e1'], { isManagement: 1 }).expect(400);
      const rows = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.user.findMany({ where: { organizationId: orgA.id, id: { in: [orgA.users['a-e1'], orgA.users['a-super']] } }, select: { isManagement: true } }),
      );
      expect(rows.every((row) => !row.isManagement)).toBe(true);
    });

    it('własny profil: PATCH /users/me/preferences z isManagement => 400 (pracownik i administrator), flaga bez zmian', async () => {
      for (const token of [orgA.employeeToken, orgA.adminToken]) {
        await api().patch('/users/me/preferences').set('Authorization', `Bearer ${token}`).send({ isManagement: true }).expect(400);
        await api().patch('/users/me/preferences').set('Authorization', `Bearer ${token}`).send({ narrationEnabled: true, isManagement: true }).expect(400);
      }
      const employee = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.user.findFirst({ where: { organizationId: orgA.id, id: orgA.users['a-e1'] }, select: { isManagement: true } }),
      );
      expect(employee?.isManagement).toBe(false);
      const admins = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.user.findMany({ where: { organizationId: orgA.id, role: 'ORG_ADMIN' }, select: { isManagement: true } }),
      );
      expect(admins.every((row) => !row.isManagement)).toBe(true);
    });
  });

  describe('ścieżka NIS2 dla zarządu - zanim zostanie wskazana', () => {
    it('grupa ryzyka niedostępna z powodem NO_BOARD_PATH; karta zgodności i pakiet: boardPath null', async () => {
      expect(await managementRow(orgA)).toEqual({ kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_BOARD_PATH', count: null });
      const standing = (await get(orgA.adminToken, '/dashboard/standing').expect(200)).body;
      expect(standing.compliance.management).toEqual({ boardPath: null, people: 5, completed: 0 });
      const evidence = (await get(orgA.adminToken, '/dashboard/evidence').expect(200)).body;
      expect(evidence.management.boardPath).toBeNull();
    });
  });

  describe('PUT/POST /learning-paths - isBoardPath', () => {
    let boardId: string;
    // Kolejne testy budują na stanie poprzednich: w A zostaje ścieżka zarządu `boardId`, w B - własna („NIS2 B”).
    let otherId: string;

    it('utworzenie ścieżki zarządu; druga ścieżka zarządu przejmuje oznaczenie; edycja przenosi je z powrotem; bez pola - bez zmian', async () => {
      boardId = (await api().post('/learning-paths').set('Authorization', `Bearer ${orgA.adminToken}`).send(pathBody('NIS2 dla zarządu', true)).expect(201)).body.id;
      otherId = (await api().post('/learning-paths').set('Authorization', `Bearer ${orgA.adminToken}`).send(pathBody('Druga', true)).expect(201)).body.id;
      let list = await listPaths(orgA);
      expect(Object.fromEntries(list.map((path) => [path.id, path.isBoardPath]))).toEqual({ [boardId]: false, [otherId]: true });

      await api().put(`/learning-paths/${boardId}`).set('Authorization', `Bearer ${orgA.adminToken}`).send(pathBody('NIS2 dla zarządu', true)).expect(200);
      await api().put(`/learning-paths/${otherId}`).set('Authorization', `Bearer ${orgA.adminToken}`).send(pathBody('Druga - nowa nazwa')).expect(200);
      list = await listPaths(orgA);
      expect(Object.fromEntries(list.map((path) => [path.id, path.isBoardPath]))).toEqual({ [boardId]: true, [otherId]: false });

      // false zdejmuje oznaczenie tylko z tej ścieżki; potem ponownie ustawiamy.
      await api().put(`/learning-paths/${boardId}`).set('Authorization', `Bearer ${orgA.adminToken}`).send(pathBody('NIS2 dla zarządu', false)).expect(200);
      expect(await boardPaths(orgA)).toEqual([]);
      await api().put(`/learning-paths/${boardId}`).set('Authorization', `Bearer ${orgA.adminToken}`).send(pathBody('NIS2 dla zarządu', true)).expect(200);
      expect(await boardPaths(orgA)).toEqual([{ id: boardId }]);
    });

    it('równoległe ustawienia ścieżki zarządu idą po kolei (bez 500): na końcu dokładnie jedna', async () => {
      const results = await Promise.allSettled([
        api().post('/learning-paths').set('Authorization', `Bearer ${orgA.adminToken}`).send(pathBody('Równoległa 1', true)),
        api().post('/learning-paths').set('Authorization', `Bearer ${orgA.adminToken}`).send(pathBody('Równoległa 2', true)),
        api().put(`/learning-paths/${otherId}`).set('Authorization', `Bearer ${orgA.adminToken}`).send(pathBody('Druga', true)),
      ]);
      for (const result of results) {
        expect(result.status).toBe('fulfilled');
        if (result.status === 'fulfilled') expect([200, 201]).toContain(result.value.status);
      }
      expect(await boardPaths(orgA)).toHaveLength(1);
      // Sprzątanie: z powrotem ścieżka zarządu = boardId, bez dodatkowych ścieżek.
      await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.learningPath.deleteMany({ where: { organizationId: orgA.id, id: { notIn: [boardId, otherId] } } }));
      await api().put(`/learning-paths/${boardId}`).set('Authorization', `Bearer ${orgA.adminToken}`).send(pathBody('NIS2 dla zarządu', true)).expect(200);
      expect(await boardPaths(orgA)).toEqual([{ id: boardId }]);
    });

    it('izolacja: administrator B nie oznaczy ścieżki A (404) i nie zdejmie jej oznaczenia; B nie widzi ścieżek A; ścieżka zarządu B nie rusza A', async () => {
      await api().put(`/learning-paths/${otherId}`).set('Authorization', `Bearer ${orgB.adminToken}`).send(pathBody('Przejęta', true)).expect(404);
      await api().put(`/learning-paths/${boardId}`).set('Authorization', `Bearer ${orgB.adminToken}`).send(pathBody('Przejęta', false)).expect(404);
      expect(await listPaths(orgB)).toEqual([]);
      await api().post('/learning-paths').set('Authorization', `Bearer ${orgB.adminToken}`).send(pathBody('NIS2 B', true)).expect(201);
      expect(await boardPaths(orgA)).toEqual([{ id: boardId }]);
      expect(await boardPaths(orgB)).toHaveLength(1);
    });

    it('role i walidacja: pracownik 403; isBoardPath nie-boolean 400', async () => {
      await api().post('/learning-paths').set('Authorization', `Bearer ${orgA.employeeToken}`).send(pathBody('X', true)).expect(403);
      await api().put(`/learning-paths/${otherId}`).set('Authorization', `Bearer ${orgA.adminToken}`).send({ ...pathBody('Druga'), isBoardPath: 'tak' }).expect(400);
      expect(await boardPaths(orgA)).toEqual([{ id: boardId }]);
    });

    it('ścieżka wskazana, ale bez kierownictwa => NO_MANAGEMENT (B po zdjęciu flagi)', async () => {
      await patchUser(orgB.adminToken, orgB.users['b-m1'], { isManagement: false }).expect(200);
      expect(await managementRow(orgB)).toEqual({ kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_MANAGEMENT', count: null });
      await patchUser(orgB.adminToken, orgB.users['b-m1'], { isManagement: true }).expect(200);
    });

    describe('dashboard z danymi ścieżki zarządu', () => {
      // m1 - ważny certyfikat; m2 - oba kursy ukończone, certyfikat niepobrany; m3 - 1 z 2 kursów; m5, m6 - bez zapisu. m4 zaproszona (poza).
      beforeAll(async () => {
        await tenantPrisma.runInOrgContext(orgA.id, async (tx) => {
          for (const label of ['a-m1', 'a-m2', 'a-m3']) {
            await tx.learningPathEnrollment.create({
              data: { organizationId: orgA.id, userId: orgA.users[label], pathId: boardId, pathName: 'NIS2 dla zarządu', courseIds },
            });
          }
          const done = (label: string, courseIndex: number, at: Date) =>
            tx.courseAssignment.create({
              data: { organizationId: orgA.id, userId: orgA.users[label], courseId: courseIds[courseIndex], mandatory: true, status: 'COMPLETED', completedAt: at },
            });
          await done('a-m1', 0, new Date(Date.now() - 20 * DAY));
          await done('a-m1', 1, new Date(Date.now() - 19 * DAY));
          await done('a-m2', 0, new Date(Date.now() - 10 * DAY));
          await done('a-m2', 1, new Date(Date.now() - 9 * DAY));
          await done('a-m3', 0, new Date(Date.now() - 5 * DAY));
          const enrollment = await tx.learningPathEnrollment.findFirstOrThrow({ where: { organizationId: orgA.id, userId: orgA.users['a-m1'], pathId: boardId } });
          const common = {
            organizationId: orgA.id,
            userId: orgA.users['a-m1'],
            enrollmentId: enrollment.id,
            holderName: 'Anna Prezes',
            pathName: 'NIS2 dla zarządu',
            courses: [{ title: 'NIS2', durationMinutes: 20 }],
            totalDurationMinutes: 40,
            organizationName: 'A',
            timeZone: 'Europe/Warsaw',
          };
          // Stary, unieważniony certyfikat (nie liczy się) i ważny.
          await tx.certificate.create({
            data: { ...common, number: `UNF-2026-OLD${String(suffix).slice(-5)}`, verificationCode: `o${suffix}`.padEnd(22, 'o'), completedAt: new Date(Date.now() - 30 * DAY), invalidatedAt: new Date(Date.now() - 25 * DAY) },
          });
          await tx.certificate.create({
            data: { ...common, number: `UNF-2026-NEW${String(suffix).slice(-5)}`, verificationCode: `n${suffix}`.padEnd(22, 'n'), completedAt: new Date(Date.now() - 19 * DAY) },
          });
        });
      });

      it('grupa ryzyka: 3 osoby z kierownictwa bez ukończonej ścieżki (m3, m5, m6); B - 1 osoba => poniżej progu (null)', async () => {
        expect(await managementRow(orgA)).toEqual({ kind: 'MANAGEMENT_NIS2', available: true, unavailableReason: null, count: 3 });
        expect(await managementRow(orgB)).toEqual({ kind: 'MANAGEMENT_NIS2', available: true, unavailableReason: null, count: null });
      });

      it('karta zgodności: kierownictwo X z Y z nazwą ścieżki; B ma własne liczby', async () => {
        const a = (await get(orgA.adminToken, '/dashboard/standing').expect(200)).body;
        expect(a.compliance.management).toEqual({ boardPath: { id: boardId, name: 'NIS2 dla zarządu' }, people: 5, completed: 2 });
        const b = (await get(orgB.adminToken, '/dashboard/standing').expect(200)).body;
        expect(b.compliance.management).toMatchObject({ people: 1, completed: 0 });
        expect(b.compliance.management.boardPath.id).not.toBe(boardId);
      });

      it('pakiet dowodów: sekcja ścieżki zarządu z numerem ważnego certyfikatu i datą albo brakiem; B bez osób A', async () => {
        const a = (await get(orgA.adminToken, '/dashboard/evidence').expect(200)).body;
        expect(a.management.boardPath).toEqual({ id: boardId, name: 'NIS2 dla zarządu' });
        const rows = a.management.rows as { name: string; departmentName: string | null; certificateNumber: string | null; completedAt: string | null }[];
        // Kolejność alfabetyczna (porównanie 'pl'); e-mail tylko zamiast brakującego imienia i nazwiska (m5).
        expect(rows.map((row) => row.name).sort()).toEqual(['Anna Prezes', 'Bogdan Wiceprezes', 'Cezary Członek', 'Ewa Rada', email('a-m5')].sort());
        const byName = (name: string) => rows.find((row) => row.name === name)!;
        expect(byName('Anna Prezes')).toMatchObject({ departmentName: 'Zarząd a', certificateNumber: `UNF-2026-NEW${String(suffix).slice(-5)}` });
        expect(byName('Anna Prezes').completedAt).not.toBeNull();
        expect(byName('Bogdan Wiceprezes')).toMatchObject({ certificateNumber: null });
        expect(byName('Bogdan Wiceprezes').completedAt).not.toBeNull();
        for (const name of ['Cezary Członek', 'Ewa Rada', email('a-m5')]) expect(byName(name)).toMatchObject({ certificateNumber: null, completedAt: null });
        expect(JSON.stringify(a)).not.toMatch(/Zaproszona|Pracownik/);
        // Unieważniony certyfikat nie trafia do pakietu (pełny numer).
        expect(JSON.stringify(a)).not.toContain(`UNF-2026-OLD${String(suffix).slice(-5)}`);

        const b = JSON.stringify((await get(orgB.adminToken, '/dashboard/evidence').expect(200)).body);
        expect(b).toContain('Bruno Zarządca');
        expect(b).not.toMatch(/Prezes|Wiceprezes|Członek|UNF-2026-NEW/);
      });

      it('lista osób (wyniki osobowe): grupa MANAGEMENT_NIS2 z m3, m5, m6; wpis w dzienniku liczy te osoby; B nie widzi osób A', async () => {
        await get(orgA.adminToken, '/dashboard/risk-groups/people').expect(403);
        await api()
          .post('/phishing/results/settings/personal-results')
          .set('Authorization', `Bearer ${orgA.adminToken}`)
          .send({ enabled: true, justification: JUSTIFICATION })
          .expect(200);
        const response = await get(orgA.adminToken, '/dashboard/risk-groups/people').expect(200);
        const group = (response.body.groups as { kind: string; total: number; people: { userId: string; name: string | null; email: string | null }[] }[]).find(
          (row) => row.kind === 'MANAGEMENT_NIS2',
        )!;
        expect(group.total).toBe(3);
        expect(group.people.map((person) => person.userId).sort()).toEqual(['a-m3', 'a-m5', 'a-m6'].map((label) => orgA.users[label]).sort());
        expect(group.people.find((person) => person.userId === orgA.users['a-m5'])).toMatchObject({ name: null, email: email('a-m5') });
        const total = (response.body.groups as { people: unknown[] }[]).reduce((sum, row) => sum + row.people.length, 0);
        const audit = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
          tx.phishingResultVisibilityAudit.findMany({ where: { organizationId: orgA.id, filter: 'RISK_GROUPS' } }),
        );
        expect(audit).toEqual([expect.objectContaining({ action: 'VIEWED', rowCount: total })]);

        await api()
          .post('/phishing/results/settings/personal-results')
          .set('Authorization', `Bearer ${orgB.adminToken}`)
          .send({ enabled: true, justification: JUSTIFICATION })
          .expect(200);
        const b = JSON.stringify((await get(orgB.adminToken, '/dashboard/risk-groups/people').expect(200)).body);
        expect(b).toContain('Bruno Zarządca');
        for (const userId of Object.values(orgA.users)) expect(b).not.toContain(userId);
      });

      it('usunięcie ścieżki zarządu => grupa wraca do NO_BOARD_PATH (zapisy i certyfikaty zostają)', async () => {
        await api().delete(`/learning-paths/${boardId}`).set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
        expect(await managementRow(orgA)).toEqual({ kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_BOARD_PATH', count: null });
        const certificates = await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.certificate.count({ where: { organizationId: orgA.id } }));
        expect(certificates).toBe(2);
      });
    });
  });
});
