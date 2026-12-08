import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { Prisma } from '@prisma/client';
import { recordSettingChange, sameAuditValue, SETTINGS_AUDIT_KINDS } from './settings-audit';
import { SettingsHistoryService, SETTINGS_HISTORY_PAGE_SIZE } from './settings-history.service';

// Wspólny dziennik zmian ustawień organizacji (B-199, D-246).
describe('settings-audit', () => {
  const actor = { userId: 'admin-1', email: 'admin@test.pl' };

  it('sameAuditValue: kolejność kluczy bez znaczenia, brak klucza = null, null tylko z null', () => {
    expect(sameAuditValue({ a: true, b: 'x' }, { b: 'x', a: true })).toBe(true);
    expect(sameAuditValue({ a: null }, {})).toBe(true);
    expect(sameAuditValue({ a: true }, { a: false })).toBe(false);
    expect(sameAuditValue(null, { a: true })).toBe(false);
    expect(sameAuditValue(null, null)).toBe(true);
  });

  it('recordSettingChange: zapis z aktorem i organizacją wołającego; brak zmiany = brak wpisu; null jako DbNull', async () => {
    const create = jest.fn().mockResolvedValue({});
    const tx = { organizationSettingsAudit: { create } } as never;
    expect(await recordSettingChange(tx, 'org-a', actor, { kind: 'LEADERBOARD', oldValue: { enabled: true }, newValue: { enabled: true } })).toBe(false);
    expect(create).not.toHaveBeenCalled();
    expect(await recordSettingChange(tx, 'org-a', actor, { kind: 'BOARD_PATH', objectId: 'p1', oldValue: { isBoardPath: true, name: 'X' }, newValue: null })).toBe(true);
    expect(create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org-a',
        actorUserId: 'admin-1',
        actorEmail: 'admin@test.pl',
        kind: 'BOARD_PATH',
        objectId: 'p1',
        oldValue: { isBoardPath: true, name: 'X' },
        newValue: Prisma.DbNull,
      },
    });
  });

  it('lista rodzajów zgadza się z CHECK w NAJNOWSZEJ migracji, która go ustawia (inaczej zapis nowego rodzaju wywali się dopiero w bazie)', () => {
    const migrations = join(__dirname, '../../../prisma/migrations');
    const marker = 'ADD CONSTRAINT "organization_settings_audit_kind_check"';
    const latest = readdirSync(migrations)
      .filter((name) => /^\d{14}_/.test(name))
      .sort()
      .map((name) => readFileSync(join(migrations, name, 'migration.sql'), 'utf8'))
      .filter((sql) => sql.includes(marker))
      .pop()!;
    const check = latest.slice(latest.indexOf(marker));
    const kinds = [...check.matchAll(/'([A-Z_]+)'/g)].map((match) => match[1]);
    expect(kinds).toEqual([...SETTINGS_AUDIT_KINDS]);
  });
});

describe('SettingsHistoryService', () => {
  const row = (id: string, kind: string, extra: Record<string, unknown> = {}) => ({
    id,
    createdAt: new Date('2026-12-02T10:00:00Z'),
    actorEmail: 'admin@test.pl',
    kind,
    objectId: null,
    oldValue: null,
    newValue: null,
    ...extra,
  });

  function service(rows: ReturnType<typeof row>[], anchor: { id: string; createdAt: Date } | null = null) {
    const tx = {
      organizationSettingsAudit: { findMany: jest.fn().mockResolvedValue(rows), findFirst: jest.fn().mockResolvedValue(anchor) },
      user: { findMany: jest.fn().mockResolvedValue([{ id: 'u1', firstName: 'Ala', lastName: 'Kot', email: 'ala@test.pl' }]) },
    };
    const tenantPrisma = { runInOrgContext: jest.fn((_org: string, fn: (t: typeof tx) => unknown) => fn(tx)) };
    return { history: new SettingsHistoryService(tenantPrisma as never), tx, tenantPrisma };
  }

  it('strona: organizacja z JWT, najnowsze pierwsze, etykiety (osoba z bieżących danych, usunięta = null; ścieżka z wpisu)', async () => {
    const { history, tx, tenantPrisma } = service([
      row('a3', 'MANAGEMENT_FLAG', { objectId: 'u1', oldValue: { isManagement: false }, newValue: { isManagement: true } }),
      row('a2', 'MANAGEMENT_FLAG', { objectId: 'u-deleted' }),
      row('a1', 'BOARD_PATH', { objectId: 'p1', oldValue: { isBoardPath: true, name: 'NIS2' }, newValue: null }),
    ]);
    const page = await history.page('org-a');
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledWith('org-a', expect.any(Function));
    expect(tx.organizationSettingsAudit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org-a' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: SETTINGS_HISTORY_PAGE_SIZE + 1 }),
    );
    expect(tx.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-a', id: { in: ['u1', 'u-deleted'] } } }));
    expect(page.items.map((item) => item.objectLabel)).toEqual(['Ala Kot', null, 'NIS2']);
    expect(page.nextCursor).toBeNull();
  });

  it('więcej niż strona => nextCursor = id ostatniego wpisu strony', async () => {
    const rows = Array.from({ length: SETTINGS_HISTORY_PAGE_SIZE + 1 }, (_, i) => row(`r${String(100 - i).padStart(3, '0')}`, 'LEADERBOARD'));
    const { history, tx } = service(rows);
    const page = await history.page('org-a');
    expect(page.items).toHaveLength(SETTINGS_HISTORY_PAGE_SIZE);
    expect(page.nextCursor).toBe(rows[SETTINGS_HISTORY_PAGE_SIZE - 1].id);
    expect(tx.user.findMany).not.toHaveBeenCalled();
  });

  it('kursor: szukany tylko w organizacji z JWT; nieznany albo cudzy => 400; znany => wpisy starsze', async () => {
    const missing = service([]);
    await expect(missing.history.page('org-a', 'cudzy')).rejects.toThrow('Nieprawidłowy kursor historii.');
    expect(missing.tx.organizationSettingsAudit.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'cudzy', organizationId: 'org-a' } }));
    expect(missing.tx.organizationSettingsAudit.findMany).not.toHaveBeenCalled();

    const at = new Date('2026-12-01T00:00:00Z');
    const known = service([], { id: 'k1', createdAt: at });
    await known.history.page('org-a', 'k1');
    expect(known.tx.organizationSettingsAudit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: 'org-a', OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: 'k1' } }] },
      }),
    );
  });
});
