import { randomUUID } from 'node:crypto';
import { Injectable, Logger, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AssignmentStatus, OrganizationStatus, Prisma, Role } from '@prisma/client';
import { safeTimeZone, zonedDateKey } from '../../common/zoned-day';
import { OVERDUE_DIGEST_MARKER } from '../../dashboard/reactions/risk-group-reactions';
import { EmailService } from '../../email/email.service';
import { MailOutcome, MailResult } from '../../email/interfaces/send-email-options.interface';
import { JobsService } from '../../jobs/jobs.service';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { overdueDigestMail, TRANSIENT_REJECTIONS } from './training-reminders.service';

export const MANUAL_OVERDUE_TASK = 'manual-overdue-reminders';
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

interface TaskData {
  organizationId: string;
  /** Brak = wszystkie kursy. */
  courseIds?: string[];
}

export interface ManualReminderResult {
  /** Osoby, do których wyślemy mail. */
  recipients: number;
  /** Osoby, które mail o zaległościach już dziś dostały (ręczny albo automatyczny). */
  alreadyToday: number;
  /** Osoby z zaległością, do których nie da się wysłać: konto nieaktywne albo niepotwierdzony e-mail. */
  unreachable: number;
}

export interface ManualReminderRun {
  sent: number;
  failed: number;
  /** Zostali kolejni odbiorcy (limit na zadanie). */
  more: boolean;
}

/**
 * Przypomnienie o zaległych szkoleniach wysyłane przez administratora (D-352): „Wyślij przypomnienie” (wszystkie kursy) albo „Przypomnij”
 * przy kursie. Osoba dostaje JEDEN mail ze wszystkimi swoimi zaległymi kursami (ten sam szablon co automat, `overdueDigestMail`).
 * - Najwyżej jeden mail dziennie na osobę: zajęcie to ten sam znacznik `digest:<dzień>` (UNIQUE w `risk_group_reaction_runs`) co w
 *   cotygodniowych przypomnieniach reakcji (D-248) - ręczny i automatyczny nie pójdą tego samego dnia, a automat liczy swoje 7 dni od
 *   ostatniego maila. Limit 4 przypomnień na przypisanie dotyczy tylko automatu.
 * - Wysyłka w zadaniu w tle (dane zadania: same identyfikatory). Ponowienie po błędzie pomija osoby ze znacznikiem.
 * - Działa także przy wyłączonych przypomnieniach automatycznych - to świadoma decyzja administratora, nie automat.
 * - Wszystko przez `runInOrgContext` i z jawnym `organizationId`; w logach same liczby.
 */
