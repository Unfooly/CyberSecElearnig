import { Prisma } from '@prisma/client';
import { LearningPathsService, pathDueDate } from './learning-paths.service';

// Ścieżka NIS2 dla zarządu (D-241): oznaczenie przenoszone w jednej transakcji, pod blokadą organizacji, wszystko z organizationId.
describe('LearningPathsService - ścieżka zarządu (D-241)', () => {
  function service(
    lockedRows: { id: string; name: string; isBoardPath: boolean }[] = [{ id: 'p1', name: 'Stara nazwa', isBoardPath: false }],
    flagged: { id: string; name: string }[] = [{ id: 'p-old', name: 'Poprzednia ścieżka zarządu' }],
  ) {
    const calls: string[] = [];
    const clearSql: { sql: string; values: unknown[] }[] = [];
    const tx = {
      organizationSettingsAudit: {
        create: jest.fn(async () => {
          calls.push('audit');
          return {};
        }),
      },
      $executeRaw: jest.fn(async () => {
        calls.push('lock');
        return 1;
      }),
      // Zdjęcie oznaczenia z innych ścieżek to UPDATE ... RETURNING (zwraca odznaczone), pozostałe surowe zapytania - blokada/usunięcie wiersza.
      $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
        if (strings.join('?').includes('SET "isBoardPath" = false')) {
          calls.push('clear');
          clearSql.push({ sql: strings.join('?'), values });
          return flagged;
        }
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
    return { paths: new LearningPathsService(tenantPrisma as never, {} as never), tx, calls, tenantPrisma, clearSql };
  }
  const ADMIN = { organizationId: 'org-a', userId: 'admin-1', email: 'admin@test.pl' };
  const auditOf = (objectId: string, oldValue: unknown, newValue: unknown) => ({
    data: { organizationId: 'org-a', actorUserId: 'admin-1', actorEmail: 'admin@test.pl', kind: 'BOARD_PATH', objectId, oldValue, newValue },
  });
  const dto = (isBoardPath?: boolean) => ({ name: 'NIS2 dla zarządu', courses: [{ courseId: 'c1', dueInDays: 7 }], ...(isBoardPath === undefined ? {} : { isBoardPath }) });

  it('nowa ścieżka zarządu: blokada organizacji, zdjęcie oznaczenia z poprzedniej (tylko ta organizacja), utworzenie z oznaczeniem', async () => {
    const { paths, tx, calls, tenantPrisma, clearSql } = service();
    await paths.create(ADMIN, dto(true));
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledWith('org-a', expect.any(Function));
    expect(calls).toEqual(['lock', 'clear', 'audit', 'create', 'audit']);
    // Zdjęcie tylko w organizacji wywołującego; przy tworzeniu bez wyjątku (pusty id nie pasuje do żadnej ścieżki).
    expect(clearSql).toEqual([{ sql: expect.stringMatching(/"organizationId" = \?.*"isBoardPath" = true.*"id" <> \?.*RETURNING/s), values: ['org-a', ''] }]);
    expect(tx.learningPath.updateMany).not.toHaveBeenCalled();
    expect(tx.learningPath.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ organizationId: 'org-a', isBoardPath: true }) }));
    // Dziennik (B-199, D-246): zdjęcie z poprzedniej i ustawienie na nowej.
    expect(tx.organizationSettingsAudit.create).toHaveBeenCalledWith(
      auditOf('p-old', { isBoardPath: true, name: 'Poprzednia ścieżka zarządu' }, { isBoardPath: false, name: 'Poprzednia ścieżka zarządu' }),
    );
    expect(tx.organizationSettingsAudit.create).toHaveBeenCalledWith(auditOf('new', Prisma.DbNull, { isBoardPath: true, name: 'NIS2 dla zarządu' }));
  });

  it('pierwsza ścieżka zarządu (żadna nie była oznaczona): bez zdejmowania, jeden wpis', async () => {
    const { paths, tx, calls } = service(undefined, []);
    await paths.create(ADMIN, dto(true));
    expect(calls).toEqual(['lock', 'clear', 'create', 'audit']);
    expect(tx.organizationSettingsAudit.create).toHaveBeenCalledTimes(1);
  });

  it('zwykła ścieżka: bez blokady i bez zdejmowania oznaczenia; isBoardPath false', async () => {
    const { paths, tx, calls } = service();
    await paths.create(ADMIN, dto());
    expect(calls).toEqual(['create']);
    expect(tx.learningPath.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ isBoardPath: false }) }));
  });

  it('edycja na ścieżkę zarządu: blokada organizacji PRZED blokadą wiersza (bez zakleszczeń), zdjęcie z innych ścieżek, ustawienie tej', async () => {
    const { paths, tx, calls, clearSql } = service();
    await paths.update(ADMIN, 'p1', dto(true));
    // Druga blokada doradcza w clearBoardPath to ta sama blokada tej samej transakcji (wielokrotne wejście, bez czekania).
    expect(calls.slice(0, 4)).toEqual(['lock', 'row-lock', 'lock', 'clear']);
    expect(clearSql[0].values).toEqual(['org-a', 'p1']);
    expect(tx.learningPath.updateMany).toHaveBeenLastCalledWith({
      where: { organizationId: 'org-a', id: 'p1' },
      data: { name: 'NIS2 dla zarządu', description: null, isBoardPath: true },
    });
    expect(tx.organizationSettingsAudit.create).toHaveBeenCalledWith(
      auditOf('p1', { isBoardPath: false, name: 'Stara nazwa' }, { isBoardPath: true, name: 'NIS2 dla zarządu' }),
    );
  });

  it('edycja bez pola isBoardPath nie zmienia oznaczenia; false zdejmuje je tylko z tej ścieżki', async () => {
    const keep = service();
    await keep.paths.update(ADMIN, 'p1', dto());
    expect(keep.calls).toEqual(['row-lock', 'update']);
    expect(keep.tx.learningPath.updateMany).toHaveBeenCalledWith({ where: { organizationId: 'org-a', id: 'p1' }, data: { name: 'NIS2 dla zarządu', description: null } });
    const off = service([{ id: 'p1', name: 'NIS2 dla zarządu', isBoardPath: true }]);
    await off.paths.update(ADMIN, 'p1', dto(false));
    expect(off.tx.$executeRaw).not.toHaveBeenCalled();
    expect(off.tx.learningPath.updateMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-a', id: 'p1' },
      data: { name: 'NIS2 dla zarządu', description: null, isBoardPath: false },
    });
    expect(off.tx.organizationSettingsAudit.create).toHaveBeenCalledWith(
      auditOf('p1', { isBoardPath: true, name: 'NIS2 dla zarządu' }, { isBoardPath: false, name: 'NIS2 dla zarządu' }),
    );
  });

  it('isBoardPath bez zmiany (sama zmiana nazwy) => bez wpisu w dzienniku', async () => {
    const same = service([{ id: 'p1', name: 'Stara nazwa', isBoardPath: false }]);
    await same.paths.update(ADMIN, 'p1', dto(false));
    expect(same.tx.organizationSettingsAudit.create).not.toHaveBeenCalled();
  });

  it('ścieżka z innej organizacji (brak wiersza pod blokadą) => 404 bez zdejmowania oznaczenia', async () => {
    const { paths, tx } = service([]);
    await expect(paths.update(ADMIN, 'p-b', dto(true))).rejects.toThrow('Ścieżka nie istnieje.');
    expect(tx.learningPath.updateMany).not.toHaveBeenCalled();
    expect(tx.organizationSettingsAudit.create).not.toHaveBeenCalled();
  });

  it('usunięcie ścieżki zarządu => wpis (nowa wartość pusta); zwykłej => bez wpisu; cudzej => 404', async () => {
    const board = service([{ id: 'p1', name: 'NIS2 dla zarządu', isBoardPath: true }]);
    await board.paths.remove(ADMIN, 'p1');
    expect(board.tx.organizationSettingsAudit.create).toHaveBeenCalledWith(auditOf('p1', { isBoardPath: true, name: 'NIS2 dla zarządu' }, Prisma.DbNull));
    const plain = service([{ id: 'p2', name: 'Start', isBoardPath: false }]);
    await plain.paths.remove(ADMIN, 'p2');
    expect(plain.tx.organizationSettingsAudit.create).not.toHaveBeenCalled();
    const foreign = service([]);
    await expect(foreign.paths.remove(ADMIN, 'p-b')).rejects.toThrow('Ścieżka nie istnieje.');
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
