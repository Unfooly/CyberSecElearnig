import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AssignmentStatus, Prisma, Role, UserStatus } from '@prisma/client';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { resolveResultsCacheTtlMs } from '../phishing/results/results-snapshot-cache';
import { safeTimeZone } from '../common/zoned-day';
import { DAY_MS } from './dashboard-summary';
import { INSIGHTS_TX_OPTIONS } from './insights.service';
import {
  buildCompliance,
  buildLeague,
  campaignEvidence,
  complianceCoverage,
  EVIDENCE_COMPLETIONS_LIMIT,
  EVIDENCE_MIN_DELIVERED,
  leagueCompletions,
  CampaignCounts,
  managementCoverage,
  managementEvidenceRows,
  personName,
  quarterRange,
} from './dashboard-standing';
import { loadBoardPathStatus, managementFacts } from './board-path';
import { DashboardEvidenceDto, DashboardStandingDto, DEFAULT_EVIDENCE_PERIOD, EvidencePeriodDays, EvidencePath } from './dto/dashboard-standing.dto';

/** Osoby w zakresie kart B2: konta ACTIVE bez operatorów platformy. */
const scopeWhere = (organizationId: string): Prisma.UserWhereInput => ({ organizationId, status: UserStatus.ACTIVE, role: { not: Role.SUPER_ADMIN } });

/**
 * Karty dashboardu etapu B2 (D-240): liga działów, zgodność i audyt, pakiet dowodów. organizationId WYŁĄCZNIE z JWT (DashboardController);
 * każde zapytanie w runInOrgContext i z jawnym filtrem organizationId (tabela `organizations` - po `id`; katalog `badges` jest globalny,
 * czytany tylko przez relację z `user_badges` organizacji). Liczenie w dashboard-standing.ts.
 */
