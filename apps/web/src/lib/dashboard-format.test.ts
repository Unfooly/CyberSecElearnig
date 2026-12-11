import { describe, it, expect } from 'vitest';
import { parsePeriod, visibilityDelayNote } from './dashboard-format';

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