@Injectable()
export class ManualOverdueRemindersService implements OnModuleInit {
  private readonly logger = new Logger(ManualOverdueRemindersService.name);
  // Najwyżej tyle osób na jedno zadanie; reszta w kolejnym zadaniu (inne zadania kolejki nie czekają). Pole - test ustawia mniejszą wartość.
  maxPeoplePerTask = 200;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.registerTask({ name: MANUAL_OVERDUE_TASK, handler: (data) => this.handle(data) });
  }

  /** Żądanie administratora: policzenie odbiorców i dodanie zadania. Bez odbiorców nic nie trafia do kolejki. */
  async request(organizationId: string, courseIds?: string[], now: Date = new Date()): Promise<ManualReminderResult> {
    const timeZone = await this.timeZoneOf(organizationId);
    const result = await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const overdue = { organizationId, role: { not: Role.SUPER_ADMIN }, courseAssignments: { some: overdueWhere(organizationId, now, courseIds) } };
      const marked = {
        riskGroupReactionRuns: { some: { organizationId, group: 'OVERDUE_TRAINING' as const, eventKey: markerKey(now, timeZone) } },
      };
      const all = await tx.user.count({ where: overdue });
      const reachable = await tx.user.count({ where: { ...overdue, ...REACHABLE } });
      const alreadyToday = await tx.user.count({ where: { ...overdue, ...REACHABLE, ...marked } });
      return { recipients: reachable - alreadyToday, alreadyToday, unreachable: all - reachable };
    });
    if (result.recipients > 0) {
      try {
        await this.enqueue({ organizationId, ...(courseIds ? { courseIds } : {}) });
      } catch {
        throw new ServiceUnavailableException('Nie udało się zlecić wysyłki przypomnień. Spróbuj ponownie za chwilę.');
      }
    }
    return result;
  }

  private async handle(data: unknown): Promise<ManualReminderRun | 'SKIPPED'> {
    const { organizationId, courseIds } = (data ?? {}) as Partial<TaskData>;
    const isId = (id: unknown): id is string => typeof id === 'string' && SAFE_ID.test(id);
    const validCourses = courseIds === undefined || (Array.isArray(courseIds) && courseIds.every(isId));
    if (!isId(organizationId) || !validCourses) {
      this.logger.error('Zadanie przypomnień z nieprawidłowymi danymi - pominięte.');
      return 'SKIPPED';
    }
    const run = await this.sendBatch(organizationId, courseIds);
    if (run.more) await this.enqueue({ organizationId,...(courseIds ? { courseIds } : {}) });
    return run;
  }

  /** Jedno zadanie: do `maxPeoplePerTask` osób. Przejściowy błąd poczty zwalnia zajęcie tej osoby i rzuca (ponowienie zadania przez kolejkę). */
  async sendBatch(organizationId: string, courseIds?: string[], now: Date = new Date()): Promise<ManualReminderRun> {
    const run: ManualReminderRun = { sent: 0, failed: 0, more: false };
    const organization = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { status: true, timezone: true } });
    if (organization?.status !== OrganizationStatus.ACTIVE) return run;
    const timeZone = safeTimeZone(organization.timezone);
    const marker = markerKey(now, timeZone);
    const people = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.user.findMany({
        where: {
          organizationId,
          ...REACHABLE,
          role: { not: Role.SUPER_ADMIN },
          courseAssignments: { some: overdueWhere(organizationId, now, courseIds) },
          riskGroupReactionRuns: { none: { organizationId, group: 'OVERDUE_TRAINING', eventKey: marker } },
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: this.maxPeoplePerTask + 1,
      }),
    );
    run.more = people.length > this.maxPeoplePerTask;
    for (const { id: userId } of people.slice(0, this.maxPeoplePerTask)) {
      const target = await this.tenantPrisma.runInOrgContext(organizationId, (tx) => claim(tx, organizationId, userId, marker, courseIds, now));
      if (!target) continue;
      const outcome: MailOutcome = {};
      let thrown = false;
      try {
        await this.email.send(overdueDigestMail(target, timeZone, this.config.get<string>('FRONTEND_URL')), outcome);
      } catch {
        thrown = true;
      }
      const result: MailResult = outcome.result ?? { status: 'UNCERTAIN', code: 'RESULT_UNKNOWN' };
      if (!thrown && result.status === 'SENT') {
        run.sent += 1;
        continue;
      }
      run.failed += 1;
      if (thrown || (result.status === 'REJECTED' && TRANSIENT_REJECTIONS.has(result.code))) {
        await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
          tx.riskGroupReactionRun.deleteMany({ where: { organizationId, userId, group: 'OVERDUE_TRAINING', eventKey: marker } }),
        );
        throw new Error(`Przypomnienia o zaległych szkoleniach przerwane: poczta niedostępna (organizacja ${organizationId}, wysłano ${run.sent}).`);
      }
    }
    this.logger.log(`Przypomnienia administratora o zaległych szkoleniach (organizacja ${organizationId}): wysłano ${run.sent}, nieudane ${run.failed}.`);
    return run;
  }

  private enqueue(data: TaskData): Promise<void> {
    return this.jobs.enqueueDelayed(MANUAL_OVERDUE_TASK, data, { delayMs: 0, jobId: `${MANUAL_OVERDUE_TASK}-${randomUUID()}` });
  }

  private async timeZoneOf(organizationId: string): Promise<string> {
    const organization = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
    return safeTimeZone(organization?.timezone);
  }
}

const REACHABLE = { status: 'ACTIVE' as const, emailVerifiedAt: { not: null } };

/** Ta sama definicja co licznik „Po terminie” na stronie Szkolenia (`CourseAssignmentsService.overview`). */
const overdueWhere = (organizationId: string, now: Date, courseIds?: string[]): Prisma.CourseAssignmentWhereInput => ({
  organizationId,
  archivedAt: null,
  status: { not: AssignmentStatus.COMPLETED },
  dueDate: { lt: now },
  ...(courseIds ? { courseId: { in: courseIds } } : {}),
});

const markerKey = (now: Date, timeZone: string): string => `${OVERDUE_DIGEST_MARKER}${zonedDateKey(now, timeZone)}`;

/** Zajęcie dnia i dane maila w jednej transakcji; null = osoba w międzyczasie nadrobiła kurs, straciła dostęp albo dostała już maila. */
async function claim(
  tx: Prisma.TransactionClient,
  organizationId: string,
  userId: string,
  marker: string,
  courseIds: string[] | undefined,
  now: Date,
): Promise<{ email: string; firstName: string | null; courses: { title: string; dueDate: Date }[] } | null> {
  const user = await tx.user.findFirst({
    where: { organizationId, id: userId, ...REACHABLE, role: { not: Role.SUPER_ADMIN } },
    select: { email: true, firstName: true },
  });
  if (!user) return null;
  const rows = await tx.courseAssignment.findMany({
    where: { ...overdueWhere(organizationId, now), userId },
    select: { courseId: true, dueDate: true, course: { select: { title: true } } },
    orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
  });
  if (!rows.some((row) => !courseIds || courseIds.includes(row.courseId))) return null;
  const created = await tx.riskGroupReactionRun.createMany({
    data: [{ organizationId, userId, group: 'OVERDUE_TRAINING', eventKey: marker, createdAt: now }],
    skipDuplicates: true,
  });
  if (created.count === 0) return null;
  return { ...user, courses: rows.flatMap((row) => (row.dueDate ? [{ title: row.course.title, dueDate: row.dueDate }] : [])) };
}
