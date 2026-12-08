import { AssignmentStatus } from '@prisma/client';
import { departmentRowsFromGroups, Group, summaryRowFromStats, totalStats } from '../phishing/results/results-aggregation';
import { MIN_RISK_DEPARTMENT_SIZE, RiskService } from './risk.service';

const NOW = new Date('2026-11-29T12:00:00Z');
const PAST = new Date('2026-11-01T00:00:00Z');

interface Fixture {
  departments: { id: string; name: string; simulationDifficulty?: string }[];
  users: { departmentId: string | null }[];
  assignments: { status: AssignmentStatus; dueDate: Date | null; user: { departmentId: string | null } }[];
  groups?: Group[];
  snapshots?: { day: Date; score: number | null; trainingScore: number | null; phishingScore: number | null }[];
}

function service(fixture: Fixture) {
  const tx = {
    department: { findMany: jest.fn().mockResolvedValue(fixture.departments) },
    user: { findMany: jest.fn().mockResolvedValue(fixture.users) },
    courseAssignment: { findMany: jest.fn().mockResolvedValue(fixture.assignments) },
    riskScoreSnapshot: { findMany: jest.fn().mockResolvedValue(fixture.snapshots ?? []) },
  };
  const tenantPrisma = { runInOrgContext: jest.fn((organizationId: string, fn: (t: typeof tx) => unknown) => fn(tx)) };
  // Serwis wyników symulacji oddaje wiersze już po progu - tu liczone z tych samych funkcji co w prawdziwym serwisie.
  const groups = fixture.groups ?? [];
  const phishingResults = {
    organizationRowsForRisk: jest.fn().mockResolvedValue({ total: summaryRowFromStats('ALL', null, '', totalStats(groups)), departments: departmentRowsFromGroups(groups) }),
  };
  return { risk: new RiskService(tenantPrisma as never, phishingResults as never), tenantPrisma, tx, phishingResults };
}

const ADMIN = { userId: 'u-a', organizationId: 'org-a', role: 'ORG_ADMIN', email: 'a@a.test' } as never;

const people = (departmentId: string | null, count: number) => Array.from({ length: count }, () => ({ departmentId }));
const assignment = (departmentId: string | null, status: AssignmentStatus, dueDate: Date | null = null) => ({ status, dueDate, user: { departmentId } });
const stats = (delivered: number, clicked: number, submitted: number, reported: number) => ({ delivered, clicked, submitted, reported, reportedAfterClick: 0, reportedAfterAnalysis: 0 });

