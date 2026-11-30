import { safeTimeZone, zonedDayStart, zonedHour } from './zoned-day';

describe('zoned-day', () => {
  it('północ w Warszawie zimą (UTC+1) i latem (UTC+2)', () => {
    expect(zonedDayStart(new Date('2030-01-15T12:00:00Z'), 'Europe/Warsaw').toISOString()).toBe('2030-01-14T23:00:00.000Z');
    expect(zonedDayStart(new Date('2030-06-15T12:00:00Z'), 'Europe/Warsaw').toISOString()).toBe('2030-06-14T22:00:00.000Z');
  });

  it('przesunięcie o dni przez zmianę czasu (koniec marca)', () => {
    // 2030-03-31 to dzień zmiany na czas letni w UE.
    expect(zonedDayStart(new Date('2030-03-30T12:00:00Z'), 'Europe/Warsaw', 1).toISOString()).toBe('2030-03-30T23:00:00.000Z');
    expect(zonedDayStart(new Date('2030-03-30T12:00:00Z'), 'Europe/Warsaw', 2).toISOString()).toBe('2030-03-31T22:00:00.000Z');
  });

  it('dzień lokalny różni się od UTC tuż po północy', () => {
    const justAfterMidnight = new Date('2030-06-14T22:30:00Z'); // 00:30 15.06 w Warszawie
    expect(zonedDayStart(justAfterMidnight, 'Europe/Warsaw').toISOString()).toBe('2030-06-14T22:00:00.000Z');
    expect(zonedHour(justAfterMidnight, 'Europe/Warsaw')).toBe(0);
  });

  it('niepoprawna strefa => Europe/Warsaw', () => {
    expect(safeTimeZone('Nie/Ma')).toBe('Europe/Warsaw');
    expect(safeTimeZone(null)).toBe('Europe/Warsaw');
    expect(safeTimeZone('Europe/London')).toBe('Europe/London');
  });
});
