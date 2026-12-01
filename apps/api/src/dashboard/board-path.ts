import { Prisma, Role, UserStatus } from '@prisma/client';
import { enrollmentProgress } from '../courses/paths/path-enrollments';
import type { ManagementFacts } from './dashboard-insights';

/** Członek kierownictwa (konto ACTIVE z `isManagement`, bez operatorów platformy) i stan jego ścieżki NIS2 dla zarządu. */
export interface BoardPathMember {
  userId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  departmentName: string | null;
  /** Ukończenie ścieżki zarządu: data z ważnego certyfikatu albo - gdy certyfikat nie był jeszcze pobrany - ukończenia ostatniego kursu. */
  completedAt: Date | null;
  /** Numer WAŻNEGO certyfikatu (invalidatedAt = null); null = brak (certyfikat wystawia się leniwie, przy pierwszym pobraniu PDF). */
  certificateNumber: string | null;
}

export interface BoardPathStatus {
  /** Ścieżka oznaczona jako NIS2 dla zarządu (najwyżej jedna - częściowy indeks unikalny); null = nie wskazano. */
  boardPath: { id: string; name: string } | null;
  /** Kierownictwo - alfabetycznie (imię i nazwisko, inaczej e-mail). */
  members: BoardPathMember[];
}

/**
 * Stan ścieżki NIS2 dla zarządu (D-241) - w transakcji wołającego (runInOrgContext), każde zapytanie z jawnym `organizationId`.
 * „Ukończona” = ważny certyfikat za zapis tej ścieżki ALBO wszystkie kursy z zapisu ukończone (ten sam warunek, przy którym certyfikat jest
 * gotowy do pobrania - `certificateReady` w panelu „Osoby i certyfikaty”). Sam certyfikat nie wystarcza jako warunek, bo wystawia się
 * leniwie: osoba, która ukończyła ścieżkę i nie pobrała PDF, nie może wyglądać na nieprzeszkoloną.
 */
export async function loadBoardPathStatus(tx: Prisma.TransactionClient, organizationId: string): Promise<BoardPathStatus> {
  const [boardPath, people] = await Promise.all([
    tx.learningPath.findFirst({ where: { organizationId, isBoardPath: true }, select: { id: true, name: true }, orderBy: { id: 'asc' } }),
    tx.user.findMany({
      where: { organizationId, isManagement: true, status: UserStatus.ACTIVE, role: { not: Role.SUPER_ADMIN } },
      select: { id: true, email: true, firstName: true, lastName: true, department: { select: { name: true } } },
    }),
  ]);
  const completion = new Map<string, { completedAt: Date | null; certificateNumber: string | null }>();
  if (boardPath && people.length > 0) {
    const enrollments = await tx.learningPathEnrollment.findMany({
      where: { organizationId, pathId: boardPath.id, userId: { in: people.map((person) => person.id) } },
      select: { id: true, userId: true, courseIds: true },
    });
    const [progress, certificates] = await Promise.all([
      enrollmentProgress(tx, organizationId, enrollments),
      enrollments.length === 0
        ? Promise.resolve([])
        : tx.certificate.findMany({
            where: { organizationId, invalidatedAt: null, enrollmentId: { in: enrollments.map((enrollment) => enrollment.id) } },
            select: { enrollmentId: true, number: true, completedAt: true },
          }),
    ]);
    const certificateOf = new Map(certificates.map((certificate) => [certificate.enrollmentId, certificate]));
    enrollments.forEach((enrollment, index) => {
      const certificate = certificateOf.get(enrollment.id);
      completion.set(enrollment.userId, {
        completedAt: certificate?.completedAt ?? progress[index].completedAt,
        certificateNumber: certificate?.number ?? null,
      });
    });
  }
  const members = people.map((person) => ({
    userId: person.id,
    email: person.email,
    firstName: person.firstName,
    lastName: person.lastName,
    departmentName: person.department?.name ?? null,
    completedAt: completion.get(person.id)?.completedAt ?? null,
    certificateNumber: completion.get(person.id)?.certificateNumber ?? null,
  }));
  const label = (member: BoardPathMember) => [member.firstName, member.lastName].filter(Boolean).join(' ').trim() || member.email;
  members.sort((a, b) => label(a).localeCompare(label(b), 'pl') || a.userId.localeCompare(b.userId));
  return { boardPath, members };
}

/** Fakty do grupy ryzyka i karty zgodności (bez danych osobowych). */
export function managementFacts(status: BoardPathStatus): ManagementFacts {
  return { boardPathSet: status.boardPath !== null, members: status.members.map((member) => ({ userId: member.userId, completed: member.completedAt !== null })) };
}
