import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomBytes, randomInt } from 'crypto';
import { Role } from '@cyberszkolo/shared';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { safeTimeZone } from '../common/zoned-day';
import { enrollmentProgress } from '../courses/paths/path-enrollments';
import { CertificateCourse, renderCertificatePdf } from './certificate-pdf';

export const VERIFICATION_CODE_PATTERN = /^[A-Za-z0-9_-]{22}$/;
// Bez znaków mylących się na wydruku (0/O, 1/I/L).
const NUMBER_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_ISSUE_ATTEMPTS = 5;

export interface CertificatePublicDto {
  number: string;
  holderName: string;
  pathName: string;
  courses: CertificateCourse[];
  totalDurationMinutes: number;
  organizationName: string;
  completedAt: Date;
  timeZone: string;
  /** Certyfikat stracił ważność (ścieżka rozszerzona o nowy kurs) - data albo null. */
  invalidatedAt: Date | null;
}

export interface CertificatePdf {
  number: string;
  bytes: Uint8Array;
}

/** Ścieżka pracownika z postępem (panel „Moje szkolenia”). */
export interface MyPathView {
  enrollmentId: string;
  pathName: string;
  completed: number;
  total: number;
  courses: { title: string; durationMinutes: number; completed: boolean }[];
  certificateReady: boolean;
}

/** Osoba ze ścieżką (panel administratora). */
export interface PathPersonView {
  enrollmentId: string;
  name: string;
  email: string;
  completed: number;
  total: number;
  certificateReady: boolean;
}

interface Caller {
  userId: string;
  organizationId: string;
  role: Role | string;
}

function newNumber(year: number): string {
  let suffix = '';
  for (let i = 0; i < 8; i += 1) suffix += NUMBER_ALPHABET[randomInt(NUMBER_ALPHABET.length)];
  return `UNF-${year}-${suffix}`;
}

/** Lista kursów z certyfikatu (JSON w bazie) - tylko dobrze uformowane pozycje. */
export function certificateCourses(value: Prisma.JsonValue): CertificateCourse[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const { title, durationMinutes } = item as Record<string, unknown>;
    return typeof title === 'string' && typeof durationMinutes === 'number' ? [{ title, durationMinutes }] : [];
  });
}

async function courseCatalog(tx: Prisma.TransactionClient, courseIds: string[]) {
  const courses = courseIds.length === 0 ? [] : await tx.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true, durationMinutes: true } });
  return new Map(courses.map((course) => [course.id, course]));
}

/**
 * Certyfikaty ukończenia ŚCIEŻKI szkoleń (D-234, D-236).
 * - Wystawiane leniwie przy pierwszym pobraniu, gdy osoba ukończyła wszystkie kursy ze swojego zapisu ścieżki, z niemutowalnym zapisem
 *   danych z chwili wystawienia. Bez wyniku (decyzja właściciela). Najwyżej jeden WAŻNY certyfikat na zapis; ponowne przypisanie ścieżki z
 *   nowym kursem unieważnia go (`recordPathEnrollments`), a po ukończeniu nowych kursów kolejne pobranie wystawia nowy.
 * - Pobranie: właściciel zapisu albo ORG_ADMIN jego organizacji - pod RLS organizacji wywołującego (`runInOrgContext`).
 * - Weryfikacja publiczna po kodzie: wyłącznie przez `runCertificateLookup` (wyjątek 9, CLAUDE.md).
 */
