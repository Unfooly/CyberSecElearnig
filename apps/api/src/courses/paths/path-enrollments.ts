import { Prisma } from '@prisma/client';

/**
 * Zapisy „osoba dostała ścieżkę” (D-236) - podstawa certyfikatu ścieżki. Wszystkie funkcje działają w transakcji wołającego, pod RLS
 * jego organizacji (`runInOrgContext`), z jawnym `organizationId` w każdym zapytaniu.
 */

/**
 * Przypisanie ścieżki osobom: zapis tworzony albo aktualizowany do bieżącej listy kursów ścieżki. Gdy lista zawiera kurs, którego nie było
 * w poprzednim zapisie, WAŻNY certyfikat tej osoby za tę ścieżkę traci ważność (decyzja właściciela 2026-12-01) - po ukończeniu nowych
 * kursów osoba pobiera nowy certyfikat z pełną listą.
 */
export async function recordPathEnrollments(
  tx: Prisma.TransactionClient,
  organizationId: string,
  path: { id: string; name: string },
  courseIds: string[],
  userIds: string[],
  now: Date,
): Promise<{ invalidatedCertificates: number }> {
  if (userIds.length === 0) return { invalidatedCertificates: 0 };
  // Blokada wierszy zapisów (FOR UPDATE) - pobranie PDF (`pdfForEnrollment`) blokuje ten sam wiersz, więc wystawienie certyfikatu i
  // rozszerzenie ścieżki idą po kolei: albo certyfikat powstaje przed nami (i go unieważniamy), albo pobranie widzi już nową listę kursów.
  const existing = await tx.$queryRaw<{ id: string; userId: string; courseIds: string[] }[]>`
    SELECT "id", "userId", "courseIds" FROM "learning_path_enrollments"
     WHERE "organizationId" = ${organizationId} AND "pathId" = ${path.id} AND "userId" = ANY(${userIds}::text[])
     FOR UPDATE`;
  if (existing.length > 0) {
    await tx.learningPathEnrollment.updateMany({
      where: { organizationId, id: { in: existing.map((row) => row.id) } },
      data: { pathName: path.name, courseIds },
    });
  }
  // Kurs spoza dotychczasowej listy osoby (nowy w ścieżce albo wcześniej cofnięty) - jej ważny certyfikat traci ważność (D-236).
  const extended = existing.filter((row) => courseIds.some((courseId) => !row.courseIds.includes(courseId))).map((row) => row.id);
  let invalidatedCertificates = 0;
  if (extended.length > 0) {
    const invalidated = await tx.certificate.updateMany({
      where: { organizationId, enrollmentId: { in: extended }, invalidatedAt: null },
      data: { invalidatedAt: now },
    });
    invalidatedCertificates = invalidated.count;
  }
  const known = new Set(existing.map((row) => row.userId));
  const missing = userIds.filter((userId) => !known.has(userId));
  if (missing.length > 0) {
    // skipDuplicates: równoległe przypisanie i tak dostaje 409 (lockOrganizationAssignments) - to tylko zabezpieczenie.
    await tx.learningPathEnrollment.createMany({
      data: missing.map((userId) => ({ organizationId, userId, pathId: path.id, pathName: path.name, courseIds })),
      skipDuplicates: true,
    });
  }
  return { invalidatedCertificates };
}

/**
 * Cofnięcie kursu osobie przez administratora (D-232): kurs znika z jej zapisów ścieżek - inaczej certyfikatu ścieżki nie dałoby się zdobyć.
 * Wydanych certyfikatów nie rusza (cofnąć można tylko kurs nieukończony, więc nie ma go na żadnym ważnym certyfikacie).
 */
export async function removeCourseFromEnrollments(
  tx: Prisma.TransactionClient,
  organizationId: string,
  userId: string,
  courseId: string,
): Promise<void> {
  await tx.$executeRaw`
    UPDATE "learning_path_enrollments"
       SET "courseIds" = array_remove("courseIds", ${courseId}), "updatedAt" = now()
     WHERE "organizationId" = ${organizationId} AND "userId" = ${userId} AND ${courseId} = ANY("courseIds")`;
}

export interface EnrollmentProgress {
  /** Kursy z zapisu (w kolejności ścieżki), z datą ukończenia albo null. */
  courses: { courseId: string; completedAt: Date | null }[];
  completed: number;
  total: number;
  /** Data ukończenia ostatniego kursu - tylko gdy ukończone są wszystkie (i lista nie jest pusta). */
  completedAt: Date | null;
}

/**
 * Postęp zapisów: kurs liczy się jako ukończony, jeśli osoba ma ukończone przypisanie tego kursu - także zarchiwizowane restartem
 * (ukończenie to fakt historyczny; restart nie odbiera certyfikatu). Najwcześniejsze ukończenie danego kursu.
 */
export async function enrollmentProgress(
  tx: Prisma.TransactionClient,
  organizationId: string,
  enrollments: { userId: string; courseIds: string[] }[],
): Promise<EnrollmentProgress[]> {
  const userIds = [...new Set(enrollments.map((row) => row.userId))];
  const courseIds = [...new Set(enrollments.flatMap((row) => row.courseIds))];
  const done =
    userIds.length === 0 || courseIds.length === 0
      ? []
      : await tx.courseAssignment.findMany({
          where: { organizationId, userId: { in: userIds }, courseId: { in: courseIds }, status: 'COMPLETED', completedAt: { not: null } },
          select: { userId: true, courseId: true, completedAt: true },
        });
  const completedAt = new Map<string, Date>();
  for (const row of done) {
    const key = `${row.userId}:${row.courseId}`;
    const previous = completedAt.get(key);
    if (row.completedAt && (!previous || row.completedAt < previous)) completedAt.set(key, row.completedAt);
  }
  return enrollments.map((enrollment) => {
    const courses = enrollment.courseIds.map((courseId) => ({ courseId, completedAt: completedAt.get(`${enrollment.userId}:${courseId}`) ?? null }));
    const finished = courses.filter((course) => course.completedAt !== null);
    const all = courses.length > 0 && finished.length === courses.length;
    return {
      courses,
      completed: finished.length,
      total: courses.length,
      completedAt: all ? new Date(Math.max(...finished.map((course) => course.completedAt!.getTime()))) : null,
    };
  });
}
