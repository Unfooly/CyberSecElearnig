import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrganizationStatus, Prisma } from '@prisma/client';
import { EmailService } from '../../email/email.service';
import { MailOutcome, MailResult } from '../../email/interfaces/send-email-options.interface';
import { JobsService } from '../../jobs/jobs.service';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { safeTimeZone, zonedDayStart, zonedHour } from '../../common/zoned-day';

export const TRAINING_REMINDERS_JOB = 'training-reminders';
// Co godzinę (w 15. minucie); wysyłka tylko w godzinach pracy w strefie organizacji (SEND_HOURS).
export const TRAINING_REMINDERS_CRON = '15 * * * *';
const PAGE_SIZE = 200;
const SEND_HOURS = { from: 8, to: 18 } as const;
// Odrzucenia przejściowe: dostawca niedostępny albo limit - zajęcie zwalniamy (ponowienie w kolejnym biegu) i przerywamy cały bieg, żeby nie
// zużywać limitu i nie zapisywać w logach adresów kolejnych odbiorców. Pozostałe odrzucenia (trwałe 4xx) zostają zajęte - bez ponawiania.
export const TRANSIENT_REJECTIONS = new Set(['CONNECTION', 'HTTP_429', 'TEMPLATE_UNKNOWN']);

export type ReminderKind = 'DUE_SOON' | 'DUE_TOMORROW' | 'OVERDUE';

/**
 * Okna w DNIACH KALENDARZOWYCH strefy organizacji (termin z UI to koniec wybranego dnia - D-232), rozłączne:
 * - DUE_SOON: termin za 2-7 dni;
 * - DUE_TOMORROW: termin jutro;
 * - OVERDUE: termin minął wczoraj albo do 7 dni temu (jeden mail, pierwszego dnia po terminie; starsze zaległości widzi administrator).
 * Przedziały [od, do) jako momenty UTC.
 */
export function reminderWindows(now: Date, timeZone: string): { kind: ReminderKind; from: Date; to: Date }[] {
  const day = (offset: number) => zonedDayStart(now, timeZone, offset);
  return [
    { kind: 'DUE_TOMORROW', from: day(1), to: day(2) },
    { kind: 'DUE_SOON', from: day(2), to: day(8) },
    { kind: 'OVERDUE', from: day(-7), to: day(0) },
  ];
}

export interface TrainingRemindersResult {
  sent: number;
  failed: number;
  organizationsFailed: number;
  // Bieg przerwany przez przejściowe odrzucenie (dostawca niedostępny / limit).
  aborted: boolean;
}

interface OrganizationRunResult {
  sent: number;
  failed: number;
  aborted: boolean;
}

interface Candidate {
  id: string;
  dueDate: Date;
  title: string;
  durationMinutes: number;
  email: string;
  firstName: string | null;
}

/**
 * Przypomnienia o terminach szkoleń (D-233): mail do pracownika przed terminem i dzień po nim.
 * - Status „po terminie” NIE jest zapisywany w przypisaniu (pole `status` steruje odtwarzaczem: NOT_STARTED = nierozpoczęte) - po terminie
 *   to zawsze nieukończone z `dueDate` w przeszłości, liczone w miejscu użycia (dashboard, ryzyko, panel przypisań).
 * - Idempotentne i race-safe: wysyłkę zajmuje atomowo wiersz `assignment_reminders` (unikalne przypisanie + rodzaj + termin); powtórny
 *   bieg, retry i dwie instancje nie dublują maili. Kandydaci bez przypomnienia dla BIEŻĄCEGO terminu wybierani w SQL (NOT EXISTS), więc
 *   limit na bieg nie zagładza reszty (kolejne biegi biorą następnych).
 * - Bez furtek RLS: lista organizacji z globalnej `organizations` (id i strefa), reszta w kontekście danej organizacji (runInOrgContext).
 * - Tylko konta ACTIVE z potwierdzonym e-mailem, bez operatora platformy; organizacja może wyłączyć przypomnienia w ustawieniach.
 * `now` jest parametrem (testy z zamrożonym zegarem).
 */
