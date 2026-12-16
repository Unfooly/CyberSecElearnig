import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AssignmentStatus, PhishingCampaignStatus, Prisma, Role } from '@prisma/client';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { PhishingResultsService } from '../phishing/results/phishing-results.service';
import { resolveResultsCacheTtlMs } from '../phishing/results/results-snapshot-cache';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { safeTimeZone, zonedMonthStart } from '../common/zoned-day';
import { DAY_MS } from './dashboard-summary';
import {
  buildCalendar,
  buildRiskGroups,
  CALENDAR_MONTHS_SPAN,
  calendarMonthOffset,
  calendarRange,
  CLICK_HISTORY_DAYS,
  COUNTABLE_GROUPS,
  GroupFacts,
  managementStatus,
  RECENT_REPORTS,
  recentReports,
  toRecentReport,
  WAITING_REPORTS,
  RISK_GROUP_ORDER,
  RISK_GROUP_PEOPLE_LIMIT,
  RISK_GROUPS_AUDIT_SCOPE,
  riskGroupMembers,
} from './dashboard-insights';
import { loadBoardPathStatus, managementFacts } from './board-path';
import { workingReactionGroups } from './reactions/risk-group-reactions';
import { loadReactionGates } from './reactions/reaction-gates';
import { DashboardInsightsDto, RiskGroupKind, RiskGroupPerson, RiskGroupsPeopleDto, SimulationCalendarDto } from './dto/dashboard-insights.dto';
import { DEFAULT_SUMMARY_PERIOD, SummaryPeriodDays } from './dto/dashboard-summary.dto';

/** Górny limit wierszy odbiorców w jednym odczycie (jak w podsumowaniu). */
const MAX_RECIPIENT_ROWS = 100_000;
/** Kilka odczytów w jednej transakcji (bez blokad) - dłuższy limit niż domyślne 5 s, jak podsumowanie. */
export const INSIGHTS_TX_OPTIONS = { maxWait: 5_000, timeout: 15_000 };

/**
 * Karty dashboardu etapu B1 (D-239): grupy ryzyka, kalendarz symulacji, zgłoszenia od zespołu. organizationId WYŁĄCZNIE z JWT
 * (DashboardController); każde zapytanie w runInOrgContext i z jawnym filtrem organizationId (tabela `organizations` - po `id`).
 * Kliknięcia i zgłoszenia z opóźnieniem widoczności RESULTS_CACHE_TTL_SECONDS (jak wyniki kampanii i widok kierownika).
 * Liczenie w dashboard-insights.ts.
 */
