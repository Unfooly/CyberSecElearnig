import { NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UsersService } from './users.service';
import { MAX_DIFFICULTY_ITEMS, SetDepartmentDifficultyDto } from './dto/department-difficulty.dto';

// Trudność symulacji działów (D-242): zapis w jednej transakcji pod RLS organizacji z JWT, każdy update z organizationId, 404 bez
// rozróżniania działu cudzego i nieistniejącego.
const ADMIN = { organizationId: 'org-a', userId: 'admin-1', email: 'admin@test.pl' };

function service(updatedCounts: Record<string, number>, lockedRows?: { id: string; name: string; simulationDifficulty: string }[]) {
  const departments = [{ id: 'd1', name: 'Finanse', simulationDifficulty: 'HARD', people: 5 }];
  const tx = {
    // Stan „przed” pod blokadą wierszy (domyślnie: wszystkie działy z żądania istnieją i mają poziom MEDIUM).
    $queryRaw: jest.fn(async () => lockedRows ?? ['d1', 'd2', 'd3'].map((id) => ({ id, name: `Dział ${id}`, simulationDifficulty: 'MEDIUM' }))),
    organizationSettingsAudit: { create: jest.fn().mockResolvedValue({}) },
    department: {
      updateMany: jest.fn(({ data }: { data: { simulationDifficulty: string } }) => Promise.resolve({ count: updatedCounts[data.simulationDifficulty] ?? 0 })),
      findMany: jest.fn().mockResolvedValue(departments.map(({ people, ...department }) => ({ ...department, _count: { users: people } }))),
    },
  };
  const tenantPrisma = { runInOrgContext: jest.fn((_organizationId: string, fn: (t: typeof tx) => unknown) => fn(tx)) };
  const users = new UsersService(tenantPrisma as never, {} as never, {} as never, {} as never, {} as never);
  return { users, tx, tenantPrisma, departments };
}

const dto = (items: unknown) => plainToInstance(SetDepartmentDifficultyDto, { items });

describe('UsersService.setDepartmentDifficulty (D-242)', () => {
  it('zapisuje w kontekście organizacji z JWT, grupuje po poziomie, filtruje po organizationId i zwraca listę działów', async () => {
    const { users, tx, tenantPrisma, departments } = service({ HARD: 2, EASY: 1 });
    const result = await users.setDepartmentDifficulty(
      ADMIN,
      dto([
        { departmentId: 'd3', difficulty: 'HARD' },
        { departmentId: 'd2', difficulty: 'EASY' },
        { departmentId: 'd1', difficulty: 'HARD' },
      ]),
    );
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledWith('org-a', expect.any(Function));
    expect(tx.department.updateMany).toHaveBeenCalledTimes(2);
    expect(tx.department.updateMany).toHaveBeenCalledWith({ where: { organizationId: 'org-a', id: { in: ['d1', 'd3'] } }, data: { simulationDifficulty: 'HARD' } });
    expect(tx.department.updateMany).toHaveBeenCalledWith({ where: { organizationId: 'org-a', id: { in: ['d2'] } }, data: { simulationDifficulty: 'EASY' } });
    // Stała kolejność poziomów (EASY przed HARD), niezależnie od kolejności w żądaniu - bez zakleszczeń przy równoległych zapisach.
    expect(tx.department.updateMany.mock.calls.map(([args]) => args.data.simulationDifficulty)).toEqual(['EASY', 'HARD']);
    expect(tx.department.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-a' } }));
    expect(result).toEqual(departments);
    // Dziennik ustawień (B-199, D-246): wpis na każdy zmieniony dział, z nazwą działu, aktor z JWT.
    expect(tx.organizationSettingsAudit.create).toHaveBeenCalledTimes(3);
    expect(tx.organizationSettingsAudit.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org-a',
        actorUserId: 'admin-1',
        actorEmail: 'admin@test.pl',
        kind: 'DEPARTMENT_DIFFICULTY',
        objectId: 'd2',
        oldValue: { difficulty: 'MEDIUM', name: 'Dział d2' },
        newValue: { difficulty: 'EASY', name: 'Dział d2' },
      },
    });
  });

  it('poziom bez zmiany => bez wpisu w dzienniku', async () => {
    const { users, tx } = service({ HARD: 1 }, [{ id: 'd1', name: 'Finanse', simulationDifficulty: 'HARD' }]);
    await users.setDepartmentDifficulty(ADMIN, dto([{ departmentId: 'd1', difficulty: 'HARD' }]));
    expect(tx.organizationSettingsAudit.create).not.toHaveBeenCalled();
  });

  it('dział spoza organizacji (albo nieistniejący) => 404 przed jakimkolwiek zapisem (brak wiersza pod blokadą)', async () => {
    const { users, tx } = service({ HARD: 1, EASY: 0 }, [{ id: 'd1', name: 'Finanse', simulationDifficulty: 'MEDIUM' }]);
    await expect(
      users.setDepartmentDifficulty(
        ADMIN,
        dto([
          { departmentId: 'd1', difficulty: 'HARD' },
          { departmentId: 'cudzy', difficulty: 'EASY' },
        ]),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.department.updateMany).not.toHaveBeenCalled();
    expect(tx.organizationSettingsAudit.create).not.toHaveBeenCalled();
  });

  it('dział usunięty między blokadą a zapisem (update dotknął mniej wierszy) => 404 i wycofanie transakcji', async () => {
    const { users, tx } = service({ HARD: 1, EASY: 0 }, [
      { id: 'd1', name: 'Finanse', simulationDifficulty: 'MEDIUM' },
      { id: 'd2', name: 'Kadry', simulationDifficulty: 'MEDIUM' },
    ]);
    await expect(
      users.setDepartmentDifficulty(
        ADMIN,
        dto([
          { departmentId: 'd1', difficulty: 'HARD' },
          { departmentId: 'd2', difficulty: 'EASY' },
        ]),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.department.findMany).not.toHaveBeenCalled();
  });
});

describe('SetDepartmentDifficultyDto', () => {
  const errors = async (items: unknown) => validate(dto(items), { whitelist: true, forbidNonWhitelisted: true });

  it('przyjmuje cztery poziomy', async () => {
    expect(await errors(['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'].map((difficulty, i) => ({ departmentId: `d${i}`, difficulty })))).toHaveLength(0);
  });

  it.each([
    ['nieznany poziom', [{ departmentId: 'd1', difficulty: 'EXTREME' }]],
    ['pusta lista', []],
    ['zły identyfikator', [{ departmentId: '../x', difficulty: 'EASY' }]],
    ['powtórzony dział', [{ departmentId: 'd1', difficulty: 'EASY' }, { departmentId: 'd1', difficulty: 'HARD' }]],
    ['obce pole', [{ departmentId: 'd1', difficulty: 'EASY', organizationId: 'org-b' }]],
    ['za dużo działów', Array.from({ length: MAX_DIFFICULTY_ITEMS + 1 }, (_, i) => ({ departmentId: `d${i}`, difficulty: 'EASY' }))],
  ])('odrzuca: %s', async (_label, items) => {
    expect((await errors(items)).length).toBeGreaterThan(0);
  });
});
