import { ConflictException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AssignmentStatus, OrganizationStatus, Prisma, RiskGroupReactionGroup, Role } from '@prisma/client';
import { EmailService } from '../../email/email.service';
import { MailOutcome, MailResult } from '../../email/interfaces/send-email-options.interface';
import { JobsService } from '../../jobs/jobs.service';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { safeTimeZone } from '../../common/zoned-day';
import { assignCourseToUsers, lockOrganizationAssignments } from '../../courses/assignments/course-assignments.service';
import { assignPathToUsers, pathDueDate } from '../../courses/paths/learning-paths.service';
import { TRANSIENT_REJECTIONS, trainingReminderMail } from '../../courses/reminders/training-reminders.service';
import { resolveResultsCacheTtlMs } from '../../phishing/results/results-snapshot-cache';
import { riskGroupMembers } from '../dashboard-insights';
import { INSIGHTS_TX_OPTIONS, loadGroupFacts } from '../insights.service';
import {
  isReactionActive,
  latestClickedCampaign,
  REACTION_COURSE_DUE_DAYS,
  REACTION_GROUPS,
  ReactionCandidate,
  reactionCandidates,
  runKey,
  withoutClaimed,
} from './risk-group-reactions';

export const RISK_GROUP_REACTIONS_JOB = 'risk-group-reactions';
// Raz dziennie o 7:15 UTC (8:15 zimą / 9:15 latem w Warszawie) - przypisania i przypomnienia w godzinach pracy.
export const RISK_GROUP_REACTIONS_CRON = '15 7 * * *';
const PAGE_SIZE = 200;
// Przypisanie ścieżki jednej osobie: do 20 kursów w jednej transakcji - dłużej niż domyślne 5 s.
const PATH_TX_OPTIONS = { maxWait: 5_000, timeout: 30_000 };

export interface RiskGroupReactionsResult {
  assigned: number;
  reminders: number;
  skipped: number;
  failed: number;
  organizationsFailed: number;
  /** Organizacje odłożone do kolejnego biegu (trwa inne przypisanie w organizacji). */
  deferred: number;
  /** Bieg przerwany przez przejściowe odrzucenie maila (dostawca niedostępny / limit). */
  aborted: boolean;
}

interface OrganizationRunResult {
  assigned: number;
  reminders: number;
  skipped: number;
  failed: number;
  deferred: boolean;
  aborted: boolean;
}

type Outcome = 'ASSIGNED' | 'SKIPPED' | 'TAKEN';

/**
 * Automatyczne reakcje na grupy ryzyka (D-244) - job dzienny `risk-group-reactions` (CLAUDE.md, „Zadania w tle”).
 * - Członkostwo: `riskGroupMembers` z tymi samymi faktami (`loadGroupFacts`) i tym samym opóźnieniem widoczności kliknięć co karta -
 *   nic nie reaguje na kliknięcie, którego administrator jeszcze nie widzi.
 * - Idempotentne i race-safe: zajęcie = wiersz `risk_group_reaction_runs` (UNIQUE organizacja + osoba + grupa + zdarzenie). Przypisanie
 *   kursu/ścieżki i zajęcie idą w JEDNEJ transakcji (błąd przypisania cofa zajęcie - kolejny bieg ponowi); przypisania pod
 *   `lockOrganizationAssignments` (gdy w organizacji trwa inne przypisanie - organizacja odłożona do kolejnego biegu). Przypomnienie: zajęcie,
 *   potem mail; przejściowe odrzucenie zwalnia zajęcie i przerywa bieg (jak przypomnienia D-233).
 * - Bez duplikatów: osoba z aktywnym (niezarchiwizowanym) przypisaniem tego kursu - pominięta (także ukończonym: drugiego aktywnego
 *   przypisania model nie dopuszcza); ścieżka raz na osobę (także gdy administrator przypisał ją wcześniej ręcznie).
 * - Bez furtek RLS: lista organizacji ACTIVE z globalnej `organizations` (id i strefa), reszta w runInOrgContext tej organizacji.
 * - Maile pracowników nie wspominają symulacji: przypisanie nie wysyła maila (jak przypisanie przez administratora), przypomnienie to
 *   neutralny szablon `training-reminder`. Mail do administratorów (REPEAT_CLICK) - wyłącznie liczba osób i link do dashboardu.
 * Błędy pojedynczych osób i organizacji są łapane i logowane bez danych osobowych. `now` jest parametrem (testy z zamrożonym zegarem).
 */
