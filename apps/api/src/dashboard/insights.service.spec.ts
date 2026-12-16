import { InsightsService } from './insights.service';

const NOW = new Date('2026-12-10T12:00:00Z');
const ADMIN = { userId: 'u-admin', organizationId: 'org-a', role: 'ORG_ADMIN', email: 'admin@a.test' } as never;

interface BoardMock {
  boardPath: { id: string; name: string } | null;
  management: { id: string; email: string; firstName: string | null; lastName: string | null; department: { name: string } | null }[];
  enrollments: { id: string; userId: string; courseIds: string[] }[];
  completed: { userId: string; courseId: string; completedAt: Date }[];
  certificates: { enrollmentId: string; number: string; completedAt: Date }[];
}

const NO_BOARD: BoardMock = { boardPath: null, management: [], enrollments: [], completed: [], certificates: [] };

function service(ttlSeconds?: string, board: BoardMock = NO_BOARD) {
  const identities = [
    { id: 'u1', email: 'u1@a.test', firstName: 'Ola', lastName: 'Nowa', department: { name: 'IT' } },
    { id: 'u2', email: 'u2@a.test', firstName: null, lastName: null, department: null },
    ...board.management,
  ];
  const tx = {
    organization: { findUnique: jest.fn().mockResolvedValue({ timezone: 'Europe/Warsaw' }) },
    user: {
      findMany: jest.fn().mockImplementation(async (args: { where: Record<string, unknown> }) => {
        // Kierownictwo (D-241).
        if (args.where.isManagement === true) return board.management;
        // Tożsamości członków grup (tylko w liście osób).
        if ('id' in args.where) return identities.filter((row) => (args.where.id as { in: string[] }).in.includes(row.id));
        // Fakty grup: konta.
        return [
          { id: 'u1', status: 'ACTIVE', emailVerifiedAt: new Date('2026-12-08T00:00:00Z'), createdAt: new Date('2026-12-01T00:00:00Z') },
          { id: 'u2', status: 'ACTIVE', emailVerifiedAt: new Date('2025-01-01T00:00:00Z'), createdAt: new Date('2025-01-01T00:00:00Z') },
          ...board.management.map((row) => ({ id: row.id, status: 'ACTIVE', emailVerifiedAt: new Date('2025-01-01T00:00:00Z'), createdAt: new Date('2025-01-01T00:00:00Z') })),
        ];
      }),
    },
    learningPath: { findFirst: jest.fn().mockResolvedValue(board.boardPath) },
    // Reakcje automatyczne (D-244): włączona kompletna (FIRST_CLICK, wyniki osobowe włączone), włączona bez celu (NEW_EMPLOYEES - ścieżkę
    // usunięto), zaległe włączone, ale przypomnienia organizacji wyłączone - bez znacznika.
    riskGroupReactionSetting: {
      findMany: jest.fn().mockResolvedValue([
        { group: 'NEW_EMPLOYEES', enabled: true, courseId: null, pathId: null },
        { group: 'FIRST_CLICK', enabled: true, courseId: 'course-1', pathId: null },
        { group: 'OVERDUE_TRAINING', enabled: true, courseId: null, pathId: null },
      ]),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ personalResultsEnabled: true }]),
    trainingReminderSettings: { findUnique: jest.fn().mockResolvedValue({ remindersEnabled: false }) },
    learningPathEnrollment: { findMany: jest.fn().mockResolvedValue(board.enrollments) },
    certificate: { findMany: jest.fn().mockResolvedValue(board.certificates) },
    phishingCampaignRecipient: {
      findMany: jest.fn().mockImplementation(async (args: { where: Record<string, unknown> }) => {
        if ('clickedAt' in args.where) return [{ userId: 'u2', campaignId: 'c1', sentAt: new Date('2026-12-05T08:00:00Z'), clickedAt: new Date('2026-12-05T09:00:00Z'), reportedAt: null }];
        return [];
      }),
    },
    phishingCampaign: { findMany: jest.fn().mockResolvedValue([]) },
    courseAssignment: {
      findMany: jest.fn().mockImplementation(async (args: { where: Record<string, unknown> }) =>
        // Postęp ścieżki zarządu (enrollmentProgress) albo zaległe obowiązkowe (fakty grup).
        args.where.status === 'COMPLETED' ? board.completed : [{ userId: 'u2', status: 'NOT_STARTED', dueDate: new Date('2026-12-01T00:00:00Z') }],
      ),
    },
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
      ...tx.learningPath.findFirst.mock.calls,
      ...tx.phishingCampaignRecipient.findMany.mock.calls,
      ...tx.phishingCampaign.findMany.mock.calls,
      ...tx.courseAssignment.findMany.mock.calls,
      ...tx.threatReport.count.mock.calls,
      ...tx.threatReport.findMany.mock.calls,
    ]) {
      expect(call[0]).toEqual(scoped);
    }
    expect(tx.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-a', role: { not: 'SUPER_ADMIN' } } }));
    // Kierownictwo (D-241): tylko aktywne konta organizacji z flagą, bez operatorów platformy; ścieżka zarządu po organizationId.
    expect(tx.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org-a', isManagement: true, status: 'ACTIVE', role: { not: 'SUPER_ADMIN' } } }),
    );
    expect(tx.learningPath.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-a', isBoardPath: true } }));
    expect(tx.courseAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ mandatory: true, archivedAt: null }) }));
    // Bez opóźnienia (NODE_ENV=test): okres zgłoszeń z ?days, do teraz.
    expect(tx.threatReport.count).toHaveBeenCalledWith({ where: { organizationId: 'org-a', createdAt: { gte: new Date('2026-11-10T12:00:00Z'), lte: NOW } } });
    // Lista: tylko prawdziwe zgłoszenia, bez działu, zgłaszającego i dopasowania do kampanii.
    const listArgs = tx.threatReport.findMany.mock.calls[0][0];
    expect(listArgs.where.kind).toBe('REAL');
    expect(Object.keys(listArgs.select).sort()).toEqual(['contentPurgedAt', 'createdAt', 'id', 'status', 'subject']);
    // „Czeka teraz” (D-280): bez okresu (tylko górna granica - opóźnienie widoczności), prawdziwe nieocenione, najstarsze 2.
    const toReview = { organizationId: 'org-a', kind: 'REAL', status: { in: ['NEW', 'IN_REVIEW'] }, createdAt: { lte: NOW } };
    expect(tx.threatReport.count).toHaveBeenCalledWith({ where: toReview });
    const waitingArgs = tx.threatReport.findMany.mock.calls[1][0];
    expect(waitingArgs).toMatchObject({ where: toReview, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 2 });
    expect(Object.keys(waitingArgs.select).sort()).toEqual(['contentPurgedAt', 'createdAt', 'id', 'status', 'subject']);
    // Filtry listy (D-350): z okresu, tylko prawdziwe, te same pola co lista „Wszystkie”.
    const inPeriod = { organizationId: 'org-a', kind: 'REAL', createdAt: { gte: new Date('2026-11-10T12:00:00Z'), lte: NOW } };
    expect(tx.threatReport.findMany).toHaveBeenCalledTimes(4);
    const [, , awaitingArgs, threatArgs] = tx.threatReport.findMany.mock.calls.map((call) => call[0]);
    expect(awaitingArgs).toEqual({ ...listArgs, where: { ...inPeriod, status: { in: ['NEW', 'IN_REVIEW'] } } });
    expect(threatArgs).toEqual({ ...listArgs, where: { ...inPeriod, status: 'THREAT' } });
  });

  it('opóźnienie widoczności z RESULTS_CACHE_TTL_SECONDS: zgłoszenia i kliknięcia tylko sprzed godziny', async () => {
    const { insights, tx } = service('3600');
    const result = await insights.getInsights('org-a', 30, NOW);
    const hourAgo = new Date(NOW.getTime() - 3_600_000);
    expect(result.visibilityDelayMinutes).toBe(60);
    expect(tx.threatReport.count).toHaveBeenCalledWith({ where: { organizationId: 'org-a', createdAt: { gte: new Date('2026-11-10T12:00:00Z'), lte: hourAgo } } });
    expect(tx.threatReport.count).toHaveBeenCalledWith({ where: expect.objectContaining({ kind: 'REAL', createdAt: { lte: hourAgo } }) });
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
    // Znacznik „auto” (D-244): tylko reakcja włączona I z celem (ścieżka usunięta - bez znacznika), w kolejności grup.
    expect(result.riskGroupReactions).toEqual(['FIRST_CLICK']);
    expect(result.reports).toEqual({
      total: 1,
      realThreats: 1,
      awaitingReview: 1,
      recent: [{ id: 't1', subject: 'Faktura', contentPurged: false, createdAt: '2026-12-09T08:00:00.000Z', status: 'TO_REVIEW' }],
      recentToReview: [{ id: 't1', subject: 'Faktura', contentPurged: false, createdAt: '2026-12-09T08:00:00.000Z', status: 'TO_REVIEW' }],
      recentThreats: [{ id: 't1', subject: 'Faktura', contentPurged: false, createdAt: '2026-12-09T08:00:00.000Z', status: 'TO_REVIEW' }],
      toReviewNow: { count: 1, oldest: [{ id: 't1', subject: 'Faktura', contentPurged: false, createdAt: '2026-12-09T08:00:00.000Z', status: 'TO_REVIEW' }] },
    });
    expect(JSON.stringify(result)).not.toMatch(/@|u1|u2/);
  });
});

