import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { certificateCourses, issueCertificate } from './certificates.service';

describe('certificateCourses', () => {
  it('zostawia tylko poprawne pozycje { title, durationMinutes }', () => {
    expect(certificateCourses([{ title: 'A', durationMinutes: 5 }, { title: 1 }, null, 'x', { title: 'B', durationMinutes: 7, extra: true }])).toEqual([
      { title: 'A', durationMinutes: 5 },
      { title: 'B', durationMinutes: 7 },
    ]);
    expect(certificateCourses({ title: 'A' })).toEqual([]);
  });
});

// Ścieżka SAVEPOINT / P2002 przy wystawianiu certyfikatu (D-234, D-236) - na atrapie transakcji.
describe('issueCertificate', () => {
  const snapshot = {
    organizationId: 'org',
    userId: 'u1',
    enrollmentId: 'e1',
    holderName: 'Anna Nowak',
    pathName: 'Onboarding',
    courses: [{ title: 'Kurs', durationMinutes: 10 }],
    totalDurationMinutes: 10,
    organizationName: 'Firma',
    completedAt: new Date('2026-11-30T10:00:00Z'),
    timeZone: 'Europe/Warsaw',
  };
  const p2002 = () => new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'test' });

  function fakeTx(create: jest.Mock, findFirst: jest.Mock = jest.fn().mockResolvedValue(null)) {
    const statements: string[] = [];
    const tx = {
      $executeRaw: jest.fn((strings: TemplateStringsArray) => {
        statements.push(strings.join('?'));
        return Promise.resolve(0);
      }),
      certificate: { create, findFirst },
    } as unknown as Prisma.TransactionClient;
    return { tx, statements, findFirst };
  }

  it('zapisuje z numerem UNF-RRRR-XXXXXXXX i 22-znakowym kodem, w SAVEPOINT', async () => {
    const create = jest.fn(async ({ data }) => data);
    const { tx, statements } = fakeTx(create);
    const created = (await issueCertificate(tx, snapshot)) as unknown as { number: string; verificationCode: string };
    expect(created.number).toMatch(/^UNF-\d{4}-[A-HJ-KM-NP-Z2-9]{8}$/);
    expect(created.verificationCode).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(statements).toEqual(['SAVEPOINT certificate_issue', 'RELEASE SAVEPOINT certificate_issue']);
  });

  it('kolizja numeru lub kodu - wycofanie do SAVEPOINT i nowe losowanie', async () => {
    const create = jest.fn().mockRejectedValueOnce(p2002()).mockImplementation(async ({ data }) => data);
    const { tx, statements } = fakeTx(create);
    await issueCertificate(tx, snapshot);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0][0].data.number).not.toBe(create.mock.calls[1][0].data.number);
    expect(statements).toContain('ROLLBACK TO SAVEPOINT certificate_issue');
  });

  it('równoległe wystawienie dla tego samego zapisu ścieżki - zwraca ważny certyfikat zapisany przez drugie żądanie', async () => {
    const existing = { id: 'c1', number: 'UNF-2026-AAAAAAAA' };
    const create = jest.fn().mockRejectedValue(p2002());
    const { tx, findFirst } = fakeTx(create, jest.fn().mockResolvedValue(existing));
    await expect(issueCertificate(tx, snapshot)).resolves.toBe(existing);
    expect(create).toHaveBeenCalledTimes(1);
    expect(findFirst).toHaveBeenCalledWith({ where: { organizationId: 'org', enrollmentId: 'e1', invalidatedAt: null } });
  });

  it('błąd inny niż unikalność wychodzi na zewnątrz; ciągłe kolizje - 409 po 5 próbach', async () => {
    const boom = new Error('połączenie');
    await expect(issueCertificate(fakeTx(jest.fn().mockRejectedValue(boom)).tx, snapshot)).rejects.toBe(boom);
    const always = jest.fn().mockRejectedValue(p2002());
    await expect(issueCertificate(fakeTx(always).tx, snapshot)).rejects.toBeInstanceOf(ConflictException);
    expect(always).toHaveBeenCalledTimes(5);
  });
});