@Injectable()
export class TrainingRemindersService implements OnModuleInit {
  private readonly logger = new Logger(TrainingRemindersService.name);
  // Najwyżej tyle maili na organizację i bieg (reszta w kolejnych biegach). Pole, nie stała - test ustawia mniejszą wartość.
  maxMailsPerOrganizationRun = 500;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.registerRecurring({ name: TRAINING_REMINDERS_JOB, cron: TRAINING_REMINDERS_CRON, handler: () => this.run() });
  }

  async run(now: Date = new Date()): Promise<TrainingRemindersResult> {
    const result: TrainingRemindersResult = { sent: 0, failed: 0, organizationsFailed: 0, aborted: false };
    let afterId: string | null = null;
    while (!result.aborted) {
      const page: { id: string; timezone: string }[] = await this.prisma.organization.findMany({
        where: { status: OrganizationStatus.ACTIVE, ...(afterId ? { id: { gt: afterId } } : {}) },
        select: { id: true, timezone: true },
        orderBy: { id: 'asc' },
        take: PAGE_SIZE,
      });
      if (page.length === 0) break;
      afterId = page[page.length - 1].id;
      for (const { id, timezone } of page) {
        try {
          const orgResult = await this.runForOrganization(id, now, timezone);
          result.sent += orgResult.sent;
          result.failed += orgResult.failed;
          if (orgResult.aborted) {
            result.aborted = true;
            break;
          }
        } catch (error) {
          result.organizationsFailed += 1;
          const code = (error as { code?: unknown }).code;
          this.logger.error(`Przypomnienia o szkoleniach nie powiodły się (organizacja ${id}): ${(error as Error).name}${typeof code === 'string' ? ` ${code}` : ''}`);
        }
      }
    }
    this.logger.log(
      `Przypomnienia o szkoleniach: wysłano ${result.sent}, nieudane ${result.failed}, organizacje z błędem ${result.organizationsFailed}${result.aborted ? ' (bieg przerwany: dostawca poczty niedostępny albo limit)' : ''}`,
    );
    return result;
  }

  async runForOrganization(organizationId: string, now: Date, timezone?: string | null): Promise<OrganizationRunResult> {
    const counts: OrganizationRunResult = { sent: 0, failed: 0, aborted: false };
    const timeZone = safeTimeZone(timezone);
    const hour = zonedHour(now, timeZone);
    if (hour < SEND_HOURS.from || hour >= SEND_HOURS.to) return counts;

    let budget = this.maxMailsPerOrganizationRun;
    for (const window of reminderWindows(now, timeZone)) {
      if (budget <= 0) break;
      const candidates = await this.candidates(organizationId, window, budget);
      if (candidates === null) return counts; // przypomnienia wyłączone w organizacji
      for (const candidate of candidates) {
        budget -= 1;
        const claimed = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
          tx.assignmentReminder.createMany({
            data: [{ organizationId, assignmentId: candidate.id, kind: window.kind, dueDate: candidate.dueDate }],
            skipDuplicates: true,
          }),
        );
        if (claimed.count === 0) continue; // zajęte przez równoległy bieg
        const outcome: MailOutcome = {};
        await this.email.send(this.mailFor(window.kind, candidate, timeZone), outcome);
        const result: MailResult = outcome.result ?? { status: 'UNCERTAIN', code: 'RESULT_UNKNOWN' };
        if (result.status === 'SENT') {
          counts.sent += 1;
          continue;
        }
        counts.failed += 1;
        if (result.status === 'REJECTED' && TRANSIENT_REJECTIONS.has(result.code)) {
          await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
            tx.assignmentReminder.deleteMany({ where: { organizationId, assignmentId: candidate.id, kind: window.kind, dueDate: candidate.dueDate } }),
          );
          counts.aborted = true;
          return counts;
        }
      }
    }
    return counts;
  }

  /**
   * Przypisania w oknie bez przypomnienia tego rodzaju dla BIEŻĄCEGO terminu (porównanie dwóch kolumn - stąd SQL), w kolejności terminu i id;
   * null = przypomnienia wyłączone. Zapytanie w kontekście organizacji: RLS obejmuje course_assignments, users i assignment_reminders.
   */
  private candidates(organizationId: string, window: { kind: ReminderKind; from: Date; to: Date }, limit: number): Promise<Candidate[] | null> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const settings = await tx.trainingReminderSettings.findUnique({ where: { organizationId }, select: { remindersEnabled: true } });
      if (settings && !settings.remindersEnabled) return null;
      return tx.$queryRaw<Candidate[]>(Prisma.sql`
        SELECT a."id", a."dueDate", c."title", c."durationMinutes", u."email", u."firstName"
        FROM "course_assignments" a
        JOIN "users" u ON u."id" = a."userId" AND u."organizationId" = a."organizationId"
        JOIN "courses" c ON c."id" = a."courseId"
        WHERE a."organizationId" = ${organizationId}
          AND a."archivedAt" IS NULL
          AND a."status" <> 'COMPLETED'
          AND a."dueDate" >= ${window.from} AND a."dueDate" < ${window.to}
          AND u."status" = 'ACTIVE'
          AND u."emailVerifiedAt" IS NOT NULL
          AND u."role" <> 'SUPER_ADMIN'
          AND NOT EXISTS (
            SELECT 1 FROM "assignment_reminders" r
            WHERE r."assignmentId" = a."id" AND r."kind" = ${window.kind} AND r."dueDate" = a."dueDate"
          )
        ORDER BY a."dueDate" ASC, a."id" ASC
        LIMIT ${limit}
      `);
    });
  }

  private mailFor(kind: ReminderKind, candidate: Candidate, timeZone: string) {
    return trainingReminderMail(kind, candidate, timeZone, this.config.get<string>('FRONTEND_URL'));
  }
}

