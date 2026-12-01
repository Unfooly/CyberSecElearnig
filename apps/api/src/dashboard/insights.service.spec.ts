import { InsightsService } from './insights.service';

const NOW = new Date('2026-12-10T12:00:00Z');
const ADMIN = { userId: 'u-admin', organizationId: 'org-a', role: 'ORG_ADMIN', email: 'admin@a.test' } as never;

function service(ttlSeconds?: string) {
  const tx = {
    organization: { findUnique: jest.fn().mockResolvedValue({ timezone: 'Europe/Warsaw' }) },
    user: {
      findMany: jest
        .fn()
        // Fakty grup: konta.
        .mockResolvedValueOnce([
          { id: 'u1', status: 'ACTIVE', emailVerifiedAt: new Date('2026-12-08T00:00:00Z'), createdAt: new Date('2026-12-01T00:00:00Z') },
          { id: 'u2', status: 'ACTIVE', emailVerifiedAt: new Date('2025-01-01T00:00:00Z'), createdAt: new Date('2025-01-01T00:00:00Z') },
        ])
        // Tożsamości członków grup (tylko w liście osób).
        .mockResolvedValueOnce([
          { id: 'u1', email: 'u1@a.test', firstName: 'Ola', lastName: 'Nowa', department: { name: 'IT' } },
          { id: 'u2', email: 'u2@a.test', firstName: null, lastName: null, department: null },
        ]),
    },
    phishingCampaignRecipient: {
      findMany: jest.fn().mockImplementation(async (args: { where: Record<string, unknown> }) => {
        if ('clickedAt' in args.where) return [{ userId: 'u2', campaignId: 'c1', sentAt: new Date('2026-12-05T08:00:00Z'), clickedAt: new Date('2026-12-05T09:00:00Z'), reportedAt: null }];
        return [];
      }),
    },
    phishingCampaign: { findMany: jest.fn().mockResolvedValue([]) },
    courseAssignment: { findMany: jest.fn().mockResolvedValue([{ userId: 'u2', status: 'NOT_STARTED', dueDate: new Date('2026-12-01T00:00:00Z') }]) },
    threatReport: {
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([{ id: 't1', status: 'NEW', subject: 'Faktura', contentPurgedAt: null, createdAt: new Date('2026-12-09T08:00:00Z') }]),
    },
  };
  const tenantPrisma = { runInOrgContext: jest.fn((organizationId: string, fn: (t: typeof tx) => unknown) => fn(tx)) };
  const phishingResults = { readPersonalAudited: jest.fn((user: unknown, scope: string, read: (t: typeof tx) => unknown) => read(tx)) };
  const config = { get: (key: string) => (key === 'RESULTS_CACHE_TTL_SECONDS' ? ttlSeconds : key === 'NODE_ENV' ? 'test' : undefined) };
  return { insights: new InsightsService(tenantPrisma as never, phishingResults as never, config as never), tenantPrisma, phishingResults, tx };
}

const scoped = expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-a' }) });

