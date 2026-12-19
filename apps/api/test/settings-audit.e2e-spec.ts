import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { SETTINGS_HISTORY_PAGE_SIZE } from '../src/organizations/settings-audit/settings-history.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

// Wspólny dziennik zmian ustawień organizacji (B-199, D-246): każde ustawienie z listy właściciela zostawia wpis (kto, kiedy, co, z czego na
// co) przez prawdziwe endpointy; brak zmiany = brak wpisu; „Historia zmian” (role, strony, kursor, izolacja A/B); dziennik tylko do
// dopisywania. Uwaga: e2e idzie wyłącznie na CI (CLAUDE.md, reguła 9).
describe('Dziennik zmian ustawień organizacji (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domainSuffix = 'settings-audit-e2e.test';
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
  let employeeId: string;
  let courseId: string;

  const server = () => app.getHttpServer();
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const history = (token: string, cursor?: string) =>
    request(server())
      .get(`/organization/settings/history${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`)
      .set(auth(token));
  const auditRows = (org: Org) =>
    tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.organizationSettingsAudit.findMany({ where: { organizationId: org.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    );

  async function newOrg(label: string): Promise<Org> {
    const adminEmail = email(`${label}-admin`);
    const { body } = await registerVerified(app, tenantPrisma, { email: adminEmail, password: DEFAULT_TEST_PASSWORD });
    const admin = await tenantPrisma.runAuthLookup({ email: adminEmail });
    return { id: admin!.organizationId, adminId: admin!.id, adminEmail, adminToken: body.accessToken };
  }

  /** Nowe wpisy od chwili `since` (liczba wpisów przed akcją). */
  const newEntries = async (org: Org, since: number) => (await auditRows(org)).slice(since);

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    // Równoległe żądania - nasłuchujący serwer (CLAUDE.md, reguła 9).
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jwtService = app.get(JwtService);
    configService = app.get(ConfigService);

    const course = await prisma.course.create({
      data: { title: `Kurs dziennika ${suffix}`, category: 'EMAIL_SECURITY', durationMinutes: 5, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
    });
    courseId = course.id;

    orgA = await newOrg('a');
    orgB = await newOrg('b');
    const employee = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.user.create({
        data: { organizationId: orgA.id, email: email('a-emp'), passwordHash: 'unused-in-tests', role: 'EMPLOYEE', status: 'ACTIVE', firstName: 'Ala', lastName: 'Zarząd' },
      }),
    );
    employeeId = employee.id;
    employeeToken = await jwtService.signAsync(
      { sub: employee.id, organizationId: orgA.id, role: 'EMPLOYEE', email: employee.email },
      { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' },
    );
  });

  afterAll(async () => {
    // Najpierw organizacje (kasują dziennik, ścieżki i przypisania kaskadowo), potem kurs (RESTRICT).
    await prisma.organization.deleteMany({ where: { id: { in: [orgA?.id, orgB?.id].filter(Boolean) as string[] } } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await app.close();
  });

  it('ranking, samodzielne dołączanie i strefa czasowa: wpis na każdą zmienioną wartość, aktor z JWT; bez zmiany - bez wpisu', async () => {
    // Samodzielne dołączanie wymaga zweryfikowanej domeny - stan „włączone” ustawiamy wprost, przez API sprawdzamy wyłączenie.
    await prisma.organization.update({ where: { id: orgA.id }, data: { selfJoinEnabled: true, leaderboardEnabled: true, timezone: 'Europe/Warsaw' } });
    const before = (await auditRows(orgA)).length;

    await request(server())
      .patch('/organization/settings')
      .set(auth(orgA.adminToken))
      .send({ selfJoinEnabled: false, leaderboardEnabled: false, timezone: 'Europe/London' })
      .expect(200);
    const entries = await newEntries(orgA, before);
    expect(entries.map((row) => row.kind).sort()).toEqual(['LEADERBOARD', 'SELF_JOIN', 'TIMEZONE']);
    for (const row of entries) {
      expect(row).toMatchObject({ organizationId: orgA.id, actorUserId: orgA.adminId, actorEmail: orgA.adminEmail, objectId: null });
    }
    expect(entries.find((row) => row.kind === 'TIMEZONE')).toMatchObject({ oldValue: { timezone: 'Europe/Warsaw' }, newValue: { timezone: 'Europe/London' } });
    expect(entries.find((row) => row.kind === 'SELF_JOIN')).toMatchObject({ oldValue: { enabled: true }, newValue: { enabled: false } });

    // Ten sam stan jeszcze raz: bez wpisów. Zmiana nazwy organizacji ma od D-358 własny rodzaj wpisu (szczegóły: organization-logo.e2e-spec.ts).
    const again = (await auditRows(orgA)).length;
    await request(server()).patch('/organization/settings').set(auth(orgA.adminToken)).send({ leaderboardEnabled: false }).expect(200);
    expect(await newEntries(orgA, again)).toEqual([]);
    await request(server()).patch('/organization/settings').set(auth(orgA.adminToken)).send({ leaderboardEnabled: false, name: `Firma A ${suffix}` }).expect(200);
    expect((await newEntries(orgA, again)).map((row) => row.kind)).toEqual(['ORGANIZATION_NAME']);
  });

  it('przypomnienia: brak wiersza = włączone, więc pierwsze wyłączenie to wpis true -> false', async () => {
    const before = (await auditRows(orgA)).length;
    await request(server()).put('/course-assignments/settings').set(auth(orgA.adminToken)).send({ remindersEnabled: false }).expect(200);
    await request(server()).put('/course-assignments/settings').set(auth(orgA.adminToken)).send({ remindersEnabled: false }).expect(200);
    const entries = await newEntries(orgA, before);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: 'TRAINING_REMINDERS', oldValue: { enabled: true }, newValue: { enabled: false } });
  });

  it('kierownictwo: wpis z samym id osoby (bez kopii imienia i e-maila); historia pokazuje bieżące imię i nazwisko', async () => {
    const before = (await auditRows(orgA)).length;
    await request(server()).patch(`/users/${employeeId}`).set(auth(orgA.adminToken)).send({ isManagement: true }).expect(200);
    await request(server()).patch(`/users/${employeeId}`).set(auth(orgA.adminToken)).send({ firstName: 'Alicja' }).expect(200);
    const entries = await newEntries(orgA, before);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: 'MANAGEMENT_FLAG', objectId: employeeId, oldValue: { isManagement: false }, newValue: { isManagement: true } });
    expect(JSON.stringify(entries[0])).not.toMatch(/Ala|Zarząd|a-emp/);

    const { body } = await history(orgA.adminToken).expect(200);
    expect(body.items[0]).toMatchObject({ kind: 'MANAGEMENT_FLAG', objectId: employeeId, objectLabel: 'Alicja Zarząd', actorEmail: orgA.adminEmail });
  });

  it('kierownictwo przy zaproszeniu (D-314): konto oznaczone i wpis z aktorem; bez pola - bez wpisu; "true" jako tekst - 400 bez konta', async () => {
    const before = (await auditRows(orgA)).length;
    const boss = await request(server())
      .post('/users/invite')
      .set(auth(orgA.adminToken))
      .send({ email: email('a-boss'), firstName: 'Zofia', lastName: 'Prezes', role: 'EMPLOYEE', isManagement: true })
      .expect(201);
    expect(boss.body).toMatchObject({ status: 'INVITED', isManagement: true });
    const stored = await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.user.findFirst({ where: { id: boss.body.id, organizationId: orgA.id } }));
    expect(stored?.isManagement).toBe(true);

    const plain = await request(server())
      .post('/users/invite')
      .set(auth(orgA.adminToken))
      .send({ email: email('a-plain'), firstName: 'Jan', lastName: 'Zwykły', role: 'EMPLOYEE' })
      .expect(201);
    expect(plain.body.isManagement).toBe(false);

    await request(server())
      .post('/users/invite')
      .set(auth(orgA.adminToken))
      .send({ email: email('a-str'), firstName: 'Ola', lastName: 'Tekst', role: 'EMPLOYEE', isManagement: 'true' })
      .expect(400);
    expect(await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.user.count({ where: { organizationId: orgA.id, email: email('a-str') } }))).toBe(0);

    const entries = await newEntries(orgA, before);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: 'MANAGEMENT_FLAG',
      objectId: boss.body.id,
      actorUserId: orgA.adminId,
      actorEmail: orgA.adminEmail,
      oldValue: { isManagement: false },
      newValue: { isManagement: true },
    });
    // Izolacja A/B: wpis tylko w dzienniku organizacji A.
    expect((await auditRows(orgB)).some((row) => row.objectId === boss.body.id)).toBe(false);
  });

  it('ścieżka zarządu: oznaczenie, przeniesienie na inną (dwa wpisy), usunięcie oznaczonej (nowa wartość pusta); zwykłe zmiany bez wpisów', async () => {
    const before = (await auditRows(orgA)).length;
    const path = (name: string, isBoardPath?: boolean) => ({ name, courses: [{ courseId, dueInDays: 7 }], ...(isBoardPath === undefined ? {} : { isBoardPath }) });

    const first = (await request(server()).post('/learning-paths').set(auth(orgA.adminToken)).send(path('NIS2 zarząd', true)).expect(201)).body.id;
    const plain = (await request(server()).post('/learning-paths').set(auth(orgA.adminToken)).send(path('Start')).expect(201)).body.id;
    await request(server()).put(`/learning-paths/${plain}`).set(auth(orgA.adminToken)).send(path('Start w firmie')).expect(200);
    await request(server()).put(`/learning-paths/${plain}`).set(auth(orgA.adminToken)).send(path('Zarząd 2026', true)).expect(200);
    await request(server()).delete(`/learning-paths/${first}`).set(auth(orgA.adminToken)).expect(200);
    await request(server()).delete(`/learning-paths/${plain}`).set(auth(orgA.adminToken)).expect(200);

    const entries = (await newEntries(orgA, before)).map((row) => ({ kind: row.kind, objectId: row.objectId, oldValue: row.oldValue, newValue: row.newValue }));
    expect(entries).toHaveLength(4);
    expect(entries[0]).toEqual({ kind: 'BOARD_PATH', objectId: first, oldValue: null, newValue: { isBoardPath: true, name: 'NIS2 zarząd' } });
    // Przeniesienie oznaczenia: dwa wpisy z jednej transakcji (ten sam createdAt) - kolejność między nimi bez znaczenia.
    expect(entries.slice(1, 3)).toEqual(
      expect.arrayContaining([
        { kind: 'BOARD_PATH', objectId: first, oldValue: { isBoardPath: true, name: 'NIS2 zarząd' }, newValue: { isBoardPath: false, name: 'NIS2 zarząd' } },
        { kind: 'BOARD_PATH', objectId: plain, oldValue: { isBoardPath: false, name: 'Start w firmie' }, newValue: { isBoardPath: true, name: 'Zarząd 2026' } },
      ]),
    );
    // Usunięcie `first` (już bez oznaczenia) - bez wpisu; usunięcie oznaczonej `plain` - wpis z pustą nową wartością.
    expect(entries[3]).toEqual({ kind: 'BOARD_PATH', objectId: plain, oldValue: { isBoardPath: true, name: 'Zarząd 2026' }, newValue: null });
  });

  it('trudność działów: wpis na każdy zmieniony dział (z nazwą); cudzy dział => 404 bez zmian i bez wpisów', async () => {
    const [finance, hr] = await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      Promise.all([
        tx.department.create({ data: { organizationId: orgA.id, name: `Finanse ${suffix}` } }),
        tx.department.create({ data: { organizationId: orgA.id, name: `Kadry ${suffix}` } }),
      ]),
    );
    const foreign = await tenantPrisma.runInOrgContext(orgB.id, (tx) => tx.department.create({ data: { organizationId: orgB.id, name: `Obcy ${suffix}` } }));
    const put = (items: unknown) => request(server()).put('/users/departments/simulation-difficulty').set(auth(orgA.adminToken)).send({ items });

    const before = (await auditRows(orgA)).length;
    await put([
      { departmentId: finance.id, difficulty: 'HARD' },
      { departmentId: hr.id, difficulty: 'MEDIUM' },
    ]).expect(200);
    const entries = await newEntries(orgA, before);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: 'DEPARTMENT_DIFFICULTY',
      objectId: finance.id,
      oldValue: { difficulty: 'MEDIUM', name: `Finanse ${suffix}` },
      newValue: { difficulty: 'HARD', name: `Finanse ${suffix}` },
    });

    const afterFirst = (await auditRows(orgA)).length;
    await put([
      { departmentId: hr.id, difficulty: 'EASY' },
      { departmentId: foreign.id, difficulty: 'EASY' },
    ]).expect(404);
    expect(await newEntries(orgA, afterFirst)).toEqual([]);
    const hrNow = await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.department.findFirstOrThrow({ where: { id: hr.id, organizationId: orgA.id } }));
    expect(hrNow.simulationDifficulty).toBe('MEDIUM');
  });

  describe('Historia zmian', () => {
    it('tylko ORG_ADMIN: EMPLOYEE 403, bez tokenu 401; zły kursor 400', async () => {
      const results = await Promise.allSettled([
        history(employeeToken),
        request(server()).get('/organization/settings/history'),
        history(orgA.adminToken, '../x'),
        history(orgA.adminToken, 'nieistniejacy'),
      ]);
      expect(results.map((result) => (result.status === 'fulfilled' ? result.value.status : 0))).toEqual([403, 401, 400, 400]);
    });

    it('izolacja A/B: B nie widzi wpisów A, a kursor z dziennika A daje w B ten sam błąd co nieistniejący', async () => {
      const a = (await history(orgA.adminToken).expect(200)).body;
      expect(a.items.length).toBeGreaterThan(0);
      const b = (await history(orgB.adminToken).expect(200)).body;
      expect(JSON.stringify(b)).not.toContain(orgA.adminEmail);
      expect(b.items.every((item: { id: string }) => !a.items.some((other: { id: string }) => other.id === item.id))).toBe(true);
      const foreignCursor = await history(orgB.adminToken, a.items[0].id).expect(400);
      expect(foreignCursor.body.message).toBe('Nieprawidłowy kursor historii.');
    });

    it('strony: najnowsze pierwsze, po 50, kursor prowadzi do starszych bez powtórzeń i dziur', async () => {
      // Dopisujemy wpisy wprost (jak robi to API), żeby przekroczyć stronę.
      await tenantPrisma.runInOrgContext(orgB.id, (tx) =>
        tx.organizationSettingsAudit.createMany({
          data: Array.from({ length: SETTINGS_HISTORY_PAGE_SIZE + 5 }, (_, i) => ({
            organizationId: orgB.id,
            actorUserId: orgB.adminId,
            actorEmail: orgB.adminEmail,
            kind: 'LEADERBOARD',
            oldValue: { enabled: i % 2 === 0 },
            newValue: { enabled: i % 2 !== 0 },
            // Część wpisów z tym samym czasem - kolejność rozstrzyga id.
            createdAt: new Date(Date.UTC(2030, 0, 1, 0, 0, Math.floor(i / 3))),
          })),
        }),
      );
      const all = await auditRows(orgB);
      const first = (await history(orgB.adminToken).expect(200)).body;
      expect(first.items).toHaveLength(SETTINGS_HISTORY_PAGE_SIZE);
      expect(first.nextCursor).toBe(first.items[SETTINGS_HISTORY_PAGE_SIZE - 1].id);
      const second = (await history(orgB.adminToken, first.nextCursor).expect(200)).body;
      expect(second.nextCursor).toBeNull();
      const ids = [...first.items, ...second.items].map((item: { id: string }) => item.id);
      expect(new Set(ids).size).toBe(all.length);
      // Ta sama kolejność co w bazie (rosnąco czas, id), tylko odwrócona - porównanie id w kolacji bazy, nie JS.
      expect(ids).toEqual(all.map((row) => row.id).reverse());
    });
  });

  it('dziennik tylko do dopisywania: UPDATE i DELETE odrzucone dla roli aplikacji; nieznany rodzaj odrzuca CHECK', async () => {
    const row = await tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.organizationSettingsAudit.findFirstOrThrow({ where: { organizationId: orgA.id } }));
    await expect(
      tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.organizationSettingsAudit.update({ where: { id: row.id }, data: { actorEmail: 'zmieniono@x.test' } })),
    ).rejects.toThrow(/permission denied/i);
    await expect(tenantPrisma.runInOrgContext(orgA.id, (tx) => tx.organizationSettingsAudit.deleteMany({ where: { organizationId: orgA.id } }))).rejects.toThrow(
      /permission denied/i,
    );
    await expect(
      tenantPrisma.runInOrgContext(orgA.id, (tx) =>
        tx.organizationSettingsAudit.create({ data: { organizationId: orgA.id, actorEmail: orgA.adminEmail, kind: 'COS_INNEGO' } }),
      ),
    ).rejects.toThrow(/organization_settings_audit_kind_check|check constraint/i);
  });
});
