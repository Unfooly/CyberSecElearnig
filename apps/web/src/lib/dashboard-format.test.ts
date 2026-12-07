import { describe, it, expect } from 'vitest';
import { delta, parsePeriod, visibilityDelayNote } from './dashboard-format';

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

  it('zmiana w minutach powyżej 90 min jak wartość kafelka: „X godz. Y min” (B-215)', () => {
    expect(delta(1438, 95, 'min', 'down')).toMatchObject({ text: '22 godz. 23 min', direction: 'up', improved: false });
    expect(delta(215, 95, 'min', 'down')?.text).toBe('2 godz.');
    expect(delta(130, 40, 'min', 'down')?.text).toBe('90 min');
    expect(delta(131, 40, 'min', 'down')?.spoken).toBe('wzrost o 1 godz. 31 min względem poprzedniego okresu');
  });

  it('zdanie dla czytnika ekranu', () => {
    expect(delta(10, 4, 'min', 'down')?.spoken).toBe('wzrost o 6 min względem poprzedniego okresu');
    expect(delta(40, 45, 'count', 'down', 'od początku okresu')?.spoken).toBe('spadek o 5 od początku okresu');
    expect(delta(40, 40, 'count', 'down', 'od początku okresu')?.spoken).toBe('bez zmian od początku okresu');
  });
});
