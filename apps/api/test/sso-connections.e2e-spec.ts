import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, createVerifiedUser } from './helpers/auth';

/**
 * Logowanie przez Microsoft Entra ID (D-322), warstwa danych: `organization_sso_connections` pod RLS i wyjątek 12
 * (runSsoConnectionLookup - własny sentinel tylko w SELECT tej tabeli, zwraca wyłącznie organizationId), `users.entraObjectId`.
 */
describe('Połączenia SSO Microsoft Entra ID - dane i RLS (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let owner: PrismaClient;

  const suffix = Date.now();
  const domainSuffix = 'sso-entra-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label}.${domainSuffix}`;

  type Org = { organizationId: string; userId: string };
  let orgA: Org;
  let orgB: Org;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0); // CLAUDE.md, reguła 9
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);

    owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    orgA = await createVerifiedUser(app, tenantPrisma, { email: email('a'), password: DEFAULT_TEST_PASSWORD });
    orgB = await createVerifiedUser(app, tenantPrisma, { email: email('b'), password: DEFAULT_TEST_PASSWORD });
  }, 60_000);

  afterAll(async () => {
    await owner?.$disconnect();
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await app.close();
  });

  afterEach(async () => {
    await owner.organizationSsoConnection.deleteMany({ where: { organizationId: { in: [orgA.organizationId, orgB.organizationId] } } });
    await owner.user.updateMany({ where: { organizationId: { in: [orgA.organizationId, orgB.organizationId] } }, data: { entraObjectId: null } });
  });

  function connect(org: Org, entraTenantId: string) {
    return tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.organizationSsoConnection.create({ data: { organizationId: org.organizationId, entraTenantId } }),
    );
  }

  it('runSsoConnectionLookup: zwraca wyłącznie organizationId podłączonej dzierżawy; nieznana dzierżawa = null', async () => {
    const tenantA = randomUUID();
    await connect(orgA, tenantA);

    expect(await tenantPrisma.runSsoConnectionLookup(tenantA)).toEqual({ organizationId: orgA.organizationId });
    expect(await tenantPrisma.runSsoConnectionLookup(randomUUID())).toBeNull();
  });

  it('sentinel lookupu obejmuje tylko SELECT organization_sso_connections: pod nim nie da się zmienić ani usunąć połączenia, inne tabele niewidoczne', async () => {
    const tenantA = randomUUID();
    await connect(orgA, tenantA);

    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.bypass_sso_connection_lookup', 'on', true)`;
      return {
        visible: await tx.organizationSsoConnection.count({ where: { entraTenantId: tenantA } }),
        updated: (await tx.organizationSsoConnection.updateMany({ where: { entraTenantId: tenantA }, data: { requireSso: true } })).count,
        deleted: (await tx.organizationSsoConnection.deleteMany({ where: { entraTenantId: tenantA } })).count,
        users: await tx.user.count(),
        refreshTokens: await tx.refreshToken.count(),
        reportTokens: await tx.reportAddinToken.count(),
      };
    });

    expect(result).toEqual({ visible: 1, updated: 0, deleted: 0, users: 0, refreshTokens: 0, reportTokens: 0 });
    expect(await owner.organizationSsoConnection.findUnique({ where: { entraTenantId: tenantA } })).toMatchObject({ requireSso: false });

    // Pod sentinelem nie da się też DODAĆ połączenia (INSERT ma wyłącznie WITH CHECK na app.current_org_id).
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.bypass_sso_connection_lookup', 'on', true)`;
        return tx.organizationSsoConnection.create({ data: { organizationId: orgB.organizationId, entraTenantId: randomUUID() } });
      }),
    ).rejects.toThrow();
  });

  it('wspólnej dzierżawy kont prywatnych Microsoft nie da się podłączyć (CHECK w bazie)', async () => {
    await expect(connect(orgA, '9188040d-6c67-4c5b-b112-36a304b66dad')).rejects.toThrow();
  });

  it('izolacja A/B (RLS): połączenie niewidoczne bez kontekstu, z kontekstu innej organizacji i przez runCrossOrgQuery; B nie zapisze ani nie zmieni połączenia A', async () => {
    const tenantA = randomUUID();
    await connect(orgA, tenantA);

    expect(await prisma.organizationSsoConnection.count()).toBe(0);
    expect(
      await tenantPrisma.runInOrgContext(orgB.organizationId, (tx) => tx.organizationSsoConnection.count({ where: { organizationId: orgA.organizationId } })),
    ).toBe(0);
    expect(await tenantPrisma.runCrossOrgQuery((tx) => tx.organizationSsoConnection.count({ where: { organizationId: orgA.organizationId } }))).toBe(0);
    expect(
      await tenantPrisma.runInOrgContext(orgB.organizationId, async (tx) => ({
        updated: (await tx.organizationSsoConnection.updateMany({ where: { organizationId: orgA.organizationId }, data: { requireSso: true } })).count,
        deleted: (await tx.organizationSsoConnection.deleteMany({ where: { organizationId: orgA.organizationId } })).count,
      })),
    ).toEqual({ updated: 0, deleted: 0 });
    await expect(
      tenantPrisma.runInOrgContext(orgB.organizationId, (tx) =>
        tx.organizationSsoConnection.create({ data: { organizationId: orgA.organizationId, entraTenantId: randomUUID() } }),
      ),
    ).rejects.toThrow();

    // Własna organizacja widzi i zmienia swoje połączenie.
    expect(
      await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) =>
        tx.organizationSsoConnection.update({ where: { organizationId: orgA.organizationId }, data: { requireSso: true }, select: { requireSso: true } }),
      ),
    ).toEqual({ requireSso: true });
  });

  it('jedna dzierżawa = jedna organizacja; jedno połączenie na organizację', async () => {
    const tenantA = randomUUID();
    await connect(orgA, tenantA);

    await expect(connect(orgB, tenantA)).rejects.toThrow();
    await expect(connect(orgA, randomUUID())).rejects.toThrow();
    expect(await tenantPrisma.runSsoConnectionLookup(tenantA)).toEqual({ organizationId: orgA.organizationId });
  });

  it('users.entraObjectId: unikalny w organizacji; konto znajdowane po nim tylko w kontekście własnej organizacji', async () => {
    const oid = randomUUID();
    await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.user.update({ where: { id: orgA.userId }, data: { entraObjectId: oid } }));

    const secondUser = await tenantPrisma.runInOrgContext(orgA.organizationId, (tx) =>
      tx.user.create({ data: { organizationId: orgA.organizationId, email: email('a-second'), passwordHash: 'x', role: 'EMPLOYEE' } }),
    );
    await expect(
      tenantPrisma.runInOrgContext(orgA.organizationId, (tx) => tx.user.update({ where: { id: secondUser.id }, data: { entraObjectId: oid } })),
    ).rejects.toThrow();

    const find = (organizationId: string) =>
      tenantPrisma.runInOrgContext(organizationId, (tx) =>
        tx.user.findUnique({ where: { organizationId_entraObjectId: { organizationId: orgA.organizationId, entraObjectId: oid } }, select: { id: true } }),
      );
    expect(await find(orgA.organizationId)).toEqual({ id: orgA.userId });
    expect(await find(orgB.organizationId)).toBeNull();
  });

  it('usunięcie organizacji usuwa jej połączenie (kaskada)', async () => {
    const extra = await createVerifiedUser(app, tenantPrisma, { email: email('c'), password: DEFAULT_TEST_PASSWORD });
    const tenantC = randomUUID();
    await connect(extra, tenantC);

    await prisma.organization.delete({ where: { id: extra.organizationId } });

    expect(await owner.organizationSsoConnection.count({ where: { entraTenantId: tenantC } })).toBe(0);
    expect(await tenantPrisma.runSsoConnectionLookup(tenantC)).toBeNull();
  });
});