describe('InsightsService.getCalendar (D-350)', () => {
  it('wskazany miesiąc w strefie organizacji, tylko w kontekście organizacji z JWT i z filtrem organizationId', async () => {
    const { insights, tenantPrisma, tx } = service();
    const calendar = await insights.getCalendar('org-a', '2026-11', NOW);

    expect(calendar).toMatchObject({ month: '2026-11', today: '2026-12-10', minCount: 3 });
    expect(calendar.days).toHaveLength(30);
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledTimes(1);
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledWith('org-a', expect.any(Function), { maxWait: 5_000, timeout: 15_000 });
    expect(tx.organization.findUnique).toHaveBeenCalledWith({ where: { id: 'org-a' }, select: { timezone: true } });
    expect(tx.phishingCampaignRecipient.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org-a', sentAt: { gte: new Date('2026-10-31T23:00:00Z'), lt: new Date('2026-11-30T23:00:00Z') } } }),
    );
    for (const call of tx.phishingCampaign.findMany.mock.calls) expect(call[0]).toEqual(scoped);
    // Sam kalendarz - bez grup ryzyka i zgłoszeń.
    expect(tx.user.findMany).not.toHaveBeenCalled();
    expect(tx.threatReport.findMany).not.toHaveBeenCalled();
  });

  it('zakres: 12 miesięcy wstecz i w przód; dalej 400 bez czytania kampanii', async () => {
    const { insights, tx } = service();
    expect((await insights.getCalendar('org-a', '2025-12', NOW)).month).toBe('2025-12');
    expect((await insights.getCalendar('org-a', '2027-12', NOW)).month).toBe('2027-12');
    tx.phishingCampaign.findMany.mockClear();
    for (const month of ['2025-11', '2028-01']) await expect(insights.getCalendar('org-a', month, NOW)).rejects.toThrow('poza zakresem');
    expect(tx.phishingCampaign.findMany).not.toHaveBeenCalled();
  });
});

