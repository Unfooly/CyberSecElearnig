import { ConflictException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AssignmentStatus, OrganizationStatus, Prisma, RiskGroupReactionGroup, Role } from '@prisma/client';
import { EmailService } from '../../email/email.service';
import { MailOutcome, MailResult } from '../../email/interfaces/send-email-options.interface';
import { JobsService } from '../../jobs/jobs.service';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { safeTimeZone, zonedHour } from '../../common/zoned-day';
import { assignCourseToUsers, lockOrganizationAssignments } from '../../courses/assignments/course-assignments.service';
import { assignPathToUsers, pathDueDate } from '../../courses/paths/learning-paths.service';
import { overdueDigestMail, TRANSIENT_REJECTIONS } from '../../courses/reminders/training-reminders.service';
import { resolveResultsCacheTtlMs } from '../../phishing/results/results-snapshot-cache';
import { MIN_GROUP_COUNT, riskGroupMembers, thresholdCount } from '../dashboard-insights';
import { INSIGHTS_TX_OPTIONS, loadGroupFacts } from '../insights.service';
import { loadReactionGates } from './reaction-gates';
import {
  ADMIN_MAIL_PENDING,
  CLICK_GROUPS,
  clickClaimsRetentionCutoff,
  gateAllows,
  handledByGroups,
  inReactionWindow,
  isReactionActive,
  latestClickedCampaign,
  planOverdueDigest,
  REACTION_COURSE_DUE_DAYS,
  REACTION_GROUPS,
  REACTION_HOURS,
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
/** Wycofanie transakcji zbiorczego maila osoby, gdy nie ma czego wysłać (znacznik dnia nie może zostać bez maila). */
class NothingToSendError extends Error {}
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
 * Automatyczne reakcje na grupy ryzyka (D-244) - job `risk-group-reactions` co godzinę, organizacja tylko w swoim oknie pon.-pt. 8-18
 * (D-248; CLAUDE.md, „Zadania w tle”).
 * - Członkostwo: `riskGroupMembers` z tymi samymi faktami (`loadGroupFacts`) i tym samym opóźnieniem widoczności kliknięć co karta -
 *   nic nie reaguje na kliknięcie, którego administrator jeszcze nie widzi.
 * - Idempotentne i race-safe: zajęcie = wiersz `risk_group_reaction_runs` (UNIQUE organizacja + osoba + grupa + zdarzenie). Przypisanie
 *   kursu/ścieżki i zajęcie idą w JEDNEJ transakcji (błąd przypisania cofa zajęcie - kolejny bieg ponowi); przypisania pod
 *   `lockOrganizationAssignments` (gdy w organizacji trwa inne przypisanie - organizacja odłożona do kolejnego biegu). Przypomnienie: zajęcie,
 *   potem mail; przejściowe odrzucenie zwalnia zajęcie i przerywa bieg (jak przypomnienia D-233).
 * - Bez duplikatów: osoba z aktywnym (niezarchiwizowanym) przypisaniem tego kursu - pominięta, chyba że ukończyła je PRZED kliknięciem
 *   (wtedy archiwizacja i nowe przypisanie, D-248; drugiego aktywnego model nie dopuszcza); ścieżka raz na osobę (także gdy administrator
 *   przypisał ją wcześniej ręcznie).
 * - Bez furtek RLS: lista organizacji ACTIVE z globalnej `organizations` (id i strefa), reszta w runInOrgContext tej organizacji.
 * - Maile pracowników nie wspominają symulacji: przypisanie nie wysyła maila (jak przypisanie przez administratora), przypomnienie to
 *   neutralny zbiorczy szablon `training-overdue-digest` (D-248). Mail do administratorów (REPEAT_CLICK) - wyłącznie liczba osób i link do dashboardu.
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
    const timeZone = safeTimeZone(timezone);
    if (!inReactionWindow(now, timeZone)) return counts;
    try {
      return await this.runReactions(organizationId, now, timeZone, counts);
    } finally {
      // Dzienny mail administratorów o powtórnych kliknięciach (ostatni bieg okna) - PO przypisaniach tego biegu (obejmuje też przypisania
      // z 17:15) i niezależnie od ustawień: znaczniki z dnia czekają na wysyłkę także, gdy reakcję wyłączono w trakcie dnia.
      await this.sendAdminDigest(organizationId, now, timeZone);
    }
  }

  private async runReactions(organizationId: string, now: Date, timeZone: string, counts: OrganizationRunResult): Promise<OrganizationRunResult> {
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
        select: { group: true, userId: true, eventKey: true, createdAt: true },
      }),
    );
    const claimed = new Set(claimedRows.map((row) => runKey(row.group, row.userId, row.eventKey)));
    // Wstępny filtr przypomnień w pamięci (ten sam plan co w transakcji osoby): osoby bez maila w tym biegu nie zużywają budżetu ani transakcji.
    const overdueRunsByUser = new Map<string, { eventKey: string; createdAt: Date }[]>();
    for (const row of claimedRows) {
      if (row.group === 'OVERDUE_TRAINING') overdueRunsByUser.set(row.userId, [...(overdueRunsByUser.get(row.userId) ?? []), row]);
    }
    const overdueByUser = new Map<string, { id: string; dueDate: Date }[]>();
    for (const row of loaded.overdue) overdueByUser.set(row.userId, [...(overdueByUser.get(row.userId) ?? []), row]);
    const mailedUsers = new Set(
      [...new Set(candidates.OVERDUE_TRAINING.map((candidate) => candidate.userId))].filter(
        (userId) => planOverdueDigest({ assignments: overdueByUser.get(userId) ?? [], runs: overdueRunsByUser.get(userId) ?? [], now, timeZone }) !== null,
      ),
    );
    const overdueToMail = candidates.OVERDUE_TRAINING.filter((candidate) => mailedUsers.has(candidate.userId));

    let budget = this.maxActionsPerOrganizationRun;
    for (const group of ['FIRST_CLICK', 'REPEAT_CLICK'] as const) {
      const courseId = courseOf(group);
      if (!courseId || !activeGroups.has(group) || counts.deferred) continue;
      const dueDate = pathDueDate(now, timeZone, REACTION_COURSE_DUE_DAYS);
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
            if (!(await this.archiveCompletedBeforeClick(tx, organizationId, courseId, candidate, now))) return 'SKIPPED' as const;
            // Źródło AUTO_CLICK (D-247): reakcja na kliknięcie w symulację.
            const created = await assignCourseToUsers(tx, organizationId, courseId, [candidate.userId], true, dueDate, 'AUTO_CLICK');
            if (created.created === 0) return 'SKIPPED' as const;
            // Powtórne kliknięcie: znacznik do dziennego maila administratorów (ta sama transakcja co przypisanie, D-248).
            if (group === 'REPEAT_CLICK') {
              await tx.riskGroupReactionRun.createMany({
                data: [{ organizationId, userId: candidate.userId, group, eventKey: `${ADMIN_MAIL_PENDING}${candidate.eventKey}`, createdAt: now }],
                skipDuplicates: true,
              });
            }
            return 'ASSIGNED' as const;
          }),
        );
        if (outcome === 'ASSIGNED') counts.assigned += 1;
        if (outcome === 'DEFERRED') break;
      }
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
              await assignPathToUsers(tx, organizationId, pathId, async () => [candidate.userId], now, 'AUTO_NEW_EMPLOYEES');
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
        overdueToMail,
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
   * Cotygodniowe przypomnienie o zaległych szkoleniach: znacznik maila osoby i zajęcia jej zaległych przypisań w jednej transakcji, potem
   * JEDEN mail (neutralny szablon `training-overdue-digest`, D-248). Tylko konta ACTIVE z potwierdzonym e-mailem (jak przypomnienia D-233).
   * Przejściowe odrzucenie - znacznik i zajęcia tej osoby zwolnione, bieg przerwany.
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
    // Jeden rytm na osobę (decyzja właściciela 2026-12-03, D-248): plan maila (`planOverdueDigest`) w transakcji osoby z jej zajęciami -
    // najpierw znacznik maila na dziś (UNIQUE: równoległy bieg tego dnia dostaje konflikt i nic nie wysyła), potem zajęcia przypisań.
    // Budżet biegu liczy maile.
    const byUser = new Map<string, ReactionCandidate[]>();
    for (const candidate of candidates) byUser.set(candidate.userId, [...(byUser.get(candidate.userId) ?? []), candidate]);
    for (const [userId, userCandidates] of byUser) {
      if (budget <= 0) return;
      budget -= 1;
      // NothingToSendError łapany POZA transakcją - wyjątek wycofuje ją razem ze znacznikiem dnia.
      const target = await this.tenantPrisma
        .runInOrgContext(organizationId, (tx) => this.claimOverdueDigest(tx, organizationId, userId, userCandidates, setting, now, timeZone))
        .catch((error: unknown) => {
          if (error instanceof NothingToSendError) return null;
          throw error;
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
            where: { organizationId, userId, group: 'OVERDUE_TRAINING', eventKey: { in: target.keys } },
          }),
        );
        counts.aborted = true;
        return;
      }
    }
  }

  /**
   * Transakcja zbiorczego maila osoby: plan (`planOverdueDigest`) z jej zajęciami, znacznik dnia, zajęcia przypisań. Null - nic do wysłania
   * (bez zajęć); NothingToSendError - znacznik zajęty, ale żadnego przypisania (wycofanie całej transakcji).
   */
  private async claimOverdueDigest(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
    userCandidates: ReactionCandidate[],
    setting: ReactionSetting | null,
    now: Date,
    timeZone: string,
  ): Promise<{ email: string; firstName: string | null; courses: { eventKey: string; title: string; dueDate: Date }[]; keys: string[] } | null> {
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
        dueDate: { lt: now },
      },
      select: { id: true, dueDate: true, course: { select: { title: true } } },
    });
    const runs = await tx.riskGroupReactionRun.findMany({
      where: { organizationId, userId, group: 'OVERDUE_TRAINING' },
      select: { eventKey: true, createdAt: true },
    });
    const overdue = rows.flatMap((row) => (row.dueDate ? [{ id: row.id, dueDate: row.dueDate, title: row.course.title }] : []));
    const plan = planOverdueDigest({ assignments: overdue, runs, now, timeZone });
    if (!plan) return null;
    const marker = { userId, eventKey: plan.markerKey };
    if (!(await this.claim(tx, organizationId, 'OVERDUE_TRAINING', marker, now))) return null;
    const byId = new Map(overdue.map((row) => [row.id, row]));
    const courses: { eventKey: string; title: string; dueDate: Date }[] = [];
    for (const item of plan.include) {
      const row = byId.get(item.assignmentId);
      if (row && (await this.claim(tx, organizationId, 'OVERDUE_TRAINING', { userId, eventKey: item.eventKey }, now))) {
        courses.push({ eventKey: item.eventKey, title: row.title, dueDate: row.dueDate });
      }
    }
    // Żadne przypisanie nie zajęte (równoległy bieg albo kolizja klucza) - wycofanie całej transakcji, także znacznika osoby: bez pustego maila.
    if (courses.length === 0) throw new NothingToSendError();
    return { email: user.email, firstName: user.firstName, courses, keys: [plan.markerKey, ...courses.map((course) => course.eventKey)] };
  }

  /**
   * Dzienny mail administratorów o przypisaniach z powtórnego kliknięcia (decyzja właściciela 2026-12-03, D-248): tylko w OSTATNIM biegu
   * okna (godzina 17 w strefie organizacji). Znaczniki `admin-mail-pending:` są wczytywane i usuwane w jednej transakcji; w mailu liczba
   * RÓŻNYCH osób; ponowienie zadania albo równoległy bieg nie usunie tych samych wierszy i nie dubluje maila. Mail najwyżej raz (at-most-once):
   * znaczniki usunięte przed wysyłką, awaria dostawcy w tej chwili gubi mail (w logu liczba nieudanych). Mail tylko przy włączonych imiennych
   * wynikach (D-244, bramka pod FOR SHARE) - przy wyłączonych znaczniki znikają bez maila. Brak biegu o 17 (awaria, przerwany bieg) -
   * znaczniki czekają do kolejnego dnia (liczba łączna).
   */
  private async sendAdminDigest(organizationId: string, now: Date, timeZone: string): Promise<void> {
    if (zonedHour(now, timeZone) !== REACTION_HOURS.to - 1) return;
    const pending = await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const gates = await loadReactionGates(tx, organizationId, { lock: true });
      const where = { organizationId, group: 'REPEAT_CLICK' as const, eventKey: { startsWith: ADMIN_MAIL_PENDING } };
      // Liczba OSÓB (jedna osoba może mieć znaczniki z kilku kampanii albo dni) - usuwane dokładnie te wczytane wiersze.
      const rows = await tx.riskGroupReactionRun.findMany({ where, select: { id: true, userId: true } });
      if (rows.length === 0) return 0;
      const removed = await tx.riskGroupReactionRun.deleteMany({ where: { ...where, id: { in: rows.map((row) => row.id) } } });
      // Równoległy bieg usunął część wierszy - mail wysyła ten, który usunął wszystkie wczytane (drugi wycofuje się bez maila).
      if (removed.count !== rows.length) throw new NothingToSendError();
      return gateAllows('REPEAT_CLICK', gates) ? new Set(rows.map((row) => row.userId)).size : 0;
    }).catch((error: unknown) => {
      if (error instanceof NothingToSendError) return 0;
      throw error;
    });
    if (pending > 0) await this.notifyAdmins(organizationId, pending);
  }

  /**
   * Mail do administratorów organizacji (REPEAT_CLICK): wyłącznie liczba osób i link do dashboardu; liczba po tym samym progu co karta
   * (1-2 => „mniej niż 3 osoby”, decyzja właściciela 2026-12-02). Wołany z `sendAdminDigest` raz dziennie, przy włączonych wynikach
   * osobowych. `send()` nie rzuca - porażka z wyniku, w logu bez adresów.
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
    now: Date,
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
    // Warunkowo (`archivedAt: null`): gdy pracownik równolegle zrobił „Rozpocznij od nowa”, nic nie archiwizujemy, a przypisanie z reakcji
    // zaostrza jego nowe, otwarte przypisanie (obowiązek, termin) - reakcja nie jest „zużyta” bez skutku (security review D-248).
    await tx.courseAssignment.updateMany({
      where: { id: existing.id, organizationId, archivedAt: null },
      data: { archivedAt: now },
    });
    return true;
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

function describeError(error: unknown): string {
  if (!error || typeof error !== 'object') return typeof error;
  const { name, code } = error as { name?: unknown; code?: unknown };
  return `${typeof name === 'string' ? name : 'Error'}${typeof code === 'string' ? ` ${code}` : ''}`;
}