@Injectable()
export class CertificatesService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Ścieżki wywołującego z postępem. Zapisy z pustą listą (wszystkie kursy cofnięte) pomijamy. */
  myPaths(caller: Caller): Promise<MyPathView[]> {
    return this.tenantPrisma.runInOrgContext(caller.organizationId, async (tx) => {
      const enrollments = await tx.learningPathEnrollment.findMany({
        where: { organizationId: caller.organizationId, userId: caller.userId, NOT: { courseIds: { isEmpty: true } } },
        orderBy: { assignedAt: 'asc' },
        select: { id: true, userId: true, pathName: true, courseIds: true },
      });
      const progress = await enrollmentProgress(tx, caller.organizationId, enrollments);
      const catalog = await courseCatalog(tx, [...new Set(enrollments.flatMap((row) => row.courseIds))]);
      return enrollments.map((enrollment, index) => ({
        enrollmentId: enrollment.id,
        pathName: enrollment.pathName,
        completed: progress[index].completed,
        total: progress[index].total,
        courses: progress[index].courses.map((course) => ({
          title: catalog.get(course.courseId)?.title ?? 'Kurs niedostępny',
          durationMinutes: catalog.get(course.courseId)?.durationMinutes ?? 0,
          completed: course.completedAt !== null,
        })),
        certificateReady: progress[index].completedAt !== null,
      }));
    });
  }

  /** Osoby, którym przypisano ścieżkę (ORG_ADMIN). Ścieżka usunięta albo z innej organizacji - 404 (zapisy zostają, widzi je pracownik; B-195). */
  pathPeople(organizationId: string, pathId: string): Promise<PathPersonView[]> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const path = await tx.learningPath.findFirst({ where: { organizationId, id: pathId }, select: { id: true } });
      if (!path) throw new NotFoundException('Ścieżka nie istnieje.');
      const enrollments = await tx.learningPathEnrollment.findMany({
        where: { organizationId, pathId, NOT: { courseIds: { isEmpty: true } } },
        select: { id: true, userId: true, courseIds: true, user: { select: { firstName: true, lastName: true, email: true } } },
      });
      const progress = await enrollmentProgress(tx, organizationId, enrollments);
      const people = enrollments.map((enrollment, index) => ({
        enrollmentId: enrollment.id,
        name: [enrollment.user.firstName, enrollment.user.lastName].map((part) => part?.trim()).filter(Boolean).join(' '),
        email: enrollment.user.email,
        completed: progress[index].completed,
        total: progress[index].total,
        certificateReady: progress[index].completedAt !== null,
      }));
      return people.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, 'pl'));
    });
  }

  async pdfForEnrollment(caller: Caller, enrollmentId: string): Promise<CertificatePdf> {
    const certificate = await this.tenantPrisma.runInOrgContext(caller.organizationId, async (tx) => {
      // Blokada wiersza zapisu (jak w `recordPathEnrollments`): wystawienie nie przeplecie się z rozszerzeniem ścieżki - bez tego mógłby
      // zostać „ważny” certyfikat ze starą listą kursów. Pracownik blokuje wyłącznie własny zapis.
      const isAdmin = caller.role === Role.ORG_ADMIN;
      await tx.$queryRaw`
        SELECT "id" FROM "learning_path_enrollments"
         WHERE "id" = ${enrollmentId} AND "organizationId" = ${caller.organizationId} AND (${isAdmin} OR "userId" = ${caller.userId})
         FOR UPDATE`;
      const enrollment = await tx.learningPathEnrollment.findFirst({
        where: {
          organizationId: caller.organizationId,
          id: enrollmentId,
          // Pracownik: tylko własne. Administrator: każde w swojej organizacji (RLS i filtr wyżej).
          ...(caller.role === Role.ORG_ADMIN ? {} : { userId: caller.userId }),
        },
        select: {
          id: true,
          userId: true,
          pathName: true,
          courseIds: true,
          user: { select: { firstName: true, lastName: true } },
        },
      });
      if (!enrollment) {
        throw new NotFoundException('Nie znaleziono ścieżki.');
      }
      const valid = await tx.certificate.findFirst({ where: { organizationId: caller.organizationId, enrollmentId: enrollment.id, invalidatedAt: null } });
      if (valid) {
        return valid;
      }
      const [progress] = await enrollmentProgress(tx, caller.organizationId, [enrollment]);
      const catalog = await courseCatalog(tx, enrollment.courseIds);
      if (!progress.completedAt || enrollment.courseIds.some((courseId) => !catalog.has(courseId))) {
        throw new ConflictException({ message: 'Certyfikat będzie dostępny po ukończeniu wszystkich kursów ścieżki.', code: 'PATH_NOT_COMPLETED' });
      }
      if (!enrollment.user.firstName?.trim() || !enrollment.user.lastName?.trim()) {
        throw new ConflictException({
          message:
            caller.role === Role.ORG_ADMIN
              ? 'Na certyfikacie musi być imię i nazwisko - uzupełnij dane tej osoby w zakładce Zespół.'
              : 'Na certyfikacie musi być imię i nazwisko - poproś administratora o uzupełnienie danych w zakładce Zespół.',
          code: 'CERTIFICATE_NAME_MISSING',
        });
      }
      const organization = await tx.organization.findUnique({ where: { id: caller.organizationId }, select: { name: true, timezone: true } });
      const courses = enrollment.courseIds.map((courseId) => {
        const course = catalog.get(courseId)!;
        return { title: course.title.slice(0, 300), durationMinutes: course.durationMinutes };
      });
      return issueCertificate(tx, {
        organizationId: caller.organizationId,
        userId: enrollment.userId,
        enrollmentId: enrollment.id,
        holderName: `${enrollment.user.firstName.trim()} ${enrollment.user.lastName.trim()}`.slice(0, 201),
        pathName: enrollment.pathName.slice(0, 120),
        courses,
        totalDurationMinutes: courses.reduce((sum, course) => sum + course.durationMinutes, 0),
        organizationName: (organization?.name ?? '').slice(0, 200),
        completedAt: progress.completedAt,
        timeZone: safeTimeZone(organization?.timezone),
      });
    });

    const bytes = await renderCertificatePdf({
      number: certificate.number,
      holderName: certificate.holderName,
      pathName: certificate.pathName,
      courses: certificateCourses(certificate.courses),
      totalDurationMinutes: certificate.totalDurationMinutes,
      organizationName: certificate.organizationName,
      completedAt: certificate.completedAt,
      verificationUrl: this.verificationUrl(certificate.verificationCode),
      timeZone: certificate.timeZone,
    });
    return { number: certificate.number, bytes };
  }

  async verify(code: string): Promise<CertificatePublicDto> {
    if (!VERIFICATION_CODE_PATTERN.test(code)) {
      throw new NotFoundException('Nie znaleziono certyfikatu.');
    }
    const certificate = await this.tenantPrisma.runCertificateLookup(code);
    if (!certificate) {
      throw new NotFoundException('Nie znaleziono certyfikatu.');
    }
    return { ...certificate, courses: certificateCourses(certificate.courses) };
  }

  verificationUrl(code: string): string {
    const base = (this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000').replace(/\/+$/, '');
    return `${base}/certyfikat/${code}`;
  }
}