describe('RiskService.overview (D-228)', () => {
  it('pyta bazę wyłącznie w kontekście organizacji z JWT i filtruje po organizationId', async () => {
    const { risk, tenantPrisma, tx, phishingResults } = service({ departments: [], users: [], assignments: [] });
    await risk.overview(ADMIN, NOW);
    expect(phishingResults.organizationRowsForRisk).toHaveBeenCalledWith(ADMIN, NOW);
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledWith('org-a', expect.any(Function));
    for (const model of [tx.department, tx.user, tx.courseAssignment]) {
      expect(model.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-a' }) }));
    }
  });

  it('dział od progu ma własny wiersz z phishingiem; zaległe = OVERDUE albo termin minął; sortowanie od najwyższego ryzyka', async () => {
    const { risk } = service({
      departments: [
        { id: 'it', name: 'IT' },
        { id: 'sales', name: 'Sprzedaż' },
      ],
      users: [...people('it', 5), ...people('sales', 6)],
      assignments: [
        ...Array.from({ length: 5 }, () => assignment('it', AssignmentStatus.COMPLETED)),
        assignment('sales', AssignmentStatus.COMPLETED),
        assignment('sales', AssignmentStatus.OVERDUE),
        assignment('sales', AssignmentStatus.NOT_STARTED, PAST),
        assignment('sales', AssignmentStatus.IN_PROGRESS),
      ],
      groups: [
        { key: 'sales', departmentId: 'sales', name: 'Sprzedaż', stats: stats(6, 3, 1, 0) },
        { key: 'it', departmentId: 'it', name: 'IT', stats: stats(5, 0, 0, 4) },
      ],
    });
    const result = await risk.overview(ADMIN, NOW);

    expect(result.departments.map((row) => row.name)).toEqual(['Sprzedaż', 'IT']);
    const sales = result.departments[0];
    // szkolenia: 3 nieukończone, 2 zaległe => 100 × (3 + 1) / 4 = 100; phishing: 1,5 × 50 + 1,5 × 16,7 = 100
    expect(sales).toMatchObject({ kind: 'DEPARTMENT', people: 6, trainingScore: 100, phishingScore: 100, score: 100, level: 'HIGH' });
    expect(sales.drivers.map((driver) => driver.code)).toEqual(['SUBMITS', 'CLICKS', 'OVERDUE', 'INCOMPLETE', 'LOW_REPORTING']);
    expect(result.departments[1]).toMatchObject({ name: 'IT', score: 0, level: 'LOW' });
    expect(result.recommendations).toEqual([{ departmentName: 'Sprzedaż', driver: { code: 'SUBMITS', value: 16.7 } }]);
    expect(result.organization.people).toBe(11);
    expect(result.minDepartmentSize).toBe(MIN_RISK_DEPARTMENT_SIZE);
    // Składowe obok wyniku (dashboard A2): % ukończonych obowiązkowych i procenty phishingu z wierszy po progu.
    expect(sales).toMatchObject({ completionRate: 25, clickRate: 50, reportRate: 0 });
    expect(result.departments[1]).toMatchObject({ completionRate: 100, clickRate: 0, reportRate: 80 });
    // Organizacja: 6/9 ukończonych; phishing 3/11 kliknęło, 4/11 zgłosiło.
    expect(result.organization).toMatchObject({ completionRate: 67, clickRate: 27.3, reportRate: 36.4 });
  });

  it('małe działy razem w „Pozostałe”; za mały wiersz zbiorczy wciąga najmniejszy widoczny dział (bez różnicy organizacja − działy)', async () => {
    const { risk } = service({
      departments: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
        { id: 'c', name: 'C' },
        { id: 'd', name: 'D' },
      ],
      users: [...people('a', 8), ...people('b', 5), ...people('c', 2), ...people(null, 1)],
      assignments: [assignment('c', AssignmentStatus.NOT_STARTED)],
    });
    const result = await risk.overview(ADMIN, NOW);

    // C (2) + bez działu (1) = 3 < 5 => dokładamy B (5) => „Pozostałe” 8 osób; widoczny tylko A.
    expect(result.departments.map((row) => [row.kind, row.name, row.people])).toEqual([
      ['OTHER', expect.stringMatching(/^Pozostałe działy/), 8],
      ['DEPARTMENT', 'A', 8],
    ]);
    expect(result.departments.some((row) => row.name === 'C' || row.name === 'B')).toBe(false);
    expect(result.departments[0].phishingScore).toBeNull();
    // Wiersz zbiorczy nie ma phishingu; ukończenie z przypisań połączonych działów (C: 0 z 1).
    expect(result.departments[0]).toMatchObject({ completionRate: 0, clickRate: null, reportRate: null });
    // Dział bez przypisań: brak procentu ukończenia (nie 0).
    expect(result.departments[1].completionRate).toBeNull();
  });

  it('trudność symulacji (D-242): wiersz działu ma ustawienie działu, „Bez działu” i „Pozostałe” - null; organizacja bez pola', async () => {
    const { risk } = service({
      departments: [
        { id: 'a', name: 'A', simulationDifficulty: 'VERY_HARD' },
        { id: 'b', name: 'B', simulationDifficulty: 'EASY' },
        { id: 'c', name: 'C', simulationDifficulty: 'HARD' },
      ] as Fixture['departments'],
      users: [...people('a', 6), ...people(null, 5), ...people('b', 3), ...people('c', 2)],
      assignments: [],
    });
    const result = await risk.overview(ADMIN, NOW);
    const byName = Object.fromEntries(result.departments.map((row) => [row.kind, row]));
    expect(byName.DEPARTMENT).toMatchObject({ name: 'A', simulationDifficulty: 'VERY_HARD' });
    expect(byName.NO_DEPARTMENT).toMatchObject({ simulationDifficulty: null });
    expect(byName.OTHER).toMatchObject({ people: 5, simulationDifficulty: null });
    expect(result.organization).not.toHaveProperty('simulationDifficulty');
  });

  it('cała organizacja poniżej progu: brak wierszy działów, tylko wynik organizacji', async () => {
    const { risk } = service({
      departments: [{ id: 'a', name: 'A' }],
      users: people('a', 3),
      assignments: [assignment('a', AssignmentStatus.COMPLETED), assignment('a', AssignmentStatus.NOT_STARTED)],
    });
    const result = await risk.overview(ADMIN, NOW);
    expect(result.departments).toEqual([]);
    expect(result.organization).toMatchObject({ people: 3, trainingScore: 50, phishingScore: null, score: 50, level: 'MEDIUM' });
  });

  it('historia (D-229): zapisane dni sprzed dziś rosnąco + dzisiejszy punkt z bieżącego wyniku', async () => {
    const { risk, tx } = service({
      departments: [],
      users: people(null, 2),
      assignments: [assignment(null, AssignmentStatus.COMPLETED), assignment(null, AssignmentStatus.NOT_STARTED)],
      snapshots: [{ day: new Date('2026-11-27T00:00:00Z'), score: 80, trainingScore: 80, phishingScore: null }],
    });
    const result = await risk.overview(ADMIN, NOW);

    expect(result.history).toEqual([
      { day: '2026-11-27', score: 80, trainingScore: 80, phishingScore: null },
      { day: '2026-11-29', score: 50, trainingScore: 50, phishingScore: null },
    ]);
    expect(tx.riskScoreSnapshot.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org-a', day: { gte: new Date('2025-11-29T00:00:00.000Z'), lt: new Date('2026-11-29T00:00:00.000Z') } } }),
    );
  });

  it('organizationScore: wynik organizacji bez użytkownika (job) - szkolenia z przypisań + KPI phishingu', async () => {
    const { risk, tx } = service({ departments: [], users: [], assignments: [assignment(null, AssignmentStatus.COMPLETED), assignment(null, AssignmentStatus.OVERDUE)] });
    const kpi = { clickRate: 20, submitRate: 0, reportRate: 40 };
    (risk as unknown as { phishingResults: { susceptibilityKpi: jest.Mock } }).phishingResults.susceptibilityKpi = jest.fn().mockResolvedValue(kpi);

    // szkolenia: 100 × (1 + 0,5) / 2 = 75; phishing: 1,5 × 20 − 0,5 × 40 = 10; 0,4 × 75 + 0,6 × 10 = 36
    expect(await risk.organizationScore('org-a', NOW)).toMatchObject({ score: 36, trainingScore: 75, phishingScore: 10, level: 'MEDIUM' });
    expect(tx.courseAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-a', mandatory: true, archivedAt: null }) }));
  });

  it('people (D-230): odczyt przez readPersonalAudited (zakres RISK_PEOPLE), osoby z wynikiem malejąco, bez danych pominięte, limit', async () => {
    const recent = new Date('2026-11-20T10:00:00Z');
    const personTx = {
      user: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'u1', email: 'a@x.test', firstName: 'Ala', lastName: 'Nowak', department: { name: 'Sprzedaż' } },
          { id: 'u2', email: 'b@x.test', firstName: null, lastName: null, department: null },
          { id: 'u3', email: 'c@x.test', firstName: 'Cezary', lastName: null, department: null },
        ]),
      },
      courseAssignment: {
        findMany: jest.fn().mockResolvedValue([
          { userId: 'u2', status: AssignmentStatus.COMPLETED, dueDate: null },
          { userId: 'u2', status: AssignmentStatus.NOT_STARTED, dueDate: null },
        ]),
      },
      phishingCampaignRecipient: {
        findMany: jest.fn().mockResolvedValue([
          { userId: 'u1', sentAt: recent, clickedAt: recent, submittedAt: null, reportedAt: null },
          { userId: 'u1', sentAt: recent, clickedAt: null, submittedAt: null, reportedAt: recent },
          { userId: 'u3', sentAt: null, clickedAt: null, submittedAt: null, reportedAt: null }, // niedostarczona - nie liczy się
        ]),
      },
    };
    const { risk, phishingResults } = service({ departments: [], users: [], assignments: [] });
    (phishingResults as unknown as { readPersonalAudited: jest.Mock }).readPersonalAudited = jest.fn((user, scope, read) => read(personTx));

    const result = await risk.people(ADMIN, NOW);

    expect((phishingResults as unknown as { readPersonalAudited: jest.Mock }).readPersonalAudited).toHaveBeenCalledWith(ADMIN, 'RISK_PEOPLE', expect.any(Function));
    // u1: 50% kliknęło, 50% zgłosiło => 1,5 × 50 − 0,5 × 50 = 50; u2: szkolenia 50; u3: brak danych => pominięty.
    expect(result.people.map((person) => [person.userId, person.name, person.score])).toEqual([
      ['u1', 'Ala Nowak', 50],
      ['u2', null, 50],
    ]);
    expect(result.people[0]).toMatchObject({ departmentName: 'Sprzedaż', email: null, simulations: { delivered: 2, clicked: 1, submitted: 0, reported: 1 } });
    expect(result.people[1].email).toBe('b@x.test'); // bez imienia i nazwiska e-mail jest jedynym wskazaniem osoby
    expect(personTx.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-a', status: 'ACTIVE' } }));
    expect(result).toMatchObject({ totalScored: 2, limit: 50, phishingWindowDays: 90 });
    for (const model of [personTx.user, personTx.courseAssignment, personTx.phishingCampaignRecipient]) {
      expect(model.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-a' }) }));
    }
  });

  it('phishing działu poniżej progu wyników symulacji => tylko składowa szkoleń', async () => {
    const { risk } = service({
      departments: [{ id: 'a', name: 'A' }],
      users: people('a', 6),
      assignments: [assignment('a', AssignmentStatus.COMPLETED)],
      groups: [{ key: 'a', departmentId: 'a', name: 'A', stats: stats(2, 2, 2, 0) }],
    });
    const result = await risk.overview(ADMIN, NOW);
    expect(result.departments[0]).toMatchObject({ phishingScore: null, trainingScore: 0, score: 0, clickRate: null, reportRate: null });
    expect(result.organization.phishingScore).toBeNull();
    expect(result.organization).toMatchObject({ completionRate: 100, clickRate: null, reportRate: null });
  });
});
