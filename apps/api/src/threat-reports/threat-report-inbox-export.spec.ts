import { ConfigService } from '@nestjs/config';
import { Role } from '@cyberszkolo/shared';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { MAX_EXPORT_ROWS, ThreatReportInboxService } from './threat-report-inbox.service';

// Dziennik eksportów listy zgłoszeń (B-241, D-359) - przypadki, których e2e nie pokrywa tanio: ucięcie limitem (5001 zgłoszeń) i
// błąd zapisu wpisu. Izolację A/B, RLS i role sprawdza e2e (test/threat-report-inbox.e2e-spec.ts).
describe('ThreatReportInboxService.exportForAdmin: wpis w dzienniku eksportów', () => {
  const user = { userId: 'admin-1', organizationId: 'org-1', email: 'admin@firma.example', role: Role.ORG_ADMIN } as unknown as AuthenticatedUser;
  const row = (index: number) => ({
    id: `r${index}`,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    status: 'NEW',
    subject: `Temat ${index}`,
    senderText: 'nadawca@example.test',
    senderDomain: 'example.test',
    contentPurgedAt: null,
    source: 'WEB',
  });

  function setup(total: number, returned: number) {
    const create = jest.fn().mockResolvedValue({});
    const tx = {
      user: { findFirst: jest.fn().mockResolvedValue({ email: 'admin-z-bazy@firma.example', role: Role.ORG_ADMIN, status: 'ACTIVE', departmentId: null }) },
      threatReport: {
        count: jest.fn().mockResolvedValue(total),
        findMany: jest.fn().mockResolvedValue(Array.from({ length: returned }, (_, index) => row(index))),
      },
      threatReportExport: { create },
    };
    const runInOrgContext = jest.fn((_organizationId: string, fn: (client: typeof tx) => Promise<unknown>) => fn(tx));
    const service = new ThreatReportInboxService({ runInOrgContext } as unknown as TenantPrismaService, { get: () => undefined } as unknown as ConfigService);
    return { service, tx, create, runInOrgContext };
  }

  it('lista dłuższa niż limit: wpis ma liczbę wierszy z pliku i truncated; autor z JWT, e-mail z bazy; fraza nie trafia do wpisu', async () => {
    const { service, create, runInOrgContext, tx } = setup(MAX_EXPORT_ROWS + 1, MAX_EXPORT_ROWS);

    const result = await service.exportForAdmin(user, { q: 'Kowalski', status: 'NEW', source: 'WEB', period: '365' });

    expect(result).toMatchObject({ total: MAX_EXPORT_ROWS + 1, truncated: true });
    expect(result.items).toHaveLength(MAX_EXPORT_ROWS);
    expect(runInOrgContext).toHaveBeenCalledWith('org-1', expect.any(Function));
    expect(tx.threatReport.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: MAX_EXPORT_ROWS }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org-1',
        actorUserId: 'admin-1',
        actorEmail: 'admin-z-bazy@firma.example',
        status: 'NEW',
        source: 'WEB',
        period: '365',
        searchUsed: true,
        rowCount: MAX_EXPORT_ROWS,
        truncated: true,
      },
    });
    expect(JSON.stringify(create.mock.calls)).not.toContain('Kowalski');
  });

  it('bez filtrów: okres „all”, bez wyszukiwania, bez ucięcia', async () => {
    const { service, create } = setup(2, 2);
    await service.exportForAdmin(user, {});
    expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({ status: null, source: null, period: 'all', searchUsed: false, rowCount: 2, truncated: false }) });
  });

  // Samo wycofanie transakcji zapewnia `runInOrgContext` (Prisma) - tu tylko to, że eksport nie zwraca danych, gdy wpis się nie zapisał.
  it('błąd zapisu wpisu: eksport kończy się wyjątkiem i niczego nie zwraca', async () => {
    const { service, create } = setup(2, 2);
    create.mockRejectedValue(new Error('insert failed'));
    await expect(service.exportForAdmin(user, {})).rejects.toThrow('insert failed');
  });

  it('konto bez roli administratora w bazie: odmowa przed odczytem i bez wpisu', async () => {
    const { service, create, tx } = setup(2, 2);
    tx.user.findFirst.mockResolvedValue({ email: 'x@firma.example', role: Role.EMPLOYEE, status: 'ACTIVE', departmentId: null });
    await expect(service.exportForAdmin(user, {})).rejects.toThrow();
    expect(tx.threatReport.findMany).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});
