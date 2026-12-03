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
import { TRANSIENT_REJECTIONS } from '../../courses/reminders/training-reminders.service';
import { resolveResultsCacheTtlMs } from '../../phishing/results/results-snapshot-cache';
import { MIN_GROUP_COUNT, riskGroupMembers, thresholdCount } from '../dashboard-insights';
import { INSIGHTS_TX_OPTIONS, loadGroupFacts } from '../insights.service';
import { loadReactionGates } from './reaction-gates';
import {
  CLICK_GROUPS,
  clickClaimsRetentionCutoff,
  gateAllows,
  handledByGroups,
  inReactionWindow,
  isReactionActive,
  latestClickedCampaign,
  REACTION_COURSE_DUE_DAYS,
  REACTION_GROUPS,
  ReactionCandidate,
  reactionCandidates,
  ReactionSetting,
  runKey,
  sameActiveSetting,
  withoutClaimed,
  workingReactionGroups,
} from './risk-group-reactions';

export const RISK_GROUP_REACTIONS_JOB = 'risk-group-reactions';
// Co godzinę (w 15. minucie); organizacja obsługiwana tylko w swoim oknie pon.-pt. 8-18 (inReactionWindow, D-248, jak D-233).
export const RISK_GROUP_REACTIONS_CRON = '15 * * * *';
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
  /** Usunięte stare zajęcia grup kliknięć (retencja 180 dni). */
  purged: number;
}