describe('InsightsService.riskGroupPeople (D-239)', () => {
  it('wyłącznie przez bramkę wyników osobowych z zakresem RISK_GROUPS i dłuższym limitem transakcji; e-mail tylko bez imienia i nazwiska', async () => {
    const { insights, phishingResults, tx } = service();
    const result = await insights.riskGroupPeople(ADMIN, NOW);

    expect(phishingResults.readPersonalAudited).toHaveBeenCalledWith(ADMIN, 'RISK_GROUPS', expect.any(Function), { maxWait: 5_000, timeout: 15_000 });
    expect(tx.user.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { organizationId: 'org-a', id: { in: ['u2', 'u1'] } } }));
    expect(result.limit).toBe(50);
    // Bez ścieżki zarządu - grupy kierownictwa nie ma na liście (nie da się jej policzyć).
    expect(result.groups).toEqual([
      { kind: 'FIRST_CLICK', total: 1, people: [{ userId: 'u2', name: null, email: 'u2@a.test', departmentName: null }] },
      { kind: 'REPEAT_CLICK', total: 0, people: [] },
      { kind: 'OVERDUE_TRAINING', total: 1, people: [{ userId: 'u2', name: null, email: 'u2@a.test', departmentName: null }] },
      { kind: 'NEW_EMPLOYEES', total: 1, people: [{ userId: 'u1', name: 'Ola Nowa', email: null, departmentName: 'IT' }] },
    ]);
  });

  it('kierownictwo bez ścieżki NIS2 (D-241): lista tylko osób bez ukończonej ścieżki zarządu (ważny certyfikat albo wszystkie kursy = ukończona)', async () => {
    const { insights, tx } = service(undefined, BOARD);
    const result = await insights.riskGroupPeople(ADMIN, NOW);
    expect(result.groups.map((group) => group.kind)).toEqual(['FIRST_CLICK', 'REPEAT_CLICK', 'OVERDUE_TRAINING', 'NEW_EMPLOYEES', 'MANAGEMENT_NIS2']);
    expect(result.groups[4]).toEqual({
      kind: 'MANAGEMENT_NIS2',
      total: 2,
      people: [
        { userId: 'm3', name: 'Celina Trzecia', email: null, departmentName: null },
        { userId: 'm4', name: 'Dawid Czwarty', email: null, departmentName: 'Zarząd' },
      ],
    });
    // Postęp i certyfikaty tylko z zapisów ścieżki zarządu tej organizacji.
    expect(tx.learningPathEnrollment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org-a', pathId: 'board', userId: { in: ['m1', 'm2', 'm3', 'm4'] } } }),
    );
    expect(tx.certificate.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-a', invalidatedAt: null }) }));
  });
});

