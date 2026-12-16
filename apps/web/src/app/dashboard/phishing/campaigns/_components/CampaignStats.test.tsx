import { describe, expect, it } from 'vitest';
import type { Campaign, CampaignListResult } from '@/lib/phishing-types';
import { campaignTotals, rate, statusBreakdown } from './CampaignStats';

const result = (over: Partial<CampaignListResult>): CampaignListResult => ({
  minGroupSize: 3,
  dataAsOf: '2026-12-10T12:00:00.000Z',
  insufficientData: false,
  delivered: 0,
  clicked: 0,
  submitted: 0,
  reported: 0,
  clickRate: null,
  reportRate: null,
  ...over,
});

const campaign = (status: Campaign['status'], sent: number, results?: CampaignListResult): Campaign =>
  ({ id: `${status}-${sent}`, status, counts: { total: 10, pending: 0, sent, failed: 0, uncertain: 0 }, results }) as Campaign;

describe('campaignTotals i rate (D-333)', () => {
  it('sumy tylko z pokazanych wyników, liczniki trwających i zakończonych (bez „Nie wysłano”)', () => {
    const totals = campaignTotals([
      campaign('COMPLETED', 40, result({ delivered: 40, clicked: 7, submitted: 3, reported: 13 })),
      campaign('RUNNING', 12, result({ delivered: 12, clicked: 2, submitted: 0, reported: 1 })),
      campaign('COMPLETED', 0, result({ insufficientData: true, delivered: null, clicked: null, submitted: null, reported: null })),
    ]);
    expect(totals).toEqual({ running: 1, scheduled: 0, cancelled: 0, notSent: 1, completed: 1, delivered: 52, clicked: 9, submitted: 3, reported: 14 });
  });

  it('prywatność: wynik oznaczony przez API jako poniżej progu NIE trafia do sum, nawet gdy liczby nie są null; zaplanowana też nie', () => {
    const totals = campaignTotals([
      campaign('COMPLETED', 2, result({ insufficientData: true, delivered: 2, clicked: 1, submitted: 1, reported: 1 })),
      campaign('SCHEDULED', 0, result({ delivered: 5, clicked: 5, submitted: 5, reported: 5 })),
      campaign('COMPLETED', 10, result({ delivered: null, clicked: 4, submitted: 4, reported: 4 })),
    ]);
    expect(totals).toMatchObject({ delivered: 0, clicked: 0, submitted: 0, reported: 0 });
  });

  it('stany kampanii na karcie: bez zerowych, od czwartego razem; bez kampanii - „Brak kampanii” (D-353)', () => {
    expect(statusBreakdown(campaignTotals([campaign('COMPLETED', 5), campaign('COMPLETED', 6), campaign('COMPLETED', 0)]))).toBe('2 zakończone · 1 niewysłana');
    expect(
      statusBreakdown(campaignTotals([campaign('RUNNING', 1), campaign('SCHEDULED', 0), campaign('COMPLETED', 5), campaign('COMPLETED', 0), campaign('CANCELLED', 0)])),
    ).toBe('1 trwająca · 1 zaplanowana · 1 zakończona · 2 inne');
    expect(statusBreakdown(campaignTotals([]))).toBe('Brak kampanii');
  });

  it('rate: procent zaokrąglony z sum, null bez dostarczonych', () => {
    expect(rate(9, 52)).toBe('17%');
    expect(rate(0, 0)).toBeNull();
  });
});