@Injectable()
export class InsightsService {
  private readonly visibilityDelayMs: number;

  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly phishingResults: PhishingResultsService,
    config: ConfigService,
  ) {
    this.visibilityDelayMs = resolveResultsCacheTtlMs(config);
  }

  async getInsights(organizationId: string, days: SummaryPeriodDays = DEFAULT_SUMMARY_PERIOD, now: Date = new Date()): Promise<DashboardInsightsDto> {
    const reportsSince = new Date(now.getTime() - days * DAY_MS);
    const visibleUntil = new Date(now.getTime() - this.visibilityDelayMs);
    return this.tenantPrisma.runInOrgContext(
      organizationId,
      async (tx) => {
        const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
        const timeZone = safeTimeZone(organization?.timezone);

        const facts = await this.loadGroupFacts(tx, organizationId, now, visibleUntil);
        const board = await loadBoardPathStatus(tx, organizationId);
        // Znacznik „auto” na karcie (D-244): grupy, w których reakcja faktycznie działa - włączona, z celem i przepuszczona przez bramkę
        // organizacji (kliknięcia - wyniki osobowe, zaległe - przypomnienia).
        const reactions = await tx.riskGroupReactionSetting.findMany({
          where: { organizationId, enabled: true },
          select: { group: true, enabled: true, courseId: true, pathId: true },
        });
        const reactionGates = reactions.length > 0 ? await loadReactionGates(tx, organizationId) : null;
        const calendar = await this.loadCalendar(tx, organizationId, { now, timeZone, visibleUntil, monthOffset: 0 });

        // Zgłoszenia z okresu i sprzed opóźnienia widoczności: liczby w bazie (wszystkie rodzaje), do listy tylko PRAWDZIWE - temat, czas,
        // status (symulacja z tematem i czasem wskazałaby odbiorcę małej kampanii; dział - zgłaszającego w małym dziale).
        const period = { organizationId, createdAt: { gte: reportsSince, lte: visibleUntil } };
        // „Czeka teraz” (D-280): bez okresu - nieocenione zgłoszenie sprzed 40 dni czeka tak samo przy okresie 30 dni. Opóźnienie
        // widoczności zostaje (to samo, co dla listy i liczb okresu).
        const toReview = { organizationId, kind: 'REAL' as const, status: { in: ['NEW' as const, 'IN_REVIEW' as const] }, createdAt: { lte: visibleUntil } };
        const threats = { ...period, kind: 'REAL' as const, status: 'THREAT' as const };
        const awaiting = { ...period, kind: 'REAL' as const, status: { in: ['NEW' as const, 'IN_REVIEW' as const] } };
        const newest = (where: Prisma.ThreatReportWhereInput & { organizationId: string }) =>
          tx.threatReport.findMany({
            where,
            select: { id: true, status: true, subject: true, contentPurgedAt: true, createdAt: true },
            orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
            take: RECENT_REPORTS,
          });
        const [total, realThreats, awaitingReview, latest, toReviewCount, toReviewOldest, latestToReview, latestThreats] = await Promise.all([
          tx.threatReport.count({ where: period }),
          tx.threatReport.count({ where: threats }),
          tx.threatReport.count({ where: awaiting }),
          newest({ ...period, kind: 'REAL' }),
          tx.threatReport.count({ where: toReview }),
          tx.threatReport.findMany({
            where: toReview,
            select: { id: true, status: true, subject: true, contentPurgedAt: true, createdAt: true },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: WAITING_REPORTS,
          }),
          // Filtry listy „Do oceny” i „Prawdziwe zagrożenia” (D-350).
          newest(awaiting),
          newest(threats),
        ]);

        return {
          periodDays: days,
          timezone: timeZone,
          visibilityDelayMinutes: Math.round(this.visibilityDelayMs / 60_000),
          riskGroups: buildRiskGroups(facts.users.length, facts, now, visibleUntil, managementFacts(board)),
          riskGroupReactions: reactionGates ? workingReactionGroups(reactions, reactionGates) : [],
          calendar,
          reports: {
            total,
            realThreats,
            awaitingReview,
            recent: recentReports(latest),
            recentToReview: recentReports(latestToReview),
            recentThreats: recentReports(latestThreats),
            toReviewNow: { count: toReviewCount, oldest: toReviewOldest.map(toRecentReport) },
          },
        };
      },
      INSIGHTS_TX_OPTIONS,
    );
  }

  /**
   * Kalendarz symulacji wskazanego miesiąca (D-350, strzałki na karcie): te same dane, progi i opóźnienie widoczności co w `getInsights`,
   * tylko inny miesiąc. Miesiąc dalej niż CALENDAR_MONTHS_SPAN od bieżącego (w strefie organizacji) = 400.
   */
  async getCalendar(organizationId: string, month: string, now: Date = new Date()): Promise<SimulationCalendarDto> {
    const visibleUntil = new Date(now.getTime() - this.visibilityDelayMs);
    return this.tenantPrisma.runInOrgContext(
      organizationId,
      async (tx) => {
        const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
        const timeZone = safeTimeZone(organization?.timezone);
        const monthOffset = calendarMonthOffset(month, now, timeZone);
        if (Math.abs(monthOffset) > CALENDAR_MONTHS_SPAN) throw new BadRequestException('Miesiąc poza zakresem kalendarza.');
        return this.loadCalendar(tx, organizationId, { now, timeZone, visibleUntil, monthOffset });
      },
      INSIGHTS_TX_OPTIONS,
    );
  }

  /** Kalendarz miesiąca (w transakcji wołającego, z jawnym filtrem organizationId). */
  private async loadCalendar(
    tx: Prisma.TransactionClient,
    organizationId: string,
    input: { now: Date; timeZone: string; visibleUntil: Date; monthOffset: number },
  ): Promise<SimulationCalendarDto> {
    const month = calendarRange(zonedMonthStart(input.now, input.timeZone, input.monthOffset), input.timeZone);
    const [sent, campaigns] = await Promise.all([
      tx.phishingCampaignRecipient.findMany({
        where: { organizationId, sentAt: { gte: month.from, lt: month.to } },
        select: { sentAt: true, clickedAt: true },
        orderBy: [{ sentAt: 'desc' }, { id: 'asc' }],
        take: MAX_RECIPIENT_ROWS,
      }),
      tx.phishingCampaign.findMany({
        where: { organizationId, status: { in: [PhishingCampaignStatus.SCHEDULED, PhishingCampaignStatus.RUNNING] } },
        select: { id: true, name: true, status: true, windowStart: true },
        orderBy: [{ windowStart: 'asc' }, { id: 'asc' }],
      }),
    ]);
    // Wszyscy odbiorcy aktywnych kampanii (dni zaplanowane, najbliższa kampania: działy i liczba osób). Kolejność deterministyczna
    // (najwcześniejsze wysyłki pierwsze) - przy przekroczeniu limitu obcinane są najpóźniejsze, nie przypadkowe wiersze.
    const recipients =
      campaigns.length === 0
        ? []
        : await tx.phishingCampaignRecipient.findMany({
            where: { organizationId, campaignId: { in: campaigns.map((campaign) => campaign.id) } },
            select: { campaignId: true, scheduledAt: true, sentAt: true, failedAt: true, departmentName: true },
            orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
            take: MAX_RECIPIENT_ROWS,
          });
    return buildCalendar({
      ...input,
      sent: sent.flatMap((message) => (message.sentAt ? [{ sentAt: message.sentAt, clickedAt: message.clickedAt }] : [])),
      campaigns,
      recipients,
    });
  }

  /**
   * Osoby w grupach ryzyka (D-239). Dane osobowe - tylko przez `readPersonalAudited`: ORG_ADMIN i status z bazy, włączone wyniki
   * osobowe, wpis w dzienniku (zakres RISK_GROUPS, liczba zwróconych pozycji); bez flagi 403 PERSONAL_RESULTS_DISABLED.
   * Członkowie grup - ta sama funkcja i to samo opóźnienie co liczby na karcie; najwyżej RISK_GROUP_PEOPLE_LIMIT osób na grupę.
   */
  async riskGroupPeople(user: AuthenticatedUser, now: Date = new Date()): Promise<RiskGroupsPeopleDto> {
    const organizationId = user.organizationId;
    const visibleUntil = new Date(now.getTime() - this.visibilityDelayMs);
    const totals = new Map<RiskGroupKind, number>();
    let kinds: RiskGroupKind[] = COUNTABLE_GROUPS;
    const rows = await this.phishingResults.readPersonalAudited(
      user,
      RISK_GROUPS_AUDIT_SCOPE,
      async (tx) => {
        const counted = riskGroupMembers(await this.loadGroupFacts(tx, organizationId, now, visibleUntil), now, visibleUntil);
        // Kierownictwo bez ścieżki NIS2 (D-241) - ta sama funkcja co liczba na karcie; lista tylko, gdy grupę da się policzyć.
        const board = managementStatus(managementFacts(await loadBoardPathStatus(tx, organizationId)));
        const members: Partial<Record<RiskGroupKind, Set<string>>> = { ...counted };
        if (board.unavailableReason === null) members.MANAGEMENT_NIS2 = board.pending;
        kinds = RISK_GROUP_ORDER.filter((kind) => members[kind] !== undefined);
        const ids = [...new Set(kinds.flatMap((kind) => [...(members[kind] ?? [])]))];
        const identities =
          ids.length === 0
            ? []
            : await tx.user.findMany({
                where: { organizationId, id: { in: ids } },
                select: { id: true, email: true, firstName: true, lastName: true, department: { select: { name: true } } },
              });
        const people = new Map(
          identities.map((identity): [string, RiskGroupPerson] => {
            const name = [identity.firstName, identity.lastName].filter(Boolean).join(' ');
            // Minimalizacja: e-mail tylko zamiast brakującego imienia i nazwiska (jak ranking osób, D-230).
            return [identity.id, { userId: identity.id, name: name || null, email: name ? null : identity.email, departmentName: identity.department?.name ?? null }];
          }),
        );
        return kinds.flatMap((kind) => {
          const list = [...(members[kind] ?? [])]
            .map((id) => people.get(id))
            .filter((person): person is RiskGroupPerson => person !== undefined)
            .sort((a, b) => (a.name ?? a.email ?? '').localeCompare(b.name ?? b.email ?? '', 'pl'));
          totals.set(kind, list.length);
          return list.slice(0, RISK_GROUP_PEOPLE_LIMIT).map((person) => ({ kind, person }));
        });
      },
      INSIGHTS_TX_OPTIONS,
    );
    return {
      groups: kinds.map((kind) => ({
        kind,
        total: totals.get(kind) ?? 0,
        people: rows.filter((row) => row.kind === kind).map((row) => row.person),
      })),
      limit: RISK_GROUP_PEOPLE_LIMIT,
    };
  }

  private loadGroupFacts(tx: Prisma.TransactionClient, organizationId: string, now: Date, visibleUntil: Date): Promise<GroupFacts> {
    return loadGroupFacts(tx, organizationId, now, visibleUntil);
  }
}

