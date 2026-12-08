import { UnauthorizedException } from '@nestjs/common';
import { Role } from '@cyberszkolo/shared';
import { sha256Hex } from '../phishing/token-hash';
import { ReportAddinTokenRef, TenantPrismaService } from '../prisma/tenant-prisma.service';
import { ReportAddinTokensService } from './report-addin-tokens.service';

const NOW = new Date('2027-01-10T12:00:00.000Z');
const TOKEN = 'A'.repeat(43);

function setup(options: {
  ref?: Partial<ReportAddinTokenRef> | null;
  organizationStatus?: string;
  account?: { status?: string; role?: string; sessionsRevokedAt?: Date | null } | null;
  /** Stan tokenu przy ponownym sprawdzeniu w transakcji organizacji (null = odwołany/wygasły w międzyczasie). */
  live?: { lastUsedAt: Date | null } | null;
}) {
  const ref: ReportAddinTokenRef | null =
    options.ref === null
      ? null
      : {
          id: 'tok1',
          organizationId: 'org1',
          userId: 'u1',
          createdAt: new Date('2027-01-01T00:00:00.000Z'),
          expiresAt: new Date('2027-03-01T00:00:00.000Z'),
          revokedAt: null,
          ...options.ref,
        };
  const updateMany = jest.fn().mockResolvedValue({ count: 1 });
  const tx = {
    organization: { findUnique: jest.fn().mockResolvedValue({ status: options.organizationStatus ?? 'ACTIVE' }) },
    user: {
      findFirst: jest.fn().mockResolvedValue(
        options.account === null
          ? null
          : { id: 'u1', email: 'a@firma.example', role: 'EMPLOYEE', status: 'ACTIVE', sessionsRevokedAt: null, ...options.account },
      ),
    },
    reportAddinToken: {
      updateMany,
      findFirst: jest.fn().mockResolvedValue(options.live === undefined ? { lastUsedAt: null } : options.live),
    },
  };
  const lookup = jest.fn().mockResolvedValue(ref);
  const tenantPrisma = {
    runReportTokenLookup: lookup,
    runInOrgContext: jest.fn((_org: string, fn: (t: typeof tx) => unknown) => fn(tx)),
  } as unknown as TenantPrismaService;
  return { service: new ReportAddinTokensService(tenantPrisma), lookup, tx, updateMany };
}

