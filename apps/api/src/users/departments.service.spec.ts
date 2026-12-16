import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DepartmentsService } from './departments.service';
import { BulkDepartmentDto, DepartmentNameDto, MAX_BULK_USERS } from './dto/department.dto';

// Zarządzanie działami (D-351): wszystko pod RLS organizacji z JWT i z jawnym organizationId w każdym zapytaniu.
function setup({ people = 0, locked = true, updated = 1 }: { people?: number; locked?: boolean; updated?: number } = {}) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue(locked ? [{ id: 'd1' }] : []),
    department: {
      findMany: jest.fn().mockResolvedValue([{ id: 'd1', name: 'IT', simulationDifficulty: 'MEDIUM', _count: { users: 4 } }]),
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: updated }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    user: { count: jest.fn().mockResolvedValue(people), updateMany: jest.fn().mockResolvedValue({ count: updated }) },
  };
  const tenantPrisma = { runInOrgContext: jest.fn((_organizationId: string, fn: (t: typeof tx) => unknown) => fn(tx)) };
  return { service: new DepartmentsService(tenantPrisma as never), tx, tenantPrisma };
}

describe('DepartmentsService (D-351)', () => {
  it('create: zapis w organizacji z JWT, odpowiedź = lista z liczbą osób', async () => {
    const { service, tx, tenantPrisma } = setup();
    await expect(service.create('org-a', 'HR')).resolves.toEqual([{ id: 'd1', name: 'IT', simulationDifficulty: 'MEDIUM', people: 4 }]);
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledWith('org-a', expect.any(Function));
    expect(tx.department.create).toHaveBeenCalledWith({ data: { organizationId: 'org-a', name: 'HR' } });
  });

  it('nazwa zajęta (bez względu na wielkość liter) => 409; zmiana samej wielkości liter własnej nazwy przechodzi', async () => {
    const { service, tx } = setup();
    await expect(service.create('org-a', 'it')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.department.create).not.toHaveBeenCalled();
    await service.rename('org-a', 'd1', 'it');
    expect(tx.department.updateMany).toHaveBeenCalledWith({ where: { id: 'd1', organizationId: 'org-a' }, data: { name: 'it' } });
    await expect(service.rename('org-a', 'd2', 'IT')).rejects.toBeInstanceOf(ConflictException);
  });

  it('równoległe dodanie tej samej nazwy (unikalny indeks) => 409, inny błąd bazy bez zmian', async () => {
    const { service, tx } = setup();
    tx.department.create.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('x', { code: 'P2002', clientVersion: 'x' }));
    await expect(service.create('org-a', 'HR')).rejects.toBeInstanceOf(ConflictException);
    tx.department.create.mockRejectedValueOnce(new Error('baza'));
    await expect(service.create('org-a', 'HR')).rejects.toThrow('baza');
  });

  it('rename i remove: dział spoza organizacji => 404', async () => {
    await expect(setup({ updated: 0 }).service.rename('org-a', 'cudzy', 'Nowa')).rejects.toBeInstanceOf(NotFoundException);
    const { service, tx } = setup({ locked: false });
    await expect(service.remove('org-a', 'cudzy')).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.department.deleteMany).not.toHaveBeenCalled();
  });

  it('remove: dział z osobami => 409 bez usunięcia; pusty - usunięty z organizationId', async () => {
    const busy = setup({ people: 2 });
    await expect(busy.service.remove('org-a', 'd1')).rejects.toBeInstanceOf(ConflictException);
    expect(busy.tx.department.deleteMany).not.toHaveBeenCalled();
    const empty = setup();
    await empty.service.remove('org-a', 'd1');
    expect(empty.tx.user.count).toHaveBeenCalledWith({ where: { organizationId: 'org-a', departmentId: 'd1' } });
    expect(empty.tx.department.deleteMany).toHaveBeenCalledWith({ where: { id: 'd1', organizationId: 'org-a' } });
  });

  it('assignPeople: dział dla wielu osób, null = bez działu; cudzy dział albo brakująca osoba => 404', async () => {
    const { service, tx } = setup({ updated: 2 });
    await expect(service.assignPeople('org-a', { userIds: ['u1', 'u2'], departmentId: 'd1' })).resolves.toEqual({ updated: 2 });
    expect(tx.$queryRaw).toHaveBeenCalledWith(expect.anything(), 'd1', 'org-a');
    expect(tx.user.updateMany).toHaveBeenCalledWith({ where: { organizationId: 'org-a', id: { in: ['u1', 'u2'] } }, data: { departmentId: 'd1' } });

    tx.$queryRaw.mockClear();
    await service.assignPeople('org-a', { userIds: ['u1', 'u2'], departmentId: null });
    expect(tx.$queryRaw).not.toHaveBeenCalled();

    await expect(service.assignPeople('org-a', { userIds: ['u1', 'u2', 'cudza'], departmentId: null })).rejects.toBeInstanceOf(NotFoundException);
    const foreign = setup({ locked: false });
    await expect(foreign.service.assignPeople('org-a', { userIds: ['u1'], departmentId: 'cudzy' })).rejects.toBeInstanceOf(NotFoundException);
    expect(foreign.tx.user.updateMany).not.toHaveBeenCalled();
  });
});

describe('walidacja DTO działów', () => {
  const nameErrors = async (name: unknown) => (await validate(plainToInstance(DepartmentNameDto, { name }))).length;
  const bulkErrors = async (body: object) => (await validate(plainToInstance(BulkDepartmentDto, body))).length;

  it('nazwa: odstępy przycięte; pusta, za długa, formuła i znaki sterujące odrzucone', async () => {
    expect(plainToInstance(DepartmentNameDto, { name: '  Obsługa   klienta ' }).name).toBe('Obsługa klienta');
    for (const name of ['HR', 'Obsługa klienta (PL)', 'B+R', 'a'.repeat(100)]) expect(await nameErrors(name)).toBe(0);
    for (const name of ['', '   ', 'a'.repeat(101), '=SUMA(A1)', '+IT', '-IT', '@IT', '|IT', 'I​T', 'I\u0000T', 5, null, undefined]) {
      expect(await nameErrors(name)).toBeGreaterThan(0);
    }
  });

  it('zbiorcza zmiana: null = bez działu, ale brak pola to błąd; lista 1-100 różnych identyfikatorów', async () => {
    expect(await bulkErrors({ userIds: ['u1'], departmentId: null })).toBe(0);
    expect(await bulkErrors({ userIds: ['u1'], departmentId: 'd1' })).toBe(0);
    const tooMany = Array.from({ length: MAX_BULK_USERS + 1 }, (_, i) => `u${i}`);
    for (const body of [
      { userIds: ['u1'] },
      { userIds: ['u1'], departmentId: '' },
      { userIds: ['u1'], departmentId: '../x' },
      { userIds: [], departmentId: null },
      { userIds: ['u1', 'u1'], departmentId: null },
      { userIds: ['../x'], departmentId: null },
      { userIds: 'u1', departmentId: null },
      { userIds: tooMany, departmentId: null },
    ]) {
      expect(await bulkErrors(body)).toBeGreaterThan(0);
    }
  });
});
