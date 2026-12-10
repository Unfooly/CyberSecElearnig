import { ForbiddenException } from '@nestjs/common';
import { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { PhishingConfigService } from '../phishing-config.service';
import { PhishingTemplatesService } from '../phishing-templates.service';
import { PhishingResultsService } from '../results/phishing-results.service';
import { PhishingCampaignsService } from './phishing-campaigns.service';
import { PhishingSendQueue } from './phishing-send-queue';

// Lista kampanii z wynikiem (D-293): odmowa dostępu z wyników blokuje listę ZANIM przeczytamy kampanie; awaria samych wyników
// (Redis, zapytanie agregujące) nie zabiera listy - kampanie wracają z pustym wynikiem.
describe('PhishingCampaignsService.list (D-293)', () => {
  const user = { userId: 'u1', organizationId: 'org-1', role: 'ORG_ADMIN', email: 'a@b.pl' } as unknown as AuthenticatedUser;
  const now = new Date('2026-12-10T12:00:00.000Z');
  const campaign = {
    id: 'c1',
    organizationId: 'org-1',
    name: 'Kampania',
    status: 'COMPLETED',
    audienceType: 'ALL',
    templateId: 't1',
    templateName: 'Szablon',
    subject: 'Temat',
    senderName: 'IT',
    senderAddress: null,
    windowStart: now,
    windowEnd: now,
    createdAt: now,
    cancelledAt: null,
    completedAt: now,
    createdByEmail: 'a@b.pl',
  };

  function setup(results: Partial<PhishingResultsService>) {
    const findMany = jest.fn().mockResolvedValue([campaign]);
    const tx = { phishingCampaign: { findMany }, phishingCampaignRecipient: { groupBy: jest.fn().mockResolvedValue([]) } };
    const tenantPrisma = { runInOrgContext: jest.fn((_org: string, fn: (t: unknown) => unknown) => fn(tx)) } as unknown as TenantPrismaService;
    const service = new PhishingCampaignsService(
      tenantPrisma,
      {} as PhishingTemplatesService,
      { senderDomain: () => 'symulacje.example.test' } as unknown as PhishingConfigService,
      {} as PhishingSendQueue,
      results as PhishingResultsService,
    );
    jest.spyOn(service as unknown as { statsFor: () => Promise<Map<string, unknown>> }, 'statsFor').mockResolvedValue(new Map());
    return { service, findMany };
  }

  it('odmowa dostępu (rola z bazy) - 403 bez odczytu kampanii', async () => {
    const { service, findMany } = setup({ campaignListResults: jest.fn().mockRejectedValue(new ForbiddenException()) });
    await expect(service.list(user, now)).rejects.toBeInstanceOf(ForbiddenException);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('awaria wyników - lista wraca, wynik każdej kampanii pusty (insufficientData, same null)', async () => {
    const { service } = setup({ campaignListResults: jest.fn().mockRejectedValue(new Error('redis down')) });
    const list = await service.list(user, now);
    expect(list.map((item) => item.id)).toEqual(['c1']);
    expect(list[0].results).toMatchObject({ insufficientData: true, delivered: null, clicked: null, submitted: null, reported: null });
  });
});
