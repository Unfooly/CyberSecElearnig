import { LearningPathsService, pathDueDate } from './learning-paths.service';

// Ścieżka NIS2 dla zarządu (D-241): oznaczenie przenoszone w jednej transakcji, pod blokadą organizacji, wszystko z organizationId.
describe('LearningPathsService - ścieżka zarządu (D-241)', () => {
  function service(lockedRows: { id: string }[] = [{ id: 'p1' }]) {
    const calls: string[] = [];
    const tx = {
      $executeRaw: jest.fn(async () => {
        calls.push('lock');
        return 1;
      }),
      $queryRaw: jest.fn(async () => {
        calls.push('row-lock');
        return lockedRows;
      }),
      course: { count: jest.fn().mockResolvedValue(1) },
      learningPath: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(async () => {
          calls.push('create');
          return { id: 'new' };
        }),
        updateMany: jest.fn(async (args: { data: Record<string, unknown> }) => {
          calls.push(args.data.isBoardPath === false && !('name' in args.data) ? 'clear' : 'update');
          return { count: 1 };
        }),
      },
      learningPathCourse: { createMany: jest.fn(), deleteMany: jest.fn() },
    };
    const tenantPrisma = { runInOrgContext: jest.fn((organizationId: string, fn: (t: typeof tx) => unknown) => fn(tx)) };
    return { paths: new LearningPathsService(tenantPrisma as never, {} as never), tx, calls, tenantPrisma };
  }
  const dto = (isBoardPath?: boolean) => ({ name: 'NIS2 dla zarządu', courses: [{ courseId: 'c1', dueInDays: 7 }], ...(isBoardPath === undefined ? {} : { isBoardPath }) });

  it('nowa ścieżka zarządu: blokada organizacji, zdjęcie oznaczenia z poprzedniej (tylko ta organizacja), utworzenie z oznaczeniem', async () => {
    const { paths, tx, calls, tenantPrisma } = service();
    await paths.create('org-a', dto(true));
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledWith('org-a', expect.any(Function));
    expect(calls).toEqual(['lock', 'clear', 'create']);
    expect(tx.learningPath.updateMany).toHaveBeenCalledWith({ where: { organizationId: 'org-a', isBoardPath: true }, data: { isBoardPath: false } });
    expect(tx.learningPath.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ organizationId: 'org-a', isBoardPath: true }) }));
  });

  it('zwykła ścieżka: bez blokady i bez zdejmowania oznaczenia; isBoardPath false', async () => {
    const { paths, tx, calls } = service();
    await paths.create('org-a', dto());
    expect(calls).toEqual(['create']);
    expect(tx.learningPath.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ isBoardPath: false }) }));
  });

  it('edycja na ścieżkę zarządu: blokada organizacji PRZED blokadą wiersza (bez zakleszczeń), zdjęcie z innych ścieżek, ustawienie tej', async () => {
    const { paths, tx, calls } = service();
    await paths.update('org-a', 'p1', dto(true));
    expect(calls.slice(0, 2)).toEqual(['lock', 'row-lock']);
    expect(tx.learningPath.updateMany).toHaveBeenCalledWith({ where: { organizationId: 'org-a', isBoardPath: true, id: { not: 'p1' } }, data: { isBoardPath: false } });
    expect(tx.learningPath.updateMany).toHaveBeenLastCalledWith({
      where: { organizationId: 'org-a', id: 'p1' },
      data: { name: 'NIS2 dla zarządu', description: null, isBoardPath: true },
    });
  });

  it('edycja bez pola isBoardPath nie zmienia oznaczenia; false zdejmuje je tylko z tej ścieżki', async () => {
    const keep = service();
    await keep.paths.update('org-a', 'p1', dto());
    expect(keep.calls).toEqual(['row-lock', 'update']);
    expect(keep.tx.learningPath.updateMany).toHaveBeenCalledWith({ where: { organizationId: 'org-a', id: 'p1' }, data: { name: 'NIS2 dla zarządu', description: null } });
    const off = service();
    await off.paths.update('org-a', 'p1', dto(false));
    expect(off.tx.$executeRaw).not.toHaveBeenCalled();
    expect(off.tx.learningPath.updateMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-a', id: 'p1' },
      data: { name: 'NIS2 dla zarządu', description: null, isBoardPath: false },
    });
  });

  it('ścieżka z innej organizacji (brak wiersza pod blokadą) => 404 bez zdejmowania oznaczenia', async () => {
    const { paths, tx } = service([]);
    await expect(paths.update('org-a', 'p-b', dto(true))).rejects.toThrow('Ścieżka nie istnieje.');
    expect(tx.learningPath.updateMany).not.toHaveBeenCalled();
  });
});

// Termin kursu ze ścieżki (D-235): koniec dnia N dni po dniu przypisania w strefie organizacji.
describe('pathDueDate', () => {
  it('lato w Warszawie: +7 dni od 1.06 12:00 => 8.06 23:59:59.999 (UTC+2)', () => {
    expect(pathDueDate(new Date('2030-06-01T10:00:00Z'), 'Europe/Warsaw', 7).toISOString()).toBe('2030-06-08T21:59:59.999Z');
  });

  it('dzień liczony w strefie, nie w UTC: 00:30 2.06 w Warszawie to jeszcze 1.06 w UTC', () => {
    expect(pathDueDate(new Date('2030-06-01T22:30:00Z'), 'Europe/Warsaw', 7).toISOString()).toBe('2030-06-09T21:59:59.999Z');
  });

  it('przez zmianę czasu (koniec października => CET) i (koniec marca => CEST)', () => {
    expect(pathDueDate(new Date('2030-10-20T10:00:00Z'), 'Europe/Warsaw', 7).toISOString()).toBe('2030-10-27T22:59:59.999Z');
    expect(pathDueDate(new Date('2030-03-30T10:00:00Z'), 'Europe/Warsaw', 1).toISOString()).toBe('2030-03-31T21:59:59.999Z');
  });

  it('inna strefa organizacji (Londyn, UTC+1 latem)', () => {
    expect(pathDueDate(new Date('2030-06-01T10:00:00Z'), 'Europe/London', 7).toISOString()).toBe('2030-06-08T22:59:59.999Z');
  });
});
