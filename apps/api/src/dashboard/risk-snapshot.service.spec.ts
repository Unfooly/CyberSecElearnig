import { RiskSnapshotService } from './risk-snapshot.service';

const NOW = new Date('2026-11-30T01:30:00Z');

function setup(organizationIds: string[], failing: string[] = []) {
  const pages = [organizationIds.map((id) => ({ id })), []];
  const prisma = { organization: { findMany: jest.fn().mockImplementation(() => Promise.resolve(pages.shift() ?? [])) } };
  const upsert = jest.fn().mockResolvedValue({});
  const tenantPrisma = { runInOrgContext: jest.fn((organizationId: string, fn: (tx: unknown) => unknown) => fn({ riskScoreSnapshot: { upsert } })) };
  const risk = {
    organizationScore: jest.fn((id: string) =>
      failing.includes(id) ? Promise.reject(new Error('boom')) : Promise.resolve({ score: 40, trainingScore: 40, phishingScore: null, level: 'MEDIUM', drivers: [] }),
    ),
  };
  const jobs = { registerRecurring: jest.fn() };
  const service = new RiskSnapshotService(prisma as never, tenantPrisma as never, risk as never, jobs as never);
  return { service, prisma, upsert, tenantPrisma, jobs };
}

describe('RiskSnapshotService (D-229)', () => {
  it('rejestruje dzienny job w UTC', () => {
    const { service, jobs } = setup([]);
    service.onModuleInit();
    expect(jobs.registerRecurring).toHaveBeenCalledWith(expect.objectContaining({ name: 'risk-score-snapshot', cron: '30 1 * * *' }));
  });

  it('tylko organizacje ACTIVE; upsert po (organizacja, dzień UTC) w kontekście tej organizacji', async () => {
    const { service, prisma, upsert, tenantPrisma } = setup(['org-a']);
    expect(await service.run(NOW)).toEqual({ saved: 1, failed: 0 });

    expect(prisma.organization.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: 'ACTIVE' }) }));
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledWith('org-a', expect.any(Function));
    const day = new Date('2026-11-30T00:00:00.000Z');
    expect(upsert).toHaveBeenCalledWith({
      where: { organizationId_day: { organizationId: 'org-a', day } },
      create: { organizationId: 'org-a', day, score: 40, trainingScore: 40, phishingScore: null },
      update: { score: 40, trainingScore: 40, phishingScore: null },
    });
  });

  it('błąd jednej organizacji nie zatrzymuje pozostałych', async () => {
    const { service, upsert } = setup(['org-a', 'org-b', 'org-c'], ['org-b']);
    expect(await service.run(NOW)).toEqual({ saved: 2, failed: 1 });
    expect(upsert).toHaveBeenCalledTimes(2);
  });
});