interface OrganizationRunResult {
  assigned: number;
  reminders: number;
  skipped: number;
  failed: number;
  deferred: boolean;
  aborted: boolean;
  /** Usunięte zajęcia grup kliknięć starsze niż okno historii kliknięć (retencja). */
  purged: number;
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
 * - Bramki (decyzja właściciela 2026-12-02): reakcje na kliknięcia tylko przy włączonych imiennych wynikach symulacji, zaległe - przy
 *   włączonych przypomnieniach; ustawienie i bramka sprawdzane ponownie w transakcji każdej osoby, przed zajęciem.
 * - Retencja: zajęcia grup kliknięć (klucz = id kampanii) starsze niż 180 dni są usuwane na początku biegu organizacji.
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
    const result: RiskGroupReactionsResult = {
      assigned: 0,
      reminders: 0,
      skipped: 0,
      failed: 0,
      organizationsFailed: 0,
      deferred: 0,
      aborted: false,
      purged: 0,
    };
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
          result.purged += orgResult.purged;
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
    const counts: OrganizationRunResult = { assigned: 0, reminders: 0, skipped: 0, failed: 0, deferred: false, aborted: false, purged: 0 };
    // Poza oknem organizacji (dzień roboczy, 8-18 w jej strefie) - nic, także retencja (wystarczy raz w oknie; job jest co godzinę).
    if (!inReactionWindow(now, safeTimeZone(timezone))) return counts;
    // Retencja zajęć grup kliknięć (klucz = id kampanii): starsze niż okno historii kliknięć - niezależnie od tego, czy reakcje są włączone.
    const purged = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.riskGroupReactionRun.deleteMany({
        where: { organizationId, group: { in: [...CLICK_GROUPS] }, createdAt: { lt: clickClaimsRetentionCutoff(now) } },
      }),
    );
    counts.purged = purged.count;
    const settings = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.riskGroupReactionSetting.findMany({ where: { organizationId, enabled: true }, select: { group: true, enabled: true, courseId: true, pathId: true } }),
    );
    const active = settings.filter(isReactionActive);
    if (active.length === 0) return counts; // nic włączonego - bez czytania danych organizacji

    const timeZone = safeTimeZone(timezone);
    const visibleUntil = new Date(now.getTime() - this.visibilityDelayMs);
    const planned = (group: RiskGroupReactionGroup): ReactionSetting | null => active.find((setting) => setting.group === group) ?? null;
    const courseOf = (group: RiskGroupReactionGroup) => planned(group)?.courseId ?? null;
    const pathId = planned('NEW_EMPLOYEES')?.pathId ?? null;

    const loaded = await this.tenantPrisma.runInOrgContext(
      organizationId,
      async (tx) => {
        const facts = await loadGroupFacts(tx, organizationId, now, visibleUntil);
        // Bramki w tej samej transakcji co fakty (decyzja właściciela 2026-12-02): kliknięcia - wyniki osobowe, zaległe - przypomnienia (D-233).
        const gates = await loadReactionGates(tx, organizationId);
        const groups = new Set(workingReactionGroups(active, gates));
        const overdue = groups.has('OVERDUE_TRAINING')
          ? await tx.courseAssignment.findMany({
              where: { organizationId, mandatory: true, archivedAt: null, status: { not: AssignmentStatus.COMPLETED }, dueDate: { lt: now } },
              select: { id: true, userId: true, dueDate: true },
              orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
            })
          : [];
        return { facts, groups, overdue: overdue.flatMap((row) => (row.dueDate ? [{ id: row.id, userId: row.userId, dueDate: row.dueDate }] : [])) };
      },
      INSIGHTS_TX_OPTIONS,
    );
    const activeGroups = loaded.groups;
    if (activeGroups.size === 0) return counts;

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
    // Zajęcia wszystkich grup (nie tylko włączonych): pierwsze kliknięcie pomija zdarzenia obsłużone jako powtórne (handledByGroups).
    const claimedRows = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.riskGroupReactionRun.findMany({
        where: { organizationId, userId: { in: userIds } },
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
            // Ustawienie i flaga wyników osobowych z chwili przypisania (mogły się zmienić w trakcie biegu) - inaczej bez zajęcia.
            if (!(await this.stillWorking(tx, organizationId, planned(group)))) return 'SKIPPED' as const;
            if (await this.handledElsewhere(tx, organizationId, group, candidate)) return 'SKIPPED' as const;
            if (!(await this.claim(tx, organizationId, group, candidate, now))) return 'TAKEN' as const;
            if (!(await this.isActiveMember(tx, organizationId, candidate.userId))) return 'SKIPPED' as const;
            // Aktywne przypisanie tego kursu (drugiego aktywnego model nie dopuszcza): nieukończone - bez zmian; ukończone PRZED tym
            // kliknięciem - archiwizacja jak przy „Rozpocznij od nowa” (D-069: historia, XP i certyfikaty zostają) i nowe przypisanie
            // (decyzja właściciela 2026-12-03, B-202 pkt 1, D-248). Ukończone po kliknięciu - kurs już „odrobiony”, bez ponownego przypisania.
            if (!(await this.archiveCompletedBeforeClick(tx, organizationId, courseId, candidate))) return 'SKIPPED' as const;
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
              if (!(await this.stillWorking(tx, organizationId, planned('NEW_EMPLOYEES')))) return 'SKIPPED' as const;
              if (!(await this.claim(tx, organizationId, 'NEW_EMPLOYEES', candidate, now))) return 'TAKEN' as const;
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
      await this.sendOverdueReminders(
        organizationId,
        withoutClaimed('OVERDUE_TRAINING', candidates.OVERDUE_TRAINING, claimed),
        budget,
        timeZone,
        counts,
        planned('OVERDUE_TRAINING'),
        now,
      );
    }
    return counts;
  }

  /**
   * Reakcja nadal działa w chwili wykonania (security review C3): ustawienie wczytane ponownie w transakcji osoby jest włączone z tym samym
   * celem co na początku biegu, a bramka organizacji je przepuszcza (flaga wyników osobowych pod FOR SHARE - jej wyłączenie zatrzymuje
   * reakcje na kliknięcia od razu, także w trakcie biegu). Inaczej osoba jest pomijana BEZ zajęcia.
   */
  private async stillWorking(tx: Prisma.TransactionClient, organizationId: string, planned: ReactionSetting | null): Promise<boolean> {
    if (!planned) return false;
    const current = await tx.riskGroupReactionSetting.findUnique({
      where: { organizationId_group: { organizationId, group: planned.group } },
      select: { group: true, enabled: true, courseId: true, pathId: true },
    });
    if (!sameActiveSetting(current, planned)) return false;
    const gates = await loadReactionGates(tx, organizationId, { lock: CLICK_GROUPS.has(planned.group) });
    return gateAllows(planned.group, gates);
  }

  /** To samo zdarzenie obsłużone już w innej grupie (pierwsze kliknięcie po powtórnym - handledByGroups) - sprawdzenie w transakcji. */
  private async handledElsewhere(
    tx: Prisma.TransactionClient,
    organizationId: string,
    group: RiskGroupReactionGroup,
    candidate: ReactionCandidate,
  ): Promise<boolean> {
    const others = handledByGroups(group).filter((handled) => handled !== group);
    if (others.length === 0) return false;
    const row = await tx.riskGroupReactionRun.findFirst({
      where: { organizationId, userId: candidate.userId, group: { in: others }, eventKey: candidate.eventKey },
      select: { id: true },
    });
    return row !== null;
  }

  /**
   * Cotygodniowe przypomnienie o zaległych szkoleniach: zajęcia wszystkich zaległych przypisań osoby w jednej transakcji, potem JEDEN mail
   * (neutralny szablon `training-overdue-digest`, D-248). Tylko konta ACTIVE z potwierdzonym e-mailem (jak przypomnienia D-233). Przejściowe
   * odrzucenie - zajęcia tej osoby zwolnione, bieg przerwany.
   */
  private async sendOverdueReminders(
    organizationId: string,
    candidates: ReactionCandidate[],
    budget: number,
    timeZone: string,
    counts: OrganizationRunResult,
    setting: ReactionSetting | null,
    now: Date,
  ): Promise<void> {
    // Zbiorczo (decyzja właściciela 2026-12-03, D-248): wszystkie zaległe przypisania osoby z tego biegu w jednym mailu; limit 4 przypomnień
    // liczony osobno dla każdego przypisania (klucz zdarzenia per przypisanie i tydzień). Budżet biegu liczy maile.
    const byUser = new Map<string, ReactionCandidate[]>();
    for (const candidate of candidates) byUser.set(candidate.userId, [...(byUser.get(candidate.userId) ?? []), candidate]);
    for (const [userId, userCandidates] of byUser) {
      if (budget <= 0) return;
      budget -= 1;
      const target = await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
        // Reakcja nadal włączona i przypomnienia organizacji nadal włączone - inaczej bez zajęcia.
        if (!(await this.stillWorking(tx, organizationId, setting))) return null;
        const user = await tx.user.findFirst({
          where: { organizationId, id: userId, status: 'ACTIVE', emailVerifiedAt: { not: null }, role: { not: Role.SUPER_ADMIN } },
          select: { email: true, firstName: true },
        });
        if (!user) return null;
        const rows = await tx.courseAssignment.findMany({
          where: {
            organizationId,
            userId,
            id: { in: userCandidates.map((candidate) => candidate.assignmentId as string) },
            archivedAt: null,
            status: { not: AssignmentStatus.COMPLETED },
            dueDate: { not: null },
          },
          select: { id: true, dueDate: true, course: { select: { title: true } } },
        });
        const stillOverdue = new Map(rows.map((row) => [row.id, row]));
        const claimed: { candidate: ReactionCandidate; title: string; dueDate: Date }[] = [];
        for (const candidate of userCandidates) {
          const row = stillOverdue.get(candidate.assignmentId as string);
          if (!row?.dueDate) continue;
          if (await this.claim(tx, organizationId, 'OVERDUE_TRAINING', candidate, now)) claimed.push({ candidate, title: row.course.title, dueDate: row.dueDate });
        }
        if (claimed.length === 0) return null;
        claimed.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime() || a.title.localeCompare(b.title));
        return { email: user.email, firstName: user.firstName, courses: claimed };
      });
      if (!target) {
        counts.skipped += 1;
        continue;
      }
      const outcome: MailOutcome = {};
      let thrown = false;
      try {
        await this.email.send(overdueDigestMail(target, timeZone, this.config.get<string>('FRONTEND_URL')), outcome);
      } catch (error) {
        // Wyjątek z wysyłki (np. błąd renderowania albo klienta) - jak przejściowe odrzucenie: zajęcie zwolnione, bieg przerwany.
        thrown = true;
        this.logger.error(`Wysyłka przypomnienia o zaległym szkoleniu rzuciła wyjątek (organizacja ${organizationId}): ${describeError(error)}`);
      }
      const result: MailResult = outcome.result ?? { status: 'UNCERTAIN', code: 'RESULT_UNKNOWN' };
      if (!thrown && result.status === 'SENT') {
        counts.reminders += 1;
        continue;
      }
      counts.failed += 1;
      if (thrown || (result.status === 'REJECTED' && TRANSIENT_REJECTIONS.has(result.code))) {
        await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
          tx.riskGroupReactionRun.deleteMany({
            where: { organizationId, userId, group: 'OVERDUE_TRAINING', eventKey: { in: target.courses.map((course) => course.candidate.eventKey) } },
          }),
        );
        counts.aborted = true;
        return;
      }
    }
  }

  /**
   * Mail do administratorów organizacji (REPEAT_CLICK): wyłącznie liczba osób i link do dashboardu; liczba po tym samym progu co karta
   * (1-2 => „mniej niż 3 osoby”, decyzja właściciela 2026-12-02). Wołany tylko po przypisaniach z reakcji na kliknięcie, a te idą wyłącznie
   * przy włączonych wynikach osobowych (sprawdzone w transakcji każdej osoby). `send()` nie rzuca - porażka z wyniku, w logu bez adresów.
   */
  private async notifyAdmins(organizationId: string, assigned: number): Promise<void> {
    const admins = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.user.findMany({
        where: { organizationId, role: Role.ORG_ADMIN, status: 'ACTIVE', emailVerifiedAt: { not: null } },
        select: { email: true },
      }),
    );
    const frontendUrl = (this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000').replace(/\/+$/, '');
    let failed = 0;
    for (const admin of admins) {
      const outcome: MailOutcome = {};
      const sent = await this.email.send(
        {
          to: admin.email,
          subject: 'Reakcja automatyczna: kurs dla grupy powtórnych kliknięć',
          templateName: 'risk-group-reaction-admin',
          templateData: { count: thresholdCount(assigned), minCount: MIN_GROUP_COUNT, dashboardUrl: `${frontendUrl}/dashboard` },
        },
        outcome,
      );
      if (!sent) failed += 1;
    }
    if (failed > 0) {
      this.logger.error(`Mail o reakcji automatycznej nie wysłany do ${failed} z ${admins.length} administratorów (organizacja ${organizationId}).`);
    }
  }

  /**
   * Czy można utworzyć przypisanie kursu z reakcji na kliknięcie (`candidate.eventKey` = id klikniętej kampanii): true, gdy osoba nie ma
   * aktywnego przypisania tego kursu albo ukończyła je PRZED pierwszym kliknięciem w tej kampanii - wtedy stare przypisanie jest archiwizowane
   * (warunkowo: `archivedAt: null`, równoległy restart pracownika nie da dwóch aktywnych). W transakcji osoby, pod blokadą przypisań.
   */
  private async archiveCompletedBeforeClick(
    tx: Prisma.TransactionClient,
    organizationId: string,
    courseId: string,
    candidate: ReactionCandidate,
  ): Promise<boolean> {
    const existing = await tx.courseAssignment.findFirst({
      where: { organizationId, userId: candidate.userId, courseId, archivedAt: null },
      select: { id: true, status: true, completedAt: true },
    });
    if (!existing) return true;
    if (existing.status !== AssignmentStatus.COMPLETED || !existing.completedAt) return false;
    const click = await tx.phishingCampaignRecipient.findFirst({
      where: { organizationId, campaignId: candidate.eventKey, userId: candidate.userId, clickedAt: { not: null } },
      orderBy: { clickedAt: 'asc' },
      select: { clickedAt: true },
    });
    if (!click?.clickedAt || existing.completedAt.getTime() >= click.clickedAt.getTime()) return false;
    const archived = await tx.courseAssignment.updateMany({
      where: { id: existing.id, organizationId, archivedAt: null },
      data: { archivedAt: new Date() },
    });
    return archived.count > 0;
  }

  /** Atomowe zajęcie (UNIQUE): false = to zdarzenie już obsłużono (inny bieg albo wcześniej). */
  // Data zajęcia = `now` biegu (nie zegar bazy): retencja zajęć kliknięć liczy się od tej samej osi czasu co okno kliknięć.
  private async claim(
    tx: Prisma.TransactionClient,
    organizationId: string,
    group: RiskGroupReactionGroup,
    candidate: ReactionCandidate,
    now: Date,
  ): Promise<boolean> {
    const created = await tx.riskGroupReactionRun.createMany({
      data: [{ organizationId, userId: candidate.userId, group, eventKey: candidate.eventKey, createdAt: now }],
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

/** Zbiorczy mail o zaległych szkoleniach (D-248): kursy z terminami w strefie organizacji, link do szkoleń. */
export function overdueDigestMail(
  target: { email: string; firstName: string | null; courses: { title: string; dueDate: Date }[] },
  timeZone: string,
  frontendUrlSetting: string | undefined,
) {
  const format = new Intl.DateTimeFormat('pl-PL', { timeZone, day: 'numeric', month: 'long', year: 'numeric' });
  const frontendUrl = (frontendUrlSetting ?? 'http://localhost:3000').replace(/\/+$/, '');
  return {
    to: target.email,
    subject: target.courses.length > 1 ? 'Minęły terminy szkoleń' : 'Minął termin szkolenia',
    templateName: 'training-overdue-digest',
    templateData: {
      firstName: target.firstName,
      courses: target.courses.map((course) => ({ title: course.title, dueDate: format.format(course.dueDate) })),
      coursesUrl: `${frontendUrl}/courses`,
    },
  };
}

function describeError(error: unknown): string {
  if (!error || typeof error !== 'object') return typeof error;
  const { name, code } = error as { name?: unknown; code?: unknown };
  return `${typeof name === 'string' ? name : 'Error'}${typeof code === 'string' ? ` ${code}` : ''}`;
}
