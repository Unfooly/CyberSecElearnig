import { describe, it, expect } from 'vitest';
import { delta, parsePeriod, sparkPoints, sparklineSegments, visibilityDelayNote } from './dashboard-format';

describe('visibilityDelayNote (D-239)', () => {
  it('godziny, minuty, brak opóźnienia - brak notki', () => {
    expect(visibilityDelayNote(60)).toBe('Dane z opóźnieniem do 1 h');
    expect(visibilityDelayNote(30)).toBe('Dane z opóźnieniem do 30 min');
    expect(visibilityDelayNote(0)).toBeNull();
  });
});

describe('parsePeriod (D-238)', () => {
  it('tylko 30/90/365; inne wartości i brak - 90', () => {
    expect(parsePeriod('30')).toBe(30);
    expect(parsePeriod(['365', '30'])).toBe(365);
    expect(parsePeriod('7')).toBe(90);
    expect(parsePeriod(undefined)).toBe(90);
    expect(parsePeriod('90abc')).toBe(90);
  });

  it('własny okres domyślny (pakiet dowodów, D-240: 365)', () => {
    expect(parsePeriod(undefined, 365)).toBe(365);
    expect(parsePeriod('7', 365)).toBe(365);
    expect(parsePeriod('30', 365)).toBe(30);
  });
});

describe('delta', () => {
  it('poprawa zależy od kierunku, który jest lepszy', () => {
    expect(delta(78, 69, 'pp', 'up')).toMatchObject({ text: '9 pp', direction: 'up', improved: true });
    expect(delta(5, 8, 'count', 'down')).toMatchObject({ text: '3', direction: 'down', improved: true });
    expect(delta(12.4, 6.2, 'pp', 'down')).toMatchObject({ text: '6,2 pp', direction: 'up', improved: false });
  });

  it('bez zmian i bez danych', () => {
    expect(delta(5, 5, 'min', 'down')).toMatchObject({ direction: 'flat', improved: null });
    expect(delta(null, 5, 'pp', 'up')).toBeNull();
    expect(delta(5, null, 'pp', 'up')).toBeNull();
  });

  it('zdanie dla czytnika ekranu', () => {
    expect(delta(10, 4, 'min', 'down')?.spoken).toBe('wzrost o 6 min względem poprzedniego okresu');
    expect(delta(40, 45, 'count', 'down', 'od początku okresu')?.spoken).toBe('spadek o 5 od początku okresu');
    expect(delta(40, 40, 'count', 'down', 'od początku okresu')?.spoken).toBe('bez zmian od początku okresu');
  });
});

describe('sparklineSegments', () => {
  it('null przerywa linię; same null-e - brak wykresu', () => {
    expect(sparklineSegments([1, 2, null, 3, 4], 64, 24)).toHaveLength(2);
    expect(sparklineSegments([null, null], 64, 24)).toEqual([]);
  });

  it('pojedyncza wartość między null-ami to odcinek jednopunktowy (kropka)', () => {
    const segments = sparklineSegments([1, 2, null, 5, null, 3, 4], 64, 24);
    expect(segments.map((segment) => segment.length)).toEqual([2, 1, 2]);
    expect(sparklineSegments([null, 5, null], 64, 24)).toEqual([[{ x: 32, y: 12 }]]);
  });

  it('płaska seria w połowie wysokości; wyższa wartość wyżej (mniejsze y)', () => {
    expect(sparkPoints(sparklineSegments([3, 3, 3], 64, 24)[0])).toContain(',12.0');
    const [[first, last]] = sparklineSegments([0, 10], 64, 24);
    expect(last.y).toBeLessThan(first.y);
  });
});
