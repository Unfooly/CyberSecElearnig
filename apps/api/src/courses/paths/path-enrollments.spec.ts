import { Prisma } from '@prisma/client';
import { enrollmentProgress, recordPathEnrollments } from './path-enrollments';

// Zapisy ścieżek i postęp (D-236) - na atrapie transakcji; pełna ścieżka na bazie w apps/api/test/certificates.e2e-spec.ts.
describe('recordPathEnrollments', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const path = { id: 'p1', name: 'Onboarding' };

  function fakeTx(existing: { id: string; userId: string; courseIds: string[] }[]) {
    const tx = {
      // Odczyt zapisów z blokadą wierszy (FOR UPDATE).
      $queryRaw: jest.fn().mockResolvedValue(existing),
      learningPathEnrollment: {
        updateMany: jest.fn().mockResolvedValue({ count: existing.length }),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      certificate: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    return tx as typeof tx & Prisma.TransactionClient;
  }

  it('nowe osoby - tworzy zapisy, bez unieważniania', async () => {
    const tx = fakeTx([]);
    await expect(recordPathEnrollments(tx, 'org', path, ['c1', 'c2'], ['u1', 'u2'], now)).resolves.toEqual({ invalidatedCertificates: 0 });
    expect(tx.learningPathEnrollment.createMany).toHaveBeenCalledWith({
      data: [
        { organizationId: 'org', userId: 'u1', pathId: 'p1', pathName: 'Onboarding', courseIds: ['c1', 'c2'] },
        { organizationId: 'org', userId: 'u2', pathId: 'p1', pathName: 'Onboarding', courseIds: ['c1', 'c2'] },
      ],
      skipDuplicates: true,
    });
    expect(tx.certificate.updateMany).not.toHaveBeenCalled();
  });

  it('ponowne przypisanie z nowym kursem - unieważnia ważny certyfikat tylko tam, gdzie lista się wydłużyła', async () => {
    const tx = fakeTx([
      { id: 'e1', userId: 'u1', courseIds: ['c1'] },
      { id: 'e2', userId: 'u2', courseIds: ['c1', 'c2'] },
    ]);
    const result = await recordPathEnrollments(tx, 'org', path, ['c1', 'c2'], ['u1', 'u2'], now);
    expect(result).toEqual({ invalidatedCertificates: 1 });
    expect((tx.$queryRaw.mock.calls[0][0] as string[]).join('?')).toContain('FOR UPDATE');
    // Najpierw nowa lista kursów, potem unieważnienie (kolejność zgodna z blokadą w pobraniu PDF).
    expect(tx.learningPathEnrollment.updateMany.mock.invocationCallOrder[0]).toBeLessThan(tx.certificate.updateMany.mock.invocationCallOrder[0]);
    expect(tx.certificate.updateMany).toHaveBeenCalledWith({
      where: { organizationId: 'org', enrollmentId: { in: ['e1'] }, invalidatedAt: null },
      data: { invalidatedAt: now },
    });
    expect(tx.learningPathEnrollment.updateMany).toHaveBeenCalledWith({
      where: { organizationId: 'org', id: { in: ['e1', 'e2'] } },
      data: { pathName: 'Onboarding', courseIds: ['c1', 'c2'] },
    });
    expect(tx.learningPathEnrollment.createMany).not.toHaveBeenCalled();
  });

  it('ponowne przypisanie bez nowych kursów (także z krótszą listą) - certyfikaty zostają ważne', async () => {
    const tx = fakeTx([{ id: 'e1', userId: 'u1', courseIds: ['c1', 'c2'] }]);
    await recordPathEnrollments(tx, 'org', path, ['c2'], ['u1'], now);
    expect(tx.certificate.updateMany).not.toHaveBeenCalled();
  });
});

describe('enrollmentProgress', () => {
  function fakeTx(done: { userId: string; courseId: string; completedAt: Date }[]) {
    return { courseAssignment: { findMany: jest.fn().mockResolvedValue(done) } } as unknown as Prisma.TransactionClient;
  }

  it('komplet - data ukończenia ostatniego kursu; najwcześniejsze ukończenie kursu (restart nie przesuwa daty)', async () => {
    const tx = fakeTx([
      { userId: 'u1', courseId: 'c1', completedAt: new Date('2026-11-02T10:00:00Z') },
      { userId: 'u1', courseId: 'c1', completedAt: new Date('2026-11-20T10:00:00Z') },
      { userId: 'u1', courseId: 'c2', completedAt: new Date('2026-11-10T10:00:00Z') },
    ]);
    const [progress] = await enrollmentProgress(tx, 'org', [{ userId: 'u1', courseIds: ['c1', 'c2'] }]);
    expect(progress).toMatchObject({ completed: 2, total: 2, completedAt: new Date('2026-11-10T10:00:00Z') });
    expect(progress.courses[0].completedAt).toEqual(new Date('2026-11-02T10:00:00Z'));
  });

  it('brak kompletu albo pusta lista - bez daty ukończenia', async () => {
    const tx = fakeTx([{ userId: 'u1', courseId: 'c1', completedAt: new Date('2026-11-02T10:00:00Z') }]);
    const [partial, empty] = await enrollmentProgress(tx, 'org', [
      { userId: 'u1', courseIds: ['c1', 'c2'] },
      { userId: 'u1', courseIds: [] },
    ]);
    expect(partial).toMatchObject({ completed: 1, total: 2, completedAt: null });
    expect(empty).toMatchObject({ completed: 0, total: 0, completedAt: null });
  });
});