/** Dzień terminu w strefie organizacji, np. „10 grudnia 2026” (termin z UI to koniec dnia - w UTC bywa dniem wcześniej). */
const formatDueDay = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat('pl-PL', { timeZone, day: 'numeric', month: 'long', year: 'numeric' }).format(date);

/** Link do listy szkoleń pracownika z FRONTEND_URL (bez końcowych ukośników). */
const coursesUrlFrom = (frontendUrlSetting: string | undefined) => `${(frontendUrlSetting ?? 'http://localhost:3000').replace(/\/+$/, '')}/courses`;

/**
 * Mail przypomnienia o terminie (szablon `training-reminder`) - przypomnienia D-233. Neutralna treść: kurs, termin, link do szkoleń - bez
 * wzmianki o symulacjach. Cotygodniowe przypomnienia reakcji „Zaległe szkolenia” idą zbiorczo: `overdueDigestMail` (D-248).
 */
export function trainingReminderMail(
  kind: ReminderKind,
  candidate: { email: string; firstName: string | null; title: string; durationMinutes: number; dueDate: Date },
  timeZone: string,
  frontendUrlSetting: string | undefined,
) {
  const due = formatDueDay(candidate.dueDate, timeZone);
  const subject = kind === 'OVERDUE' ? 'Minął termin szkolenia' : kind === 'DUE_TOMORROW' ? 'Jutro mija termin szkolenia' : 'Przypomnienie o terminie szkolenia';
  return {
    to: candidate.email,
    subject,
    templateName: 'training-reminder',
    templateData: {
      kind,
      courseTitle: candidate.title,
      durationMinutes: candidate.durationMinutes,
      dueDate: due,
      firstName: candidate.firstName,
      coursesUrl: coursesUrlFrom(frontendUrlSetting),
    },
  };
}

/**
 * Zbiorczy mail reakcji „Zaległe szkolenia” (D-248, szablon `training-overdue-digest`): kursy osoby z terminami (dzień w strefie
 * organizacji) i link do szkoleń; temat w liczbie pojedynczej albo mnogiej. Bez wzmianki o symulacjach.
 */
export function overdueDigestMail(
  target: { email: string; firstName: string | null; courses: { title: string; dueDate: Date }[] },
  timeZone: string,
  frontendUrlSetting: string | undefined,
) {
  return {
    to: target.email,
    subject: target.courses.length > 1 ? 'Minęły terminy szkoleń' : 'Minął termin szkolenia',
    templateName: 'training-overdue-digest',
    templateData: {
      firstName: target.firstName,
      courses: target.courses.map((course) => ({ title: course.title, dueDate: formatDueDay(course.dueDate, timeZone) })),
      coursesUrl: coursesUrlFrom(frontendUrlSetting),
    },
  };
}
