import { StandingService } from './standing.service';

const NOW = new Date('2026-12-10T12:00:00Z');
const DAY = 24 * 3_600_000;
const HOUR = 3_600_000;

function service(ttlSeconds?: string, leaderboardEnabled = true) {
  const tx = {
    organization: { findUnique: jest.fn().mockResolvedValue({ timezone: 'Europe/Warsaw', leaderboardEnabled, name: 'Firma A' }) },
    user: {
      findMany: jest.fn().mockImplementation(async (args: { where: Record<string, unknown> }) =>
        // Kierownictwo (D-241): u1 (ukończona ścieżka zarządu, ważny certyfikat) i u3 (bez e-maila w nazwie: brak imienia; bez zapisu).
        args.where.isManagement === true
          ? [
              { id: 'u1', email: 'u1@a.test', firstName: 'Ola', lastName: 'Nowak', department: { name: 'IT' } },
              { id: 'u3', email: 'u3@a.test', firstName: null, lastName: null, department: null },
            ]
          : [{ id: 'u1', departmentId: 'd1' }, { id: 'u2', departmentId: null }],
      ),
    },
    department: { findMany: jest.fn().mockResolvedValue([{ id: 'd1', name: 'IT' }]) },
    courseAssignment: {
      findMany: jest.fn().mockImplementation(async (args: { where: Record<string, unknown>; select: Record<string, unknown> }) => {
        if (args.where.mandatory) return [{ userId: 'u1', status: 'COMPLETED' }];
        // Postęp zapisów ścieżki zarządu (enrollmentProgress).
        if ('courseId' in args.where) return [{ userId: 'u1', courseId: 'k1', completedAt: new Date('2026-11-20T09:00:00Z') }];
        if ('course' in args.select) {
          return [
            {
              completedAt: new Date('2026-12-01T10:00:00Z'),
              course: { title: 'Wyłudzone hasło' },
              user: { email: 'u1@a.test', firstName: 'Ola', lastName: 'Nowak', department: { name: 'IT' } },
            },
          ];
        }
        return [{ userId: 'u1' }];
      }),
      count: jest.fn().mockResolvedValue(1),
      // Ukończenia ligi zliczane w bazie po osobie (B-227).
      groupBy: jest.fn().mockResolvedValue([{ userId: 'u1', _count: { _all: 1 } }]),
    },
    userBadge: {
      findMany: jest.fn().mockResolvedValue([
        { badge: { code: 'curious-detective', hidden: true, rank: null } },
        { badge: { code: 'flawless-case', hidden: false, rank: 'LEGENDARY' } },
      ]),
    },
    phishingCampaign: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'c1', name: 'Kurier', windowStart: new Date('2026-11-02T08:00:00Z'), windowEnd: new Date('2026-11-03T08:00:00Z') },
        { id: 'c0', name: 'Niewysłana', windowStart: new Date('2026-11-01T08:00:00Z'), windowEnd: new Date('2026-11-03T08:00:00Z') },
      ]),
    },
    // groupBy po campaignId: kolejno dostarczone, kliknięte, wpisane dane, zgłoszone (Promise.all w tej kolejności).
    phishingCampaignRecipient: {
      groupBy: jest
        .fn()
        .mockResolvedValueOnce([{ campaignId: 'c1', _count: { _all: 3 } }])
        .mockResolvedValueOnce([{ campaignId: 'c1', _count: { _all: 1 } }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ campaignId: 'c1', _count: { _all: 2 } }]),
      findMany: jest.fn(),
    },
    learningPath: {
      findMany: jest.fn().mockResolvedValue([{ id: 'p1', name: 'Start w firmie' }, { id: 'p2', name: 'NIS2' }]),
      findFirst: jest.fn().mockResolvedValue({ id: 'p2', name: 'NIS2' }),
    },
    learningPathEnrollment: {
      groupBy: jest.fn().mockResolvedValue([{ pathId: 'p1', _count: { _all: 4 } }, { pathId: 'deleted', _count: { _all: 2 } }]),
      findMany: jest.fn().mockResolvedValue([{ id: 'e1', userId: 'u1', courseIds: ['k1'] }]),
    },
    certificate: {
      findMany: jest.fn().mockImplementation(async (args: { where: Record<string, unknown> }) =>
        'enrollmentId' in args.where
          ? [{ enrollmentId: 'e1', number: 'UNF-2026-ABCD2345', completedAt: new Date('2026-11-20T09:00:00Z') }]
          : [{ enrollment: { pathId: 'p1' } }, { enrollment: { pathId: 'p1' } }],
      ),
    },
  };
  const tenantPrisma = { runInOrgContext: jest.fn((organizationId: string, fn: (t: typeof tx) => unknown) => fn(tx)) };
  const config = { get: (key: string) => (key === 'RESULTS_CACHE_TTL_SECONDS' ? ttlSeconds : key === 'NODE_ENV' ? 'test' : undefined) };
  return { standing: new StandingService(tenantPrisma as never, config as never), tenantPrisma, tx };
}