@Injectable()
export class StandingService {
  private readonly visibilityDelayMs: number;

  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    config: ConfigService,
  ) {
    this.visibilityDelayMs = resolveResultsCacheTtlMs(config);
  }

  async getStanding(organizationId: string, now: Date = new Date()): Promise<DashboardStandingDto> {
    return this.tenantPrisma.runInOrgContext(
      organizationId,
      async (tx) => {
        const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { timezone: true, leaderboardEnabled: true } });
        const timeZone = safeTimeZone(organization?.timezone);
        const quarter = quarterRange(now, timeZone);
        const inQuarter = { gte: quarter.from, lt: quarter.to };

        const [members, departments, completions, badges, mandatory] = await Promise.all([
          tx.user.findMany({ where: scopeWhere(organizationId), select: { id: true, departmentId: true } }),
          tx.department.findMany({ where: { organizationId }, select: { id: true, name: true } }),
          // Ukończenia w kwartale (także zarchiwizowane po powtórce - szkolenie zostało ukończone). Celowo BEZ wyniku (D-240). Zliczane w
          // bazie po osobie (B-227) - wiersz na osobę, nie na ukończenie.
          tx.courseAssignment.groupBy({
            by: ['userId'],
            where: { organizationId, status: AssignmentStatus.COMPLETED, completedAt: inQuarter },
            _count: { _all: true },
          }),
          // Do kafelków organizacji; osiągnięcia zależne od wyniku odfiltrowuje buildLeague (SCORE_BASED_ACHIEVEMENTS).
          tx.userBadge.findMany({
            where: { organizationId, unlockedAt: inQuarter, user: { role: { not: Role.SUPER_ADMIN } } },
            select: { badge: { select: { code: true, hidden: true, rank: true } } },
          }),
          // AKTYWNE przypisania obowiązkowe (D-069) - pokrycie szkoleniami wymaganymi.
          tx.courseAssignment.findMany({ where: { organizationId, mandatory: true, archivedAt: null }, select: { userId: true, status: true } }),
        ]);

        const board = await loadBoardPathStatus(tx, organizationId);

        return {
          timezone: timeZone,
          league: buildLeague({
            now,
            timeZone,
            enabled: organization?.leaderboardEnabled !== false,
            members,
            departments,
            completions: leagueCompletions(completions),
            badges: badges.map((row) => ({ code: row.badge.code, secret: row.badge.hidden || row.badge.rank === 'SECRET' })),
          }),
          compliance: buildCompliance(
            complianceCoverage(members.map((member) => member.id), mandatory),
            managementCoverage(board.boardPath, managementFacts(board)),
          ),
        };
      },
      INSIGHTS_TX_OPTIONS,
    );
  }

  /**
   * Pakiet dowodów (D-240): ukończenia szkoleń z okresu (imię i nazwisko, dział, kurs, data - te same dane, które admin widzi w statusie
   * pracowników), agregaty kampanii z okresu (od 3 dostarczonych, z opóźnieniem widoczności) i ścieżki (liczby). Bez wyników quizów (D-238).
   * Ukończenia to dowód historyczny: obejmują też konta nieaktywne (zaproszone) i przypisania zarchiwizowane po powtórce; bez operatorów
   * platformy (SUPER_ADMIN).
   */
  async getEvidence(organizationId: string, days: EvidencePeriodDays = DEFAULT_EVIDENCE_PERIOD, now: Date = new Date()): Promise<DashboardEvidenceDto> {
    const since = new Date(now.getTime() - days * DAY_MS);
    const visibleUntil = new Date(now.getTime() - this.visibilityDelayMs);
    return this.tenantPrisma.runInOrgContext(
      organizationId,
      async (tx) => {
        const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { name: true, timezone: true } });
        const completedWhere: Prisma.CourseAssignmentWhereInput = {
          organizationId,
          status: AssignmentStatus.COMPLETED,
          completedAt: { gte: since, lte: now },
          user: { role: { not: Role.SUPER_ADMIN } },
        };
        const [members, mandatory, completedTotal, completed, campaigns, paths, enrollments, certificates] = await Promise.all([
          tx.user.findMany({ where: scopeWhere(organizationId), select: { id: true } }),
          tx.courseAssignment.findMany({ where: { organizationId, mandatory: true, archivedAt: null }, select: { userId: true, status: true } }),
          tx.courseAssignment.count({ where: completedWhere }),
          tx.courseAssignment.findMany({
            where: completedWhere,
            select: {
              completedAt: true,
              course: { select: { title: true } },
              user: { select: { email: true, firstName: true, lastName: true, department: { select: { name: true } } } },
            },
            orderBy: [{ completedAt: 'desc' }, { id: 'asc' }],
            take: EVIDENCE_COMPLETIONS_LIMIT,
          }),
          // Kampanie, których okno wysyłki zaczęło się w okresie (anulowane też, jeśli coś wysłały - liczy się dostarczenie).
          tx.phishingCampaign.findMany({
            where: { organizationId, windowStart: { gte: since, lte: now } },
            select: { id: true, name: true, windowStart: true, windowEnd: true },
            orderBy: [{ windowStart: 'desc' }, { id: 'asc' }],
          }),
          tx.learningPath.findMany({ where: { organizationId }, select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
          tx.learningPathEnrollment.groupBy({ by: ['pathId'], where: { organizationId }, _count: { _all: true } }),
          tx.certificate.findMany({ where: { organizationId, invalidatedAt: null }, select: { enrollment: { select: { pathId: true } } } }),
        ]);

        // Ścieżka NIS2 dla zarządu (D-241): kierownictwo z numerem certyfikatu i datą ukończenia - stan na dziś, jak liczby ścieżek.
        const board = await loadBoardPathStatus(tx, organizationId);
        const counts = await this.campaignCounts(
          tx,
          organizationId,
          campaigns.map((campaign) => campaign.id),
          visibleUntil,
        );

        const enrolled = new Map(enrollments.map((row) => [row.pathId, row._count._all]));
        const valid = new Map<string, number>();
        for (const certificate of certificates) valid.set(certificate.enrollment.pathId, (valid.get(certificate.enrollment.pathId) ?? 0) + 1);
        const pathRows: EvidencePath[] = paths.map((path) => ({ pathId: path.id, name: path.name, enrolled: enrolled.get(path.id) ?? 0, certificatesValid: valid.get(path.id) ?? 0 }));

        return {
          organizationName: organization?.name ?? '',
          timezone: safeTimeZone(organization?.timezone),
          generatedAt: now.toISOString(),
          periodDays: days,
          from: since.toISOString(),
          visibilityDelayMinutes: Math.round(this.visibilityDelayMs / 60_000),
          coverage: complianceCoverage(members.map((member) => member.id), mandatory),
          completions: {
            rows: completed.map((row) => ({
              name: personName(row.user),
              departmentName: row.user.department?.name ?? null,
              courseTitle: row.course.title,
              completedAt: (row.completedAt ?? now).toISOString(),
            })),
            total: completedTotal,
            truncated: completedTotal > completed.length,
            limit: EVIDENCE_COMPLETIONS_LIMIT,
          },
          campaigns: {
            minDelivered: EVIDENCE_MIN_DELIVERED,
            rows: campaigns.flatMap((campaign) => {
              const row = campaignEvidence(campaign, counts.get(campaign.id) ?? { delivered: 0, clicked: 0, submitted: 0, reported: 0 });
              return row ? [row] : [];
            }),
          },
          paths: pathRows,
          management: { boardPath: board.boardPath, rows: managementEvidenceRows(board.members) },
        };
      },
      INSIGHTS_TX_OPTIONS,
    );
  }

  /**
   * Liczby kampanii policzone w bazie (groupBy po campaignId, bez pobierania wierszy odbiorców). Dostarczona = jak `isDelivered`
   * (results-aggregation): wysłana albo kliknięta / zgłoszona; kliknięcia, wpisane dane i zgłoszenia tylko sprzed `visibleUntil`
   * (opóźnienie widoczności jak wyniki kampanii). Wpisane dane liczone tylko wśród dostarczonych (jak `statsOf`).
   */
  private async campaignCounts(tx: Prisma.TransactionClient, organizationId: string, campaignIds: string[], visibleUntil: Date): Promise<Map<string, CampaignCounts>> {
    const result = new Map<string, CampaignCounts>();
    if (campaignIds.length === 0) return result;
    const visible = { not: null, lte: visibleUntil };
    const scope: Prisma.PhishingCampaignRecipientWhereInput = { organizationId, campaignId: { in: campaignIds } };
    const delivered: Prisma.PhishingCampaignRecipientWhereInput = { OR: [{ sentAt: { not: null } }, { clickedAt: visible }, { reportedAt: visible }] };
    const count = (where: Prisma.PhishingCampaignRecipientWhereInput) =>
      tx.phishingCampaignRecipient.groupBy({ by: ['campaignId'], where: { AND: [scope, where] }, _count: { _all: true } });
    const [deliveredRows, clickedRows, submittedRows, reportedRows] = await Promise.all([
      count(delivered),
      count({ clickedAt: visible }),
      count({ AND: [delivered, { submittedAt: visible }] }),
      count({ reportedAt: visible }),
    ]);
    const entry = (campaignId: string) => {
      const current = result.get(campaignId) ?? { delivered: 0, clicked: 0, submitted: 0, reported: 0 };
      result.set(campaignId, current);
      return current;
    };
    for (const row of deliveredRows) entry(row.campaignId).delivered = row._count._all;
    for (const row of clickedRows) entry(row.campaignId).clicked = row._count._all;
    for (const row of submittedRows) entry(row.campaignId).submitted = row._count._all;
    for (const row of reportedRows) entry(row.campaignId).reported = row._count._all;
    return result;
  }
}
