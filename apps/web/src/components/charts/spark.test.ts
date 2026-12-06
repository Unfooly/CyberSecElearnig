import { describe, it, expect } from 'vitest';
import { isIsolated, sparkDomain } from './spark';

describe('sparkDomain', () => {
  it('same null-e - brak wykresu', () => {
    expect(sparkDomain([null, null])).toBeNull();
    expect(sparkDomain([])).toBeNull();
  });

  it('zakres danych z marginesem; null-e pomijane', () => {
    const [low, high] = sparkDomain([10, null, 20]) as [number, number];
    expect(low).toBeLessThan(10);
    expect(high).toBeGreaterThan(20);
  });

  it('płaska seria w środku zakresu', () => {
    const [low, high] = sparkDomain([3, 3, 3]) as [number, number];
    expect((low + high) / 2).toBe(3);
    expect(high - low).toBeGreaterThan(0);
  });
});

describe('isIsolated', () => {
  it('wartość między null-ami (i na krawędzi obok null-a) to kropka; w ciągu - nie', () => {
    const values = [5, null, 1, 2, null, 7];
    expect(values.map((_, index) => isIsolated(values, index))).toEqual([true, false, false, false, false, true]);
    expect(isIsolated([null, 4, null], 1)).toBe(true);
    expect(isIsolated([4], 0)).toBe(true);
  });
});
