import { NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UsersService } from './users.service';
import { MAX_DIFFICULTY_ITEMS, SetDepartmentDifficultyDto } from './dto/department-difficulty.dto';

// Trudność symulacji działów (D-242): zapis w jednej transakcji pod RLS organizacji z JWT, każdy update z organizationId, 404 bez
// rozróżniania działu cudzego i nieistniejącego.
function service(updatedCounts: Record<string, number>) {
  const departments = [{ id: 'd1', name: 'Finanse', simulationDifficulty: 'HARD' }];
  const tx = {
    department: {
      updateMany: jest.fn(({ data }: { data: { simulationDifficulty: string } }) => Promise.resolve({ count: updatedCounts[data.simulationDifficulty] ?? 0 })),
      findMany: jest.fn().mockResolvedValue(departments),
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
      'org-a',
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
    expect(result).toBe(departments);
  });

  it('dział spoza organizacji (albo nieistniejący) => 404 i wycofanie transakcji (rzut wewnątrz runInOrgContext)', async () => {
    const { users, tx } = service({ HARD: 1, EASY: 0 });
    await expect(
      users.setDepartmentDifficulty(
        'org-a',
        dto([
          { departmentId: 'd1', difficulty: 'HARD' },
          { departmentId: 'cudzy', difficulty: 'EASY' },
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