describe('ReportAddinTokensService.issue i revokeOwn (D-285)', () => {
  const ISSUED_AT = NOW.getTime() - 60_000;
  const USER = { userId: 'u1', organizationId: 'org1', role: Role.EMPLOYEE, email: 'a@firma.example', issuedAtMs: ISSUED_AT };

  function issueSetup(activeIds: string[], revokeCount = 1, account: { status: string; sessionsRevokedAt: Date | null } | null = { status: 'ACTIVE', sessionsRevokedAt: null }) {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      user: { findFirst: jest.fn().mockResolvedValue(account) },
      reportAddinToken: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany: jest.fn().mockResolvedValue(activeIds.map((id) => ({ id }))),
        create: jest.fn().mockResolvedValue({ id: 'new' }),
        updateMany: jest.fn().mockResolvedValue({ count: revokeCount }),
      },
    };
    const runInOrgContext = jest.fn((_org: string, fn: (t: typeof tx) => unknown) => fn(tx));
    const service = new ReportAddinTokensService({ runInOrgContext } as unknown as TenantPrismaService);
    return { service, tx, runInOrgContext };
  }

  it.each([
    [4, []],
    [5, ['t5']],
    [6, ['t5', 't6']],
  ])('%i aktywnych (najnowsze pierwsze): usuwa %j, żeby z nowym było najwyżej 5', async (count, removed) => {
    const ids = Array.from({ length: count as number }, (_, index) => `t${index + 1}`);
    const { service, tx } = issueSetup(ids);

    const issued = await service.issue(USER, NOW);

    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(issued.expiresAt).toEqual(new Date(NOW.getTime() + 90 * 24 * 3_600_000));
    expect(tx.reportAddinToken.findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { createdAt: 'desc' } }));
    const deletes = tx.reportAddinToken.deleteMany.mock.calls.map(([arg]) => arg.where);
    expect(deletes[0]).toEqual({ organizationId: 'org1', userId: 'u1', OR: [{ expiresAt: { lte: NOW } }, { revokedAt: { not: null } }] });
    if ((removed as string[]).length > 0) {
      expect(deletes[1]).toEqual({ organizationId: 'org1', userId: 'u1', id: { in: removed } });
    } else {
      expect(deletes).toHaveLength(1);
    }
    expect(tx.reportAddinToken.create).toHaveBeenCalledWith({
      data: { organizationId: 'org1', userId: 'u1', tokenHash: sha256Hex(issued.token), createdAt: NOW, expiresAt: issued.expiresAt },
      select: { id: true },
    });
  });

  it.each([
    ['„wyloguj wszędzie” po wydaniu JWT (decyzja z bazy, nie z Redisa)', { status: 'ACTIVE', sessionsRevokedAt: new Date(ISSUED_AT + 1) }, USER],
    ['„wyloguj wszędzie” w chwili wydania JWT', { status: 'ACTIVE', sessionsRevokedAt: new Date(ISSUED_AT) }, USER],
    ['konto INVITED', { status: 'INVITED', sessionsRevokedAt: null }, USER],
    ['konto usunięte', null, USER],
    ['brak chwili wydania JWT', { status: 'ACTIVE', sessionsRevokedAt: null }, { ...USER, issuedAtMs: undefined }],
  ])('wydanie odrzucone (401 SESSION_REVOKED, bez zapisu): %s', async (_label, account, user) => {
    const { service, tx } = issueSetup([], 1, account);

    await expect(service.issue(user, NOW)).rejects.toMatchObject({ status: 401, response: { code: 'SESSION_REVOKED' } });
    expect(tx.reportAddinToken.create).not.toHaveBeenCalled();
    expect(tx.reportAddinToken.deleteMany).not.toHaveBeenCalled();
  });

  it('„wyloguj wszędzie” PRZED wydaniem JWT nie blokuje wydania tokenu', async () => {
    const { service, tx } = issueSetup([], 1, { status: 'ACTIVE', sessionsRevokedAt: new Date(ISSUED_AT - 1) });
    await service.issue(USER, NOW);
    expect(tx.reportAddinToken.create).toHaveBeenCalled();
  });

  it('revokeSelf: odwołuje WYŁĄCZNIE token, którym uwierzytelniono żądanie; użytkownik z JWT => 401', async () => {
    const { service, tx } = issueSetup([]);

    await service.revokeSelf({ ...USER, via: 'report-addin', reportTokenId: 'tok1' }, NOW);
    expect(tx.reportAddinToken.updateMany).toHaveBeenCalledWith({
      where: { id: 'tok1', organizationId: 'org1', userId: 'u1', revokedAt: null },
      data: { revokedAt: NOW },
    });
    await expect(service.revokeSelf(USER, NOW)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('revokeOwn: tylko własny, nieodwołany token; brak trafienia => 404', async () => {
    const { service, tx } = issueSetup([], 0);

    await expect(service.revokeOwn(USER, 'cudzy', NOW)).rejects.toMatchObject({ status: 404 });
    expect(tx.reportAddinToken.updateMany).toHaveBeenCalledWith({
      where: { id: 'cudzy', organizationId: 'org1', userId: 'u1', revokedAt: null },
      data: { revokedAt: NOW },
    });
  });
});

describe('ReportAddinTokensService.authenticate (D-285)', () => {
  it('poprawny token: użytkownik z bazy (organizacja z tokenu), lastUsedAt w kontekście organizacji tokenu', async () => {
    const { service, lookup, tx, updateMany } = setup({});

    await expect(service.authenticate(TOKEN, NOW)).resolves.toEqual({
      userId: 'u1',
      organizationId: 'org1',
      role: Role.EMPLOYEE,
      email: 'a@firma.example',
      via: 'report-addin',
      reportTokenId: 'tok1',
    });
    expect(lookup).toHaveBeenCalledWith(sha256Hex(TOKEN));
    expect(tx.user.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'u1', organizationId: 'org1' } }));
    expect(updateMany).toHaveBeenCalledWith({ where: { id: 'tok1', organizationId: 'org1' }, data: { lastUsedAt: NOW } });
  });

  it('zły kształt albo brak tokenu: 401 bez zapytania do bazy', async () => {
    const { service, lookup } = setup({});
    for (const value of [undefined, '', 'krotki', `${'A'.repeat(42)}=`, 'A'.repeat(44)]) {
      await expect(service.authenticate(value, NOW)).rejects.toBeInstanceOf(UnauthorizedException);
    }
    expect(lookup).not.toHaveBeenCalled();
  });

  it.each([
    ['nieznany token', { ref: null }],
    ['odwołany', { ref: { revokedAt: new Date('2027-01-05T00:00:00.000Z') } }],
    ['wygasły (granica: expiresAt = teraz)', { ref: { expiresAt: NOW } }],
    ['organizacja niezweryfikowana', { organizationStatus: 'PENDING_DOMAIN_VERIFICATION' }],
    ['konto usunięte', { account: null }],
    ['konto INVITED', { account: { status: 'INVITED' } }],
    ['SUPER_ADMIN', { account: { role: 'SUPER_ADMIN' } }],
    ['„wyloguj wszędzie” po wydaniu tokenu', { account: { sessionsRevokedAt: new Date('2027-01-02T00:00:00.000Z') } }],
    ['„wyloguj wszędzie” w tej samej chwili co wydanie', { account: { sessionsRevokedAt: new Date('2027-01-01T00:00:00.000Z') } }],
    ['odwołany między odczytem po hashu a transakcją organizacji', { live: null }],
  ])('%s => ta sama odpowiedź 401 REPORT_TOKEN_INVALID, bez lastUsedAt', async (_label, options) => {
    const { service, updateMany } = setup(options as Parameters<typeof setup>[0]);

    const error = await service.authenticate(TOKEN, NOW).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toMatchObject({ code: 'REPORT_TOKEN_INVALID' });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('lastUsedAt zapisywany najwyżej raz na godzinę', async () => {
    const recent = setup({ live: { lastUsedAt: new Date(NOW.getTime() - 59 * 60_000) } });
    await recent.service.authenticate(TOKEN, NOW);
    expect(recent.updateMany).not.toHaveBeenCalled();

    const old = setup({ live: { lastUsedAt: new Date(NOW.getTime() - 60 * 60_000) } });
    await old.service.authenticate(TOKEN, NOW);
    expect(old.updateMany).toHaveBeenCalledTimes(1);
  });

  it('„wyloguj wszędzie” PRZED wydaniem tokenu nie blokuje nowego połączenia', async () => {
    const { service } = setup({ account: { sessionsRevokedAt: new Date('2026-12-31T00:00:00.000Z') } });
    await expect(service.authenticate(TOKEN, NOW)).resolves.toMatchObject({ userId: 'u1' });
  });
});
