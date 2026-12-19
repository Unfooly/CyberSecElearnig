import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { PhishingTemplatesService } from './phishing-templates.service';
import { PhishingResultsService } from './results/phishing-results.service';

// Lista szablonów z użyciem (D-354): odmowa dostępu z wyników blokuje listę ZANIM cokolwiek przeczytamy; awaria samych wyników nie
// zabiera listy; każde zapytanie ma jawny warunek organizacji.
describe('PhishingTemplatesService.listWithUsage (D-354)', () => {
  const user = { userId: 'u1', organizationId: 'org-1', role: 'ORG_ADMIN', email: 'a@b.pl' } as unknown as AuthenticatedUser;
  const now = new Date('2026-12-16T12:00:00.000Z');
  const template = (id: string, organizationId: string | null, key: string | null, sourceTemplateId: string | null = null) => ({
    id,
    organizationId,
    key,
    name: id,
    subject: 'Temat',
    bodyHtml: '<p><a href="{{trackingLink}}">x</a></p>',
    lessonHtml: '<p>l</p>',
    senderName: 'Nadawca',
    senderLocalPart: 'nadawca',
    sourceTemplateId,
    createdAt: now,
    updatedAt: now,
  });

  function setup(results: Partial<PhishingResultsService>) {
    const templates = jest.fn().mockResolvedValue([template('g', null, 'faktura'), template('klon', 'org-1', null, 'g'), template('wlasny', 'org-1', null)]);
    const campaigns = jest.fn().mockResolvedValue([
      { id: 'c1', templateId: 'g' },
      { id: 'c2', templateId: 'g' },
      { id: 'c3', templateId: 'klon' },
    ]);
    const tx = { phishingTemplate: { findMany: templates }, phishingCampaign: { findMany: campaigns } };
    const runInOrgContext = jest.fn((_org: string, fn: (t: unknown) => unknown) => fn(tx));
    const service = new PhishingTemplatesService(
      { runInOrgContext } as unknown as TenantPrismaService,
      { get: () => 'symulacje.example.test' } as unknown as ConfigService,
      results as PhishingResultsService,
    );
    return { service, templates, campaigns, runInOrgContext };
  }

  const listResults = (entries: [string, { delivered: number | null; clicked: number | null }][]) =>
    jest.fn().mockResolvedValue({ dataAsOf: now, results: new Map(entries) });

  it('opis i użycie: globalny z klucza, klon po źródle, własny bez opisu; skuteczność tylko z widocznych wyników', async () => {
    const { service, templates, campaigns, runInOrgContext } = setup({
      campaignListResults: listResults([
        ['c1', { delivered: 10, clicked: 3 }],
        ['c2', { delivered: null, clicked: null }],
        ['c3', { delivered: null, clicked: null }],
      ]),
    });
    const list = await service.listWithUsage(user, now);
    expect(list.map(({ id, category, difficulty, usedCount, clickRate }) => ({ id, category, difficulty, usedCount, clickRate }))).toEqual([
      { id: 'g', category: 'Finanse / Rozliczenia', difficulty: 'MEDIUM', usedCount: 2, clickRate: 30 },
      { id: 'klon', category: 'Finanse / Rozliczenia', difficulty: 'MEDIUM', usedCount: 1, clickRate: null },
      { id: 'wlasny', category: null, difficulty: null, usedCount: 0, clickRate: null },
    ]);
    expect(list[0]).toMatchObject({ scope: 'GLOBAL', senderAddress: 'nadawca@symulacje.example.test' });
    // Izolacja: kontekst i jawny warunek organizacji z tokenu w obu zapytaniach.
    expect(runInOrgContext).toHaveBeenCalledWith('org-1', expect.any(Function));
    expect(templates.mock.calls[0][0].where).toEqual({ OR: [{ organizationId: null }, { organizationId: 'org-1' }] });
    expect(campaigns.mock.calls[0][0].where).toMatchObject({ organizationId: 'org-1' });
    expect(campaigns.mock.calls[0][0].select).toEqual({ id: true, templateId: true });
  });

  it('odmowa dostępu (rola z bazy) - 403 bez odczytu szablonów i kampanii', async () => {
    const { service, runInOrgContext } = setup({ campaignListResults: jest.fn().mockRejectedValue(new ForbiddenException()) });
    await expect(service.listWithUsage(user, now)).rejects.toBeInstanceOf(ForbiddenException);
    expect(runInOrgContext).not.toHaveBeenCalled();
  });

  it('awaria wyników - lista wraca z liczbą użyć, bez skuteczności', async () => {
    const { service } = setup({ campaignListResults: jest.fn().mockRejectedValue(new Error('redis down')) });
    const list = await service.listWithUsage(user, now);
    expect(list.map((item) => [item.id, item.usedCount, item.clickRate])).toEqual([
      ['g', 2, null],
      ['klon', 1, null],
      ['wlasny', 0, null],
    ]);
  });
});
