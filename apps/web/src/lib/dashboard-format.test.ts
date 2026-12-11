import { describe, it, expect } from 'vitest';
import { formatPercent, parsePeriod, visibilityDelayNote } from './dashboard-format';

describe('formatPercent (D-305)', () => {
  it('polski zapis przez Intl: przecinek, najwyżej jedno miejsce po przecinku, bez separatora tysięcy', () => {
    expect(formatPercent(24.1)).toBe('24,1%');
    expect(formatPercent(38)).toBe('38%');
    expect(formatPercent(12.46)).toBe('12,5%');
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(1000)).toBe('1000%');
  });
});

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