/**
 * Zapis certyfikatu w bieżącej transakcji (kontekst organizacji). Kolizja numeru albo kodu (P2002) - nowe losowanie; równoległe
 * wystawienie dla tego samego zapisu ścieżki - konflikt na częściowym indeksie `certificates_enrollment_valid_key`, wtedy zwracamy
 * certyfikat zapisany przez drugie żądanie (READ COMMITTED: drugi INSERT czeka na indeksie unikalnym do zatwierdzenia pierwszego, a
 * kolejne zapytanie już go widzi). Każda próba w SAVEPOINT, żeby błąd unikalności nie przerywał całej transakcji. Rok w numerze - rok
 * wystawienia (UTC).
 */
export async function issueCertificate(
  tx: Prisma.TransactionClient,
  snapshot: Omit<Prisma.CertificateUncheckedCreateInput, 'number' | 'verificationCode'>,
) {
  const year = new Date().getUTCFullYear();
  for (let attempt = 0; attempt < MAX_ISSUE_ATTEMPTS; attempt += 1) {
    const number = newNumber(year);
    const verificationCode = randomBytes(16).toString('base64url');
    await tx.$executeRaw`SAVEPOINT certificate_issue`;
    try {
      const created = await tx.certificate.create({ data: { ...snapshot, number, verificationCode } });
      await tx.$executeRaw`RELEASE SAVEPOINT certificate_issue`;
      return created;
    } catch (error) {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT certificate_issue`;
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      const existing = await tx.certificate.findFirst({
        where: { organizationId: snapshot.organizationId, enrollmentId: snapshot.enrollmentId, invalidatedAt: null },
      });
      if (existing) return existing;
    }
  }
  throw new ConflictException('Nie udało się wystawić certyfikatu. Spróbuj ponownie.');
}
