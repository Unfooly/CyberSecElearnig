import { describe, expect, it } from 'vitest';
import { activityPageOf } from './gamification-types';
import { formatDayHeading, zonedDayKey } from './datetime';

describe('activityPageOf (D-307)', () => {
  it('przepuszcza poprawne pozycje, odrzuca nieznany typ, brak klucza i złą datę; kursor tylko jako tekst', () => {
    const good = { key: 'BADGE:1', type: 'BADGE', at: '2026-12-11T09:00:00.000Z', title: 'A', icon: null, thumbnail: null, courseId: null, xp: 50 };
    const page = activityPageOf({
      items: [good, { ...good, key: 'X:1', type: 'LEVEL_UP' }, { ...good, key: undefined }, { ...good, key: 'BADGE:2', at: 'wczoraj' }, null],
      nextCursor: 42,
    });
    expect(page).toEqual({ items: [good], nextCursor: null });
    expect(activityPageOf({ items: [], nextCursor: 'c' })).toEqual({ items: [], nextCursor: 'c' });
  });

  it('odpowiedź bez listy (błąd, inny kształt) - null', () => {
    expect(activityPageOf(null)).toBeNull();
    expect(activityPageOf([])).toBeNull();
    expect(activityPageOf({ items: 'x' })).toBeNull();
  });
});

describe('dni osi czasu w strefie (D-307)', () => {
  const now = new Date('2026-12-11T12:00:00.000Z');

  it('zonedDayKey liczy dzień w strefie, nie w UTC', () => {
    expect(zonedDayKey('2026-12-10T23:30:00.000Z')).toBe('2026-12-11');
    expect(zonedDayKey('2026-12-10T23:30:00.000Z', 'UTC')).toBe('2026-12-10');
  });

  it('formatDayHeading: Dziś, Wczoraj, data bez roku w tym roku, z rokiem wcześniej', () => {
    expect(formatDayHeading('2026-12-10T23:30:00.000Z', now)).toBe('Dziś');
    expect(formatDayHeading('2026-12-10T08:00:00.000Z', now)).toBe('Wczoraj');
    expect(formatDayHeading('2026-12-03T08:00:00.000Z', now)).toBe('3 grudnia');
    expect(formatDayHeading('2025-12-31T22:30:00.000Z', now)).toBe('31 grudnia 2025');
    // Sylwester 23:30 w Warszawie to już 1 stycznia - rok liczony w strefie.
    expect(formatDayHeading('2025-12-31T23:30:00.000Z', now)).toBe('1 stycznia');
  });

  it('„Wczoraj” po zmianie czasu na letni (doba 23 h) to poprzedni dzień kalendarzowy, nie now - 24 h', () => {
    // 30 marca 2026, 00:30 w Warszawie (CEST); zmiana czasu była 29 marca.
    const afterDst = new Date('2026-03-29T22:30:00.000Z');
    expect(formatDayHeading('2026-03-29T10:00:00.000Z', afterDst)).toBe('Wczoraj');
    expect(formatDayHeading('2026-03-28T10:00:00.000Z', afterDst)).toBe('28 marca');
  });
});