// Kierownictwo: m1 - ważny certyfikat; m2 - ukończone wszystkie kursy (certyfikat jeszcze nie pobrany); m3 - 1 z 2 kursów; m4 - bez zapisu.
const BOARD: BoardMock = {
  boardPath: { id: 'board', name: 'NIS2 dla zarządu' },
  management: [
    { id: 'm1', email: 'm1@a.test', firstName: 'Adam', lastName: 'Pierwszy', department: { name: 'Zarząd' } },
    { id: 'm2', email: 'm2@a.test', firstName: 'Beata', lastName: 'Druga', department: { name: 'Zarząd' } },
    { id: 'm3', email: 'm3@a.test', firstName: 'Celina', lastName: 'Trzecia', department: null },
    { id: 'm4', email: 'm4@a.test', firstName: 'Dawid', lastName: 'Czwarty', department: { name: 'Zarząd' } },
  ],
  enrollments: [
    { id: 'e1', userId: 'm1', courseIds: ['c1', 'c2'] },
    { id: 'e2', userId: 'm2', courseIds: ['c1', 'c2'] },
    { id: 'e3', userId: 'm3', courseIds: ['c1', 'c2'] },
  ],
  completed: [
    { userId: 'm1', courseId: 'c1', completedAt: new Date('2026-11-01T10:00:00Z') },
    { userId: 'm1', courseId: 'c2', completedAt: new Date('2026-11-02T10:00:00Z') },
    { userId: 'm2', courseId: 'c1', completedAt: new Date('2026-11-03T10:00:00Z') },
    { userId: 'm2', courseId: 'c2', completedAt: new Date('2026-11-04T10:00:00Z') },
    { userId: 'm3', courseId: 'c1', completedAt: new Date('2026-11-05T10:00:00Z') },
  ],
  certificates: [{ enrollmentId: 'e1', number: 'UNF-2026-AAAA2222', completedAt: new Date('2026-11-02T10:00:00Z') }],
};

describe('InsightsService.getInsights - kierownictwo (D-241)', () => {
  it('bez ścieżki zarządu - grupa niedostępna z powodem NO_BOARD_PATH; ścieżka bez kierownictwa - NO_MANAGEMENT', async () => {
    const none = await service().insights.getInsights('org-a', 30, NOW);
    expect(none.riskGroups.groups[4]).toEqual({ kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_BOARD_PATH', count: null });
    const noPeople = await service(undefined, { ...NO_BOARD, boardPath: { id: 'board', name: 'NIS2' } }).insights.getInsights('org-a', 30, NOW);
    expect(noPeople.riskGroups.groups[4]).toEqual({ kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_MANAGEMENT', count: null });
  });

  it('liczba = kierownictwo bez ukończonej ścieżki zarządu, z progiem (2 osoby => null); bez ukończeń 4 osoby => 4', async () => {
    const two = await service(undefined, BOARD).insights.getInsights('org-a', 30, NOW);
    expect(two.riskGroups.groups[4]).toEqual({ kind: 'MANAGEMENT_NIS2', available: true, unavailableReason: null, count: null });
    const three = await service(undefined, { ...BOARD, certificates: [], completed: [] }).insights.getInsights('org-a', 30, NOW);
    // m1 bez certyfikatu i bez ukończeń, m2-m4 też - 4 osoby bez ścieżki.
    expect(three.riskGroups.groups[4]).toMatchObject({ available: true, count: 4 });
    expect(JSON.stringify(two)).not.toMatch(/@|m1|m2|m3|m4/);
  });
});