describe('InsightsService.getInsights (D-239)', () => {
  it('czyta wyłącznie w kontekście organizacji z JWT; każde zapytanie na danych klienta filtruje po organizationId', async () => {
    const { insights, tenantPrisma, tx } = service();
    await insights.getInsights('org-a', 30, NOW);

    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledTimes(1);
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledWith('org-a', expect.any(Function), { maxWait: 5_000, timeout: 15_000 });
    // Tabela organizations jest globalna - tylko po id organizacji z JWT.
    expect(tx.organization.findUnique).toHaveBeenCalledWith({ where: { id: 'org-a' }, select: { timezone: true } });
    for (const call of [
      ...tx.user.findMany.mock.calls,
      ...tx.phishingCampaignRecipient.findMany.mock.calls,
      ...tx.phishingCampaign.findMany.mock.calls,
      ...tx.courseAssignment.findMany.mock.calls,
      ...tx.threatReport.count.mock.calls,
      ...tx.threatReport.findMany.mock.calls,
    ]) {
      expect(call[0]).toEqual(scoped);
    }
    expect(tx.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-a', role: { not: 'SUPER_ADMIN' } } }));
    expect(tx.courseAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ mandatory: true, archivedAt: null }) }));
    // Bez opóźnienia (NODE_ENV=test): okres zgłoszeń z ?days, do teraz.
    expect(tx.threatReport.count).toHaveBeenCalledWith({ where: { organizationId: 'org-a', createdAt: { gte: new Date('2026-11-10T12:00:00Z'), lte: NOW } } });
    // Lista: tylko prawdziwe zgłoszenia, bez działu, zgłaszającego i dopasowania do kampanii.
    const listArgs = tx.threatReport.findMany.mock.calls[0][0];
    expect(listArgs.where.kind).toBe('REAL');
    expect(Object.keys(listArgs.select).sort()).toEqual(['contentPurgedAt', 'createdAt', 'id', 'status', 'subject']);
  });

  it('opóźnienie widoczności z RESULTS_CACHE_TTL_SECONDS: zgłoszenia i kliknięcia tylko sprzed godziny', async () => {
    const { insights, tx } = service('3600');
    const result = await insights.getInsights('org-a', 30, NOW);
    const hourAgo = new Date(NOW.getTime() - 3_600_000);
    expect(result.visibilityDelayMinutes).toBe(60);
    expect(tx.threatReport.count).toHaveBeenCalledWith({ where: { organizationId: 'org-a', createdAt: { gte: new Date('2026-11-10T12:00:00Z'), lte: hourAgo } } });
    expect(tx.phishingCampaignRecipient.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ clickedAt: expect.objectContaining({ lte: hourAgo }) }) }),
    );
  });

  it('składa odpowiedź: grupy po progu, kalendarz w strefie, zgłoszenia bez danych osobowych', async () => {
    const { insights } = service();
    const result = await insights.getInsights('org-a', 30, NOW);

    expect(result).toMatchObject({ periodDays: 30, timezone: 'Europe/Warsaw', visibilityDelayMinutes: 0 });
    // 1 osoba w pierwszym kliknięciu, 1 zaległa, 1 nowa - poniżej progu 3 => null.
    expect(result.riskGroups.groups.map((group) => group.count)).toEqual([null, 0, null, null, null]);
    expect(result.calendar).toMatchObject({ month: '2026-12', minCount: 3 });
    expect(result.reports).toEqual({
      total: 1,
      realThreats: 1,
      awaitingReview: 1,
      recent: [{ id: 't1', subject: 'Faktura', contentPurged: false, createdAt: '2026-12-09T08:00:00.000Z', status: 'TO_REVIEW' }],
    });
    expect(JSON.stringify(result)).not.toMatch(/@|u1|u2/);
  });
});

describe('InsightsService.riskGroupPeople (D-239)', () => {
  it('wyłącznie przez bramkę wyników osobowych z zakresem RISK_GROUPS i dłuższym limitem transakcji; e-mail tylko bez imienia i nazwiska', async () => {
    const { insights, phishingResults, tx } = service();
    const result = await insights.riskGroupPeople(ADMIN, NOW);

    expect(phishingResults.readPersonalAudited).toHaveBeenCalledWith(ADMIN, 'RISK_GROUPS', expect.any(Function), { maxWait: 5_000, timeout: 15_000 });
    expect(tx.user.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { organizationId: 'org-a', id: { in: ['u2', 'u1'] } } }));
    expect(result.limit).toBe(50);
    expect(result.groups).toEqual([
      { kind: 'FIRST_CLICK', total: 1, people: [{ userId: 'u2', name: null, email: 'u2@a.test', departmentName: null }] },
      { kind: 'REPEAT_CLICK', total: 0, people: [] },
      { kind: 'OVERDUE_TRAINING', total: 1, people: [{ userId: 'u2', name: null, email: 'u2@a.test', departmentName: null }] },
      { kind: 'NEW_EMPLOYEES', total: 1, people: [{ userId: 'u1', name: 'Ola Nowa', email: null, departmentName: 'IT' }] },
    ]);
  });
});
