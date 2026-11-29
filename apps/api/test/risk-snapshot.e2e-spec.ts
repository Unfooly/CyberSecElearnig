import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { RiskSnapshotService } from '../src/dashboard/risk-snapshot.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';

const DAY_MS = 24 * 60 * 60 * 1000;
// run() przechodzi przez WSZYSTKIE organizacje ACTIVE we wspólnej bazie e2e (także z wcześniejszych plików) - domyślne 5 s to za mało.
jest.setTimeout(120_000);

// Dzienny zapis wskaźnika ryzyka (D-229) z ZAMROŻONYM zegarem: powtórki, równoległe biegi, kolejny dzień, organizacje PENDING
// pominięte, izolacja A/B (RLS), CHECK zakresu w bazie.
describe('Dzienny zapis wskaźnika ryzyka (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let snapshots: RiskSnapshotService;

  const now = new Date('2027-04-10T01:30:00.000Z');
  const suffix = `risk-snapshot-e2e-${Date.now()}.test`;
  let orgA: string;
  let orgB: string;
  let orgPending: string;
  let courseIds: string[] = [];

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    snapshots = app.get(RiskSnapshotService);

    const courses = await Promise.all(
      [1, 2].map((n) =>
        prisma.course.create({
          data: { title: `Ryzyko ${n} ${suffix}`, category: 'EMAIL_SECURITY', durationMinutes: 5, mandatory: true, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
        }),
      ),
    );
    courseIds = courses.map((course) => course.id);

    orgA = (await prisma.organization.create({ data: { name: `A ${suffix}`, status: 'ACTIVE' } })).id;
    orgB = (await prisma.organization.create({ data: { name: `B ${suffix}`, status: 'ACTIVE' } })).id;
    orgPending = (await prisma.organization.create({ data: { name: `P ${suffix}`, status: 'PENDING_DOMAIN_VERIFICATION' } })).id;

    // A: 2 obowiązkowe, 1 ukończone => szkolenia 50, bez kampanii => wynik 50. B: brak przypisań => null.
    await tenantPrisma.runInOrgContext(orgA, async (tx) => {
      const user = await tx.user.create({ data: { organizationId: orgA, email: `p@a.${suffix}`, passwordHash: 'x', role: 'EMPLOYEE', status: 'ACTIVE' } });
      await tx.courseAssignment.create({ data: { organizationId: orgA, userId: user.id, courseId: courseIds[0], mandatory: true, status: 'COMPLETED', completedAt: now } });
      await tx.courseAssignment.create({ data: { organizationId: orgA, userId: user.id, courseId: courseIds[1], mandatory: true, status: 'NOT_STARTED' } });
    });
    await tenantPrisma.runInOrgContext(orgB, (tx) =>
      tx.user.create({ data: { organizationId: orgB, email: `p@b.${suffix}`, passwordHash: 'x', role: 'EMPLOYEE', status: 'ACTIVE' } }),
    );
  });

  afterAll(async () => {
    // Najpierw organizacje (kaskadowo przypisania i zapisy), potem kursy (RESTRICT).
    await prisma.organization.deleteMany({ where: { name: { endsWith: suffix } } });
    await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
    await app.close();
  });

  const rowsOf = (organizationId: string) =>
    tenantPrisma.runInOrgContext(organizationId, (tx) => tx.riskScoreSnapshot.findMany({ where: { organizationId }, orderBy: { day: 'asc' } }));

  it('zapisuje wynik każdej organizacji ACTIVE za dzień UTC; PENDING pominięta', async () => {
    const result = await snapshots.run(now);

    expect(result.failed).toBe(0);
    const [a, b, pending] = await Promise.all([rowsOf(orgA), rowsOf(orgB), rowsOf(orgPending)]);
    expect(a).toEqual([expect.objectContaining({ day: new Date('2027-04-10T00:00:00.000Z'), score: 50, trainingScore: 50, phishingScore: null })]);
    expect(b).toEqual([expect.objectContaining({ score: null, trainingScore: null, phishingScore: null })]);
    expect(pending).toEqual([]);
  });

  it('powtórka i równoległe biegi tego samego dnia: nadal jeden wiersz na organizację, wartości aktualizowane', async () => {
    await tenantPrisma.runInOrgContext(orgA, (tx) => tx.courseAssignment.updateMany({ where: { organizationId: orgA, status: 'NOT_STARTED' }, data: { status: 'COMPLETED', completedAt: now } }));

    // Upsert to natywne INSERT … ON CONFLICT - równoległe biegi nie dają błędów unikalności.
    const parallel = await Promise.allSettled([snapshots.run(now), snapshots.run(new Date(now.getTime() + 60_000))]);
    expect(parallel.map((outcome) => outcome.status)).toEqual(['fulfilled', 'fulfilled']);
    await snapshots.run(now);

    const a = await rowsOf(orgA);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ score: 0, trainingScore: 0 });
    expect(await rowsOf(orgB)).toHaveLength(1);
  });

  it('kolejny dzień dokłada nowy wiersz (historia do trendu)', async () => {
    await snapshots.run(new Date(now.getTime() + DAY_MS));

    expect((await rowsOf(orgA)).map((row) => row.day.toISOString().slice(0, 10))).toEqual(['2027-04-10', '2027-04-11']);
  });

  it('izolacja (RLS): w kontekście B nie widać zapisów A, a zapis z cudzym organizationId jest odrzucony', async () => {
    const visibleInB = await tenantPrisma.runInOrgContext(orgB, (tx) => tx.riskScoreSnapshot.findMany());
    expect(visibleInB.every((row) => row.organizationId === orgB)).toBe(true);
    expect(visibleInB.length).toBeGreaterThan(0);

    await expect(
      tenantPrisma.runInOrgContext(orgB, (tx) => tx.riskScoreSnapshot.create({ data: { organizationId: orgA, day: new Date('2027-01-01T00:00:00.000Z'), score: 10 } })),
    ).rejects.toThrow();
  });

  it('baza nie przyjmie wyniku spoza 0-100 (CHECK)', async () => {
    await expect(
      tenantPrisma.runInOrgContext(orgA, (tx) => tx.riskScoreSnapshot.create({ data: { organizationId: orgA, day: new Date('2027-01-02T00:00:00.000Z'), score: 101 } })),
    ).rejects.toThrow();
  });

  it('usunięcie organizacji kasuje jej zapisy (onDelete: Cascade)', async () => {
    const temp = (await prisma.organization.create({ data: { name: `T ${suffix}`, status: 'ACTIVE' } })).id;
    await snapshots.run(now);
    expect(await rowsOf(temp)).toHaveLength(1);

    await prisma.organization.delete({ where: { id: temp } });
    expect(await rowsOf(temp)).toEqual([]);
  });
});
