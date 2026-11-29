import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { OrganizationStatus } from '@prisma/client';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { RiskService, utcDay } from './risk.service';

export const RISK_SNAPSHOT_JOB = 'risk-score-snapshot';
// Codziennie o 01:30 UTC (po północy w Polsce, przed sprzątaniem organizacji o 03:00).
const RISK_SNAPSHOT_CRON = '30 1 * * *';
const PAGE_SIZE = 200;

export interface RiskSnapshotResult {
  saved: number;
  failed: number;
}

/**
 * Dzienny zapis wskaźnika ryzyka każdej organizacji ACTIVE (D-229) - źródło trendu na dashboardzie.
 * - Idempotentny: upsert po (organizationId, dzień UTC) - powtórka, retry albo dwie instancje dają ten sam jeden wiersz.
 * - Bez furtek RLS: lista organizacji z globalnej tabeli `organizations` (bez RLS, tylko identyfikatory), a wynik liczony i
 *   zapisywany w kontekście danej organizacji (runInOrgContext).
 * - Błąd jednej organizacji jest logowany (bez danych osobowych) i nie zatrzymuje pozostałych.
 * `now` jest parametrem (testy z zamrożonym zegarem).
 */
@Injectable()
export class RiskSnapshotService implements OnModuleInit {
  private readonly logger = new Logger(RiskSnapshotService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly risk: RiskService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.registerRecurring({ name: RISK_SNAPSHOT_JOB, cron: RISK_SNAPSHOT_CRON, handler: () => this.run() });
  }

  async run(now: Date = new Date()): Promise<RiskSnapshotResult> {
    const result: RiskSnapshotResult = { saved: 0, failed: 0 };
    const day = utcDay(now);
    let afterId: string | null = null;
    for (;;) {
      const page: { id: string }[] = await this.prisma.organization.findMany({
        where: { status: OrganizationStatus.ACTIVE, ...(afterId ? { id: { gt: afterId } } : {}) },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: PAGE_SIZE,
      });
      if (page.length === 0) break;
      afterId = page[page.length - 1].id;
      for (const { id } of page) {
        try {
          const score = await this.risk.organizationScore(id, now);
          const values = { score: score.score, trainingScore: score.trainingScore, phishingScore: score.phishingScore };
          await this.tenantPrisma.runInOrgContext(id, (tx) =>
            tx.riskScoreSnapshot.upsert({
              where: { organizationId_day: { organizationId: id, day } },
              create: { organizationId: id, day, ...values },
              update: values,
            }),
          );
          result.saved += 1;
        } catch (error) {
          result.failed += 1;
          // Nazwa i kod błędu (np. P2002) - bez treści komunikatu, która mogłaby zawierać dane.
          const code = (error as { code?: unknown }).code;
          this.logger.error(`Zapis wskaźnika ryzyka nie powiódł się (organizacja ${id}): ${(error as Error).name}${typeof code === 'string' ? ` ${code}` : ''}`);
        }
      }
    }
    this.logger.log(`Wskaźnik ryzyka: zapisano ${result.saved} organizacji, błędy ${result.failed}`);
    return result;
  }
}
