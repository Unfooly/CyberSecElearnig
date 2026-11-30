import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomBytes, randomInt } from 'crypto';
import { Role } from '@cyberszkolo/shared';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { safeTimeZone } from '../common/zoned-day';
import { renderCertificatePdf } from './certificate-pdf';

export const VERIFICATION_CODE_PATTERN = /^[A-Za-z0-9_-]{22}$/;
// Bez znaków mylących się na wydruku (0/O, 1/I/L).
const NUMBER_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_ISSUE_ATTEMPTS = 5;

export interface CertificatePublicDto {
  number: string;
  holderName: string;
  courseTitle: string;
  courseDurationMinutes: number;
  organizationName: string;
  completedAt: Date;
  timeZone: string;
}

export interface CertificatePdf {
  number: string;
  bytes: Uint8Array;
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

/**
 * Certyfikaty ukończenia kursów (D-234, B-069).
 * - Wystawiane leniwie przy pierwszym pobraniu, raz na UKOŃCZONE przypisanie (także zarchiwizowane restartem - to historia), z
 *   niemutowalnym zapisem danych z chwili wystawienia. Bez wyniku (decyzja właściciela).
 * - Pobranie: właściciel przypisania albo ORG_ADMIN jego organizacji - pod RLS organizacji wywołującego (`runInOrgContext`).
 * - Weryfikacja publiczna po kodzie: wyłącznie przez `runCertificateLookup` (wyjątek 9, CLAUDE.md).
 */
@Injectable()
export class CertificatesService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly config: ConfigService,
  ) {}

  async pdfForAssignment(caller: Caller, assignmentId: string): Promise<CertificatePdf> {
    const certificate = await this.tenantPrisma.runInOrgContext(caller.organizationId, async (tx) => {
      const assignment = await tx.courseAssignment.findFirst({
        where: {
          organizationId: caller.organizationId,
          id: assignmentId,
          // Pracownik: tylko własne. Administrator: każde w swojej organizacji (RLS i filtr wyżej).
          ...(caller.role === Role.ORG_ADMIN ? {} : { userId: caller.userId }),
        },
        select: {
          id: true,
          userId: true,
          status: true,
          completedAt: true,
          certificate: true,
          course: { select: { title: true, durationMinutes: true } },
          user: { select: { firstName: true, lastName: true } },
        },
      });
      if (!assignment) {
        throw new NotFoundException('Nie znaleziono kursu.');
      }
      if (assignment.certificate) {
        return assignment.certificate;
      }
      const organization = await tx.organization.findUnique({ where: { id: caller.organizationId }, select: { name: true, timezone: true } });
      if (assignment.status !== 'COMPLETED' || !assignment.completedAt) {
        throw new ConflictException({ message: 'Certyfikat będzie dostępny po ukończeniu kursu.', code: 'COURSE_NOT_COMPLETED' });
      }
      const holderName = [assignment.user.firstName, assignment.user.lastName].map((part) => part?.trim()).filter(Boolean).join(' ');
      if (!assignment.user.firstName?.trim() || !assignment.user.lastName?.trim()) {
        throw new ConflictException({
          message:
            caller.role === Role.ORG_ADMIN
              ? 'Na certyfikacie musi być imię i nazwisko - uzupełnij dane tej osoby w zakładce Zespół.'
              : 'Na certyfikacie musi być imię i nazwisko - poproś administratora o uzupełnienie danych w zakładce Zespół.',
          code: 'CERTIFICATE_NAME_MISSING',
        });
      }
      const snapshot = {
        organizationId: caller.organizationId,
        userId: assignment.userId,
        assignmentId: assignment.id,
        holderName: holderName.slice(0, 201),
        courseTitle: assignment.course.title.slice(0, 300),
        courseDurationMinutes: assignment.course.durationMinutes,
        organizationName: (organization?.name ?? '').slice(0, 200),
        completedAt: assignment.completedAt,
        timeZone: safeTimeZone(organization?.timezone),
      };
      return issueCertificate(tx, snapshot);
    });

    const bytes = await renderCertificatePdf({
      number: certificate.number,
      holderName: certificate.holderName,
      courseTitle: certificate.courseTitle,
      courseDurationMinutes: certificate.courseDurationMinutes,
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
    return certificate;
  }

  verificationUrl(code: string): string {
    const base = (this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000').replace(/\/+$/, '');
    return `${base}/certyfikat/${code}`;
  }
}

/**
 * Zapis certyfikatu w bieżącej transakcji (kontekst organizacji). Kolizja numeru albo kodu (P2002) - nowe losowanie; równoległe
 * wystawienie dla tego samego przypisania - konflikt na `assignmentId`, wtedy zwracamy certyfikat zapisany przez drugie żądanie
 * (READ COMMITTED: drugi INSERT czeka na indeksie unikalnym do zatwierdzenia pierwszego, a kolejne zapytanie już go widzi).
 * Każda próba w SAVEPOINT, żeby błąd unikalności nie przerywał całej transakcji. Rok w numerze - rok wystawienia (UTC).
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
      const existing = await tx.certificate.findUnique({ where: { assignmentId: snapshot.assignmentId } });
      if (existing) return existing;
    }
  }
  throw new ConflictException('Nie udało się wystawić certyfikatu. Spróbuj ponownie.');
}
