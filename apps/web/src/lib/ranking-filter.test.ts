import { describe, expect, it } from 'vitest';
import { leaderboardQuery, parseRankingFilter, rankingHref } from './ranking-filter';

describe('ranking-filter (D-346)', () => {
  it('czyta okres i dział z adresu; śmieci i powtórzone parametry - bez filtra', () => {
    expect(parseRankingFilter({ okres: 'tydzien', dzial: 'abc' })).toEqual({ period: 'week', departmentId: 'abc' });
    for (const params of [{}, { okres: 'rok', dzial: '' }, { okres: ['miesiac', 'tydzien'], dzial: ['a', 'b'] }, { dzial: 'x'.repeat(65) }]) {
      expect(parseRankingFilter(params)).toEqual({ period: 'all', departmentId: null });
    }
  });

  it('buduje adres strony i zapytanie do API; id działu jest kodowane', () => {
    expect(rankingHref({ period: 'all', departmentId: null })).toBe('/courses/ranking');
    expect(leaderboardQuery({ period: 'all', departmentId: null })).toBe('');
    expect(rankingHref({ period: 'month', departmentId: 'a&b' })).toBe('/courses/ranking?okres=miesiac&dzial=a%26b');
    expect(leaderboardQuery({ period: 'month', departmentId: 'a&b' })).toBe('?period=month&departmentId=a%26b');
  });
});