const scoped = expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-a' }) });

describe('StandingService.getStanding (D-240)', () => {
  it('jedna transakcja w kontekście organizacji z JWT; każde zapytanie z organizationId; organizations po id; bez wyniku przypisań', async () => {
    const { standing, tenantPrisma, tx } = service();
    const result = await standing.getStanding('org-a', NOW);

    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledTimes(1);
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledWith('org-a', expect.any(Function), { maxWait: 5_000, timeout: 15_000 });
    expect(tx.organization.findUnique).toHaveBeenCalledWith({ where: { id: 'org-a' }, select: { timezone: true, leaderboardEnabled: true } });
    for (const call of [
      ...tx.user.findMany.mock.calls,
      ...tx.department.findMany.mock.calls,
      ...tx.courseAssignment.findMany.mock.calls,
      ...tx.courseAssignment.groupBy.mock.calls,
      ...tx.userBadge.findMany.mock.calls,
    ]) {
      expect(call[0]).toEqual(scoped);
    }
    expect(tx.user.findMany).toHaveBeenCalledWith({ where: { organizationId: 'org-a', status: 'ACTIVE', role: { not: 'SUPER_ADMIN' } }, select: { id: true, departmentId: true } });
    const quarter = { gte: new Date('2026-09-30T22:00:00Z'), lt: new Date('2026-12-31T23:00:00Z') };
    // Ukończenia z kwartału bez wyniku (premii za 100% nie ma - D-240), jednym zapytaniem zagregowanym po osobie (B-227).
    expect(tx.courseAssignment.groupBy).toHaveBeenCalledWith({ by: ['userId'], where: { organizationId: 'org-a', status: 'COMPLETED', completedAt: quarter }, _count: { _all: true } });
    expect(tx.userBadge.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-a', unlockedAt: quarter }) }));
    expect(tx.courseAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-a', mandatory: true, archivedAt: null } }));

    expect(result.timezone).toBe('Europe/Warsaw');
    // Osiągnięcie za wynik 100% (flawless-case) poza kafelkami.
    expect(result.league.totals).toEqual({ achievements: 1, easterEggs: 1, streaks: null });
    expect(result.compliance).toMatchObject({ scopePeople: 2, covered: 1, rate: 50 });
    // Kierownictwo (D-241): 1 z 2 osób z ukończoną ścieżką zarządu; zapytania z organizationId, kierownictwo - tylko aktywne konta z flagą.
    expect(result.compliance.management).toEqual({ boardPath: { id: 'p2', name: 'NIS2' }, people: 2, completed: 1 });
    expect(tx.learningPath.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-a', isBoardPath: true } }));
    expect(tx.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org-a', isManagement: true, status: 'ACTIVE', role: { not: 'SUPER_ADMIN' } } }),
    );
    for (const call of [...tx.learningPathEnrollment.findMany.mock.calls, ...tx.certificate.findMany.mock.calls]) expect(call[0]).toEqual(scoped);
    expect(JSON.stringify(result)).not.toMatch(/@|UNF-/);
  });

  it('bez wskazanej ścieżki zarządu: boardPath null, 0 ukończonych (Y = oznaczone kierownictwo), bez czytania zapisów', async () => {
    const { standing, tx } = service();
    tx.learningPath.findFirst.mockResolvedValue(null);
    const result = await standing.getStanding('org-a', NOW);
    expect(result.compliance.management).toEqual({ boardPath: null, people: 2, completed: 0 });
    expect(tx.learningPathEnrollment.findMany).not.toHaveBeenCalled();
  });

  it('ranking wyłączony w organizacji => enabled false, bez działów', async () => {
    const { standing } = service(undefined, false);
    const result = await standing.getStanding('org-a', NOW);
    expect(result.league).toMatchObject({ enabled: false, departments: [] });
  });
});

describe('StandingService.getEvidence (D-240)', () => {
  it('okres z ?days, każde zapytanie z organizationId, limit wierszy, bez wyników quizów; kampanie liczone w bazie (groupBy)', async () => {
    const { standing, tx } = service();
    const result = await standing.getEvidence('org-a', 90, NOW);

    expect(tx.organization.findUnique).toHaveBeenCalledWith({ where: { id: 'org-a' }, select: { name: true, timezone: true } });
    for (const call of [
      ...tx.user.findMany.mock.calls,
      ...tx.courseAssignment.findMany.mock.calls,
      ...tx.courseAssignment.count.mock.calls,
      ...tx.phishingCampaign.findMany.mock.calls,
      ...tx.learningPath.findMany.mock.calls,
      ...tx.learningPathEnrollment.groupBy.mock.calls,
      ...tx.certificate.findMany.mock.calls,
    ]) {
      expect(call[0]).toEqual(scoped);
    }
    // Odbiorcy: tylko groupBy z filtrem organizacji i kampanii, bez pobierania wierszy.
    expect(tx.phishingCampaignRecipient.findMany).not.toHaveBeenCalled();
    expect(tx.phishingCampaignRecipient.groupBy).toHaveBeenCalledTimes(4);
    for (const [args] of tx.phishingCampaignRecipient.groupBy.mock.calls) {
      expect(args.by).toEqual(['campaignId']);
      expect(args.where.AND[0]).toEqual({ organizationId: 'org-a', campaignId: { in: ['c1', 'c0'] } });
    }
    // Dostarczona jak isDelivered: wysłana albo kliknięta / zgłoszona (te sprzed visibleUntil = now bez opóźnienia).
    expect(tx.phishingCampaignRecipient.groupBy.mock.calls[0][0].where.AND[1]).toEqual({
      OR: [{ sentAt: { not: null } }, { clickedAt: { not: null, lte: NOW } }, { reportedAt: { not: null, lte: NOW } }],
    });

    const since = new Date(NOW.getTime() - 90 * DAY);
    const listArgs = tx.courseAssignment.findMany.mock.calls.find(([args]) => 'course' in args.select)![0];
    expect(listArgs.where).toMatchObject({ organizationId: 'org-a', status: 'COMPLETED', completedAt: { gte: since, lte: NOW }, user: { role: { not: 'SUPER_ADMIN' } } });
    // Dowód historyczny: bez filtra statusu konta i archiwizacji.
    expect(listArgs.where).not.toHaveProperty('archivedAt');
    expect(JSON.stringify(listArgs.where)).not.toMatch(/ACTIVE/);
    expect(listArgs.take).toBe(5000);
    expect(JSON.stringify(listArgs.select)).not.toMatch(/score|progress/);
    expect(tx.certificate.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-a', invalidatedAt: null } }));

    expect(result).toMatchObject({ organizationName: 'Firma A', periodDays: 90, from: since.toISOString(), generatedAt: NOW.toISOString(), visibilityDelayMinutes: 0 });
    expect(result.completions).toEqual({
      rows: [{ name: 'Ola Nowak', departmentName: 'IT', courseTitle: 'Wyłudzone hasło', completedAt: '2026-12-01T10:00:00.000Z' }],
      total: 1,
      truncated: false,
      limit: 5000,
    });
    // Kampania bez dostarczonych (c0) pominięta.
    expect(result.campaigns.rows).toEqual([
      { campaignId: 'c1', name: 'Kurier', windowStart: '2026-11-02T08:00:00.000Z', windowEnd: '2026-11-03T08:00:00.000Z', delivered: 3, clickRate: 33.3, submitRate: 0, reportRate: 66.7 },
    ]);
    expect(result.paths).toEqual([
      { pathId: 'p1', name: 'Start w firmie', enrolled: 4, certificatesValid: 2 },
      { pathId: 'p2', name: 'NIS2', enrolled: 0, certificatesValid: 0 },
    ]);
    // Ścieżka NIS2 dla zarządu (D-241): każda osoba z kierownictwa z numerem ważnego certyfikatu i datą albo „brak ukończenia” (null);
    // e-mail tylko zamiast brakującego imienia i nazwiska.
    expect(result.management).toEqual({
      boardPath: { id: 'p2', name: 'NIS2' },
      rows: [
        { name: 'Ola Nowak', departmentName: 'IT', certificateNumber: 'UNF-2026-ABCD2345', completedAt: '2026-11-20T09:00:00.000Z' },
        { name: 'u3@a.test', departmentName: null, certificateNumber: null, completedAt: null },
      ],
    });
    for (const call of [...tx.learningPathEnrollment.findMany.mock.calls, ...tx.learningPath.findFirst.mock.calls]) expect(call[0]).toEqual(scoped);
    expect(JSON.stringify(result)).not.toMatch(/u1@a\.test|score/);
  });

  it('opóźnienie widoczności z RESULTS_CACHE_TTL_SECONDS w warunkach groupBy; „lista skrócona”, gdy wierszy więcej niż limit', async () => {
    const { standing, tx } = service('3600');
    tx.courseAssignment.count.mockResolvedValue(7000);
    const result = await standing.getEvidence('org-a', 365, NOW);
    const hourAgo = new Date(NOW.getTime() - HOUR);
    expect(result.visibilityDelayMinutes).toBe(60);
    expect(tx.phishingCampaignRecipient.groupBy.mock.calls[1][0].where.AND[1]).toEqual({ clickedAt: { not: null, lte: hourAgo } });
    expect(tx.phishingCampaignRecipient.groupBy.mock.calls[3][0].where.AND[1]).toEqual({ reportedAt: { not: null, lte: hourAgo } });
    expect(result.completions).toMatchObject({ total: 7000, truncated: true });
  });
});
