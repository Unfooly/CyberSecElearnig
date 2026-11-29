import { AssignmentStatus } from '@prisma/client';
import { departmentRowsFromGroups, Group, summaryRowFromStats, totalStats } from '../phishing/results/results-aggregation';
import { MIN_RISK_DEPARTMENT_SIZE, RiskService } from './risk.service';

const NOW = new Date('2026-11-29T12:00:00Z');
const PAST = new Date('2026-11-01T00:00:00Z');

interface Fixture {
  departments: { id: string; name: string }[];
  users: { departmentId: string | null }[];
  assignments: { status: AssignmentStatus; dueDate: Date | null; user: { departmentId: string | null } }[];
  groups?: Group[];
}

function service(fixture: Fixture) {
  const tx = {
    department: { findMany: jest.fn().mockResolvedValue(fixture.departments) },
    user: { findMany: jest.fn().mockResolvedValue(fixture.users) },
    courseAssignment: { findMany: jest.fn().mockResolvedValue(fixture.assignments) },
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
const stats = (delivered: number, clicked: number, submitted: number, reported: number) => ({ delivered, clicked, submitted, reported, reportedAfterClick: 0 });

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

  it('phishing działu poniżej progu wyników symulacji => tylko składowa szkoleń', async () => {
    const { risk } = service({
      departments: [{ id: 'a', name: 'A' }],
      users: people('a', 6),
      assignments: [assignment('a', AssignmentStatus.COMPLETED)],
      groups: [{ key: 'a', departmentId: 'a', name: 'A', stats: stats(2, 2, 2, 0) }],
    });
    const result = await risk.overview(ADMIN, NOW);
    expect(result.departments[0]).toMatchObject({ phishingScore: null, trainingScore: 0, score: 0 });
    expect(result.organization.phishingScore).toBeNull();
  });
});