@Injectable()
export class RiskGroupReactionsService implements OnModuleInit {
  private readonly logger = new Logger(RiskGroupReactionsService.name);
  // Najwyżej tyle akcji (przypisań i maili) na organizację i bieg - reszta w kolejnych biegach. Pola, nie stałe - testy je zmieniają.
  maxActionsPerOrganizationRun = 500;
  visibilityDelayMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
    private readonly jobs: JobsService,
  ) {
    this.visibilityDelayMs = resolveResultsCacheTtlMs(config);
  }

  onModuleInit(): void {
    this.jobs.registerRecurring({ name: RISK_GROUP_REACTIONS_JOB, cron: RISK_GROUP_REACTIONS_CRON, handler: () => this.run() });
  }

  async run(now: Date = new Date()): Promise<RiskGroupReactionsResult> {
    const result: RiskGroupReactionsResult = { assigned: 0, reminders: 0, skipped: 0, failed: 0, organizationsFailed: 0, deferred: 0, aborted: false };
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
          result.assigned += orgResult.assigned;
          result.reminders += orgResult.reminders;
          result.skipped += orgResult.skipped;
          result.failed += orgResult.failed;
          if (orgResult.deferred) result.deferred += 1;
          if (orgResult.aborted) {
            result.aborted = true;
            break;
          }
        } catch (error) {
          result.organizationsFailed += 1;
          this.logger.error(`Reakcje automatyczne nie powiodły się (organizacja ${id}): ${describeError(error)}`);
        }
      }
    }
    if (result.assigned + result.reminders + result.failed + result.organizationsFailed + result.deferred > 0 || result.aborted) {
      this.logger.log(
        `Reakcje automatyczne: przypisania ${result.assigned}, przypomnienia ${result.reminders}, pominięte ${result.skipped}, nieudane ${result.failed}, ` +
          `organizacje z błędem ${result.organizationsFailed}, odłożone ${result.deferred}${result.aborted ? ' (bieg przerwany: dostawca poczty niedostępny albo limit)' : ''}`,
      );
    }
    return result;
  }

  async runForOrganization(organizationId: string, now: Date, timezone?: string | null): Promise<OrganizationRunResult> {
    const counts: OrganizationRunResult = { assigned: 0, reminders: 0, skipped: 0, failed: 0, deferred: false, aborted: false };
    const settings = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.riskGroupReactionSetting.findMany({ where: { organizationId, enabled: true }, select: { group: true, enabled: true, courseId: true, pathId: true } }),
    );
    const active = settings.filter(isReactionActive);
    if (active.length === 0) return counts; // nic włączonego - bez czytania danych organizacji

    const timeZone = safeTimeZone(timezone);
    const visibleUntil = new Date(now.getTime() - this.visibilityDelayMs);
    const activeGroups = new Set(active.map((setting) => setting.group));
    const courseOf = (group: RiskGroupReactionGroup) => active.find((setting) => setting.group === group)?.courseId ?? null;
    const pathId = active.find((setting) => setting.group === 'NEW_EMPLOYEES')?.pathId ?? null;

    const loaded = await this.tenantPrisma.runInOrgContext(
      organizationId,
      async (tx) => {
        const facts = await loadGroupFacts(tx, organizationId, now, visibleUntil);
        // Przypomnienia o zaległych tylko, gdy organizacja nie wyłączyła przypomnień (D-233; brak wiersza = włączone).
        const reminderSettings = activeGroups.has('OVERDUE_TRAINING')
          ? await tx.trainingReminderSettings.findUnique({ where: { organizationId }, select: { remindersEnabled: true } })
          : null;
        const remindersEnabled = reminderSettings?.remindersEnabled ?? true;
        const overdue =
          activeGroups.has('OVERDUE_TRAINING') && remindersEnabled
            ? await tx.courseAssignment.findMany({
                where: { organizationId, mandatory: true, archivedAt: null, status: { not: AssignmentStatus.COMPLETED }, dueDate: { lt: now } },
                select: { id: true, userId: true, dueDate: true },
                orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
              })
            : [];
        return { facts, overdue: overdue.flatMap((row) => (row.dueDate ? [{ id: row.id, userId: row.userId, dueDate: row.dueDate }] : [])), remindersEnabled };
      },
      INSIGHTS_TX_OPTIONS,
    );
    if (!loaded.remindersEnabled) activeGroups.delete('OVERDUE_TRAINING');

    const members = riskGroupMembers(loaded.facts, now, visibleUntil);
    const candidates = reactionCandidates({
      active: activeGroups,
      members,
      users: loaded.facts.users,
      latestClick: latestClickedCampaign(loaded.facts.clicks, now, visibleUntil),
      pathId,
      overdue: loaded.overdue,
      now,
      timeZone,
    });
    const userIds = [...new Set(REACTION_GROUPS.flatMap((group) => candidates[group].map((candidate) => candidate.userId)))];
    if (userIds.length === 0) return counts;
    const claimedRows = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.riskGroupReactionRun.findMany({
        where: { organizationId, userId: { in: userIds }, group: { in: [...activeGroups] } },
        select: { group: true, userId: true, eventKey: true },
      }),
    );
    const claimed = new Set(claimedRows.map((row) => runKey(row.group, row.userId, row.eventKey)));

    let budget = this.maxActionsPerOrganizationRun;
    for (const group of ['FIRST_CLICK', 'REPEAT_CLICK'] as const) {
      const courseId = courseOf(group);
      if (!courseId || !activeGroups.has(group) || counts.deferred) continue;
      const dueDate = pathDueDate(now, timeZone, REACTION_COURSE_DUE_DAYS);
      let assignedInGroup = 0;
      for (const candidate of withoutClaimed(group, candidates[group], claimed)) {
        if (budget <= 0) break;
        budget -= 1;
        const outcome = await this.guarded(counts, () =>
          this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
            await lockOrganizationAssignments(tx, organizationId);
            if (!(await this.claim(tx, organizationId, group, candidate))) return 'TAKEN' as const;
            if (!(await this.isActiveMember(tx, organizationId, candidate.userId))) return 'SKIPPED' as const;
            // Bez duplikatu: aktywne przypisanie tego kursu (nieukończone albo ukończone - drugiego aktywnego model nie dopuszcza).
            const existing = await tx.courseAssignment.findFirst({
              where: { organizationId, userId: candidate.userId, courseId, archivedAt: null },
              select: { id: true },
            });
            if (existing) return 'SKIPPED' as const;
            const created = await assignCourseToUsers(tx, organizationId, courseId, [candidate.userId], true, dueDate);
            return created.created > 0 ? ('ASSIGNED' as const) : ('SKIPPED' as const);
          }),
        );
        if (outcome === 'ASSIGNED') assignedInGroup += 1;
        if (outcome === 'DEFERRED') break;
      }
      counts.assigned += assignedInGroup;
      if (group === 'REPEAT_CLICK' && assignedInGroup > 0) await this.notifyAdmins(organizationId, assignedInGroup);
    }

    if (pathId && activeGroups.has('NEW_EMPLOYEES') && !counts.deferred) {
      for (const candidate of withoutClaimed('NEW_EMPLOYEES', candidates.NEW_EMPLOYEES, claimed)) {
        if (budget <= 0) break;
        budget -= 1;
        const outcome = await this.guarded(counts, () =>
          this.tenantPrisma.runInOrgContext(
            organizationId,
            async (tx) => {
              await lockOrganizationAssignments(tx, organizationId);
              if (!(await this.claim(tx, organizationId, 'NEW_EMPLOYEES', candidate))) return 'TAKEN' as const;
              if (!(await this.isActiveMember(tx, organizationId, candidate.userId))) return 'SKIPPED' as const;
              // Ścieżka raz na osobę: zapis ścieżki (np. przypisanej wcześniej ręcznie) - bez ponownego przypisania (nie unieważniamy certyfikatu).
              const enrolled = await tx.learningPathEnrollment.findFirst({
                where: { organizationId, userId: candidate.userId, pathId },
                select: { id: true },
              });
              if (enrolled) return 'SKIPPED' as const;
              await assignPathToUsers(tx, organizationId, pathId, async () => [candidate.userId], now);
              return 'ASSIGNED' as const;
            },
            PATH_TX_OPTIONS,
          ),
        );
        if (outcome === 'ASSIGNED') counts.assigned += 1;
        // Odłożone albo błąd (ścieżka zniknęła lub jest pusta - kolejne osoby skończyłyby tak samo) - reszta w następnym biegu.
        if (outcome === 'DEFERRED' || outcome === 'FAILED') break;
      }
    }

    // Przypomnienia nie biorą blokady przypisań - idą także, gdy przypisania organizacji zostały odłożone.
    if (activeGroups.has('OVERDUE_TRAINING')) {
      await this.sendOverdueReminders(organizationId, withoutClaimed('OVERDUE_TRAINING', candidates.OVERDUE_TRAINING, claimed), budget, timeZone, counts);
    }
    return counts;
  }

  /**
   * Cotygodniowe przypomnienie o zaległym szkoleniu: zajęcie w osobnej transakcji, potem mail (neutralny szablon `training-reminder`).
   * Tylko konta ACTIVE z potwierdzonym e-mailem (jak przypomnienia D-233). Przejściowe odrzucenie - zajęcie zwolnione, bieg przerwany.
   */
  private async sendOverdueReminders(
    organizationId: string,
    candidates: ReactionCandidate[],
    budget: number,
    timeZone: string,
    counts: OrganizationRunResult,
  ): Promise<void> {
    for (const candidate of candidates) {
      if (budget <= 0) return;
      budget -= 1;
      const assignmentId = candidate.assignmentId as string;
      const target = await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
        const row = await tx.courseAssignment.findFirst({
          where: { organizationId, id: assignmentId, archivedAt: null, status: { not: AssignmentStatus.COMPLETED }, dueDate: { not: null } },
          select: {
            dueDate: true,
            course: { select: { title: true, durationMinutes: true } },
            user: { select: { email: true, firstName: true, status: true, emailVerifiedAt: true, role: true } },
          },
        });
        if (!row || !row.dueDate || row.user.status !== 'ACTIVE' || row.user.emailVerifiedAt === null || row.user.role === Role.SUPER_ADMIN) return null;
        if (!(await this.claim(tx, organizationId, 'OVERDUE_TRAINING', candidate))) return null;
        return { email: row.user.email, firstName: row.user.firstName, title: row.course.title, durationMinutes: row.course.durationMinutes, dueDate: row.dueDate };
      });
      if (!target) {
        counts.skipped += 1;
        continue;
      }
      const outcome: MailOutcome = {};
      await this.email.send(trainingReminderMail('OVERDUE', target, timeZone, this.config.get<string>('FRONTEND_URL')), outcome);
      const result: MailResult = outcome.result ?? { status: 'UNCERTAIN', code: 'RESULT_UNKNOWN' };
      if (result.status === 'SENT') {
        counts.reminders += 1;
        continue;
      }
      counts.failed += 1;
      if (result.status === 'REJECTED' && TRANSIENT_REJECTIONS.has(result.code)) {
        await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
          tx.riskGroupReactionRun.deleteMany({
            where: { organizationId, userId: candidate.userId, group: 'OVERDUE_TRAINING', eventKey: candidate.eventKey },
          }),
        );
        counts.aborted = true;
        return;
      }
    }
  }

  /** Mail do administratorów organizacji (REPEAT_CLICK): wyłącznie liczba osób i link do dashboardu. Błąd wysyłki - tylko w logu. */
  private async notifyAdmins(organizationId: string, count: number): Promise<void> {
    const admins = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.user.findMany({
        where: { organizationId, role: Role.ORG_ADMIN, status: 'ACTIVE', emailVerifiedAt: { not: null } },
        select: { email: true },
      }),
    );
    const frontendUrl = (this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000').replace(/\/+$/, '');
    for (const admin of admins) {
      try {
        await this.email.send({
          to: admin.email,
          subject: 'Reakcja automatyczna: kurs dla grupy powtórnych kliknięć',
          templateName: 'risk-group-reaction-admin',
          templateData: { count, dashboardUrl: `${frontendUrl}/dashboard` },
        });
      } catch (error) {
        this.logger.error(`Błąd wysyłki maila o reakcji automatycznej (organizacja ${organizationId}): ${describeError(error)}`);
      }
    }
  }

  /** Atomowe zajęcie (UNIQUE): false = to zdarzenie już obsłużono (inny bieg albo wcześniej). */
  private async claim(tx: Prisma.TransactionClient, organizationId: string, group: RiskGroupReactionGroup, candidate: ReactionCandidate): Promise<boolean> {
    const created = await tx.riskGroupReactionRun.createMany({
      data: [{ organizationId, userId: candidate.userId, group, eventKey: candidate.eventKey }],
      skipDuplicates: true,
    });
    return created.count > 0;
  }

  /** Osoba nadal w organizacji, ACTIVE, nie operator platformy (stan z chwili przypisania, nie z chwili wczytania faktów). */
  private async isActiveMember(tx: Prisma.TransactionClient, organizationId: string, userId: string): Promise<boolean> {
    const user = await tx.user.findFirst({ where: { organizationId, id: userId, status: 'ACTIVE', role: { not: Role.SUPER_ADMIN } }, select: { id: true } });
    return user !== null;
  }

  /**
   * Jedna osoba: wynik albo 'FAILED' (błąd złapany i zalogowany bez danych osobowych - transakcja cofnięta razem z zajęciem). Konflikt
   * blokady organizacji (409 z `lockOrganizationAssignments`, przed zajęciem) - 'DEFERRED': organizacja odłożona do kolejnego biegu.
   */
  private async guarded(counts: OrganizationRunResult, action: () => Promise<Outcome>): Promise<Outcome | 'FAILED' | 'DEFERRED'> {
    try {
      const outcome = await action();
      if (outcome !== 'ASSIGNED') counts.skipped += 1;
      return outcome;
    } catch (error) {
      if (error instanceof ConflictException) {
        // W organizacji trwa inne przypisanie (administrator albo równoległy bieg) - reszta organizacji w kolejnym biegu, bez duplikatów.
        counts.deferred = true;
        return 'DEFERRED';
      }
      counts.failed += 1;
      this.logger.error(`Reakcja automatyczna dla osoby nie powiodła się: ${describeError(error)}`);
      return 'FAILED';
    }
  }
}

function describeError(error: unknown): string {
  const code = (error as { code?: unknown }).code;
  return `${(error as Error).name}${typeof code === 'string' ? ` ${code}` : ''}`;
}