/**
 * Fakty do grup ryzyka: konta (bez operatorów platformy), kliknięcia z okna historii (sprzed opóźnienia), aktywne nieukończone obowiązkowe.
 * Wspólne dla karty, listy osób i reakcji automatycznych (D-244) - ta sama podstawa członkostwa w grupach. Działa w transakcji wołającego
 * (runInOrgContext organizacji), z jawnym filtrem organizationId.
 */
export async function loadGroupFacts(tx: Prisma.TransactionClient, organizationId: string, now: Date, visibleUntil: Date): Promise<GroupFacts> {
  const historySince = new Date(now.getTime() - CLICK_HISTORY_DAYS * DAY_MS);
  const [users, clicks, assignments] = await Promise.all([
    tx.user.findMany({ where: { organizationId, role: { not: Role.SUPER_ADMIN } }, select: { id: true, status: true, emailVerifiedAt: true, createdAt: true } }),
    // Wysyłka w oknie => kliknięcie też w oknie (kliknięcie jest po wysyłce), więc filtr po `clickedAt` obejmuje wszystkie potrzebne
    // wiersze; okno po dacie wysyłki liczy clickedCampaignsByUser. Kliknięcia po `visibleUntil` jeszcze nie są widoczne.
    tx.phishingCampaignRecipient.findMany({
      where: { organizationId, userId: { not: null }, clickedAt: { not: null, gte: historySince, lte: visibleUntil } },
      select: { userId: true, campaignId: true, sentAt: true, clickedAt: true, reportedAt: true },
      orderBy: [{ clickedAt: 'desc' }, { id: 'asc' }],
      take: MAX_RECIPIENT_ROWS,
    }),
    // Tylko AKTYWNE przypisania obowiązkowe (D-069), bez ukończonych - zaległość liczy riskGroupMembers.
    tx.courseAssignment.findMany({
      where: { organizationId, mandatory: true, archivedAt: null, status: { not: AssignmentStatus.COMPLETED } },
      select: { userId: true, status: true, dueDate: true },
    }),
  ]);
  return { users, clicks, assignments };
}
