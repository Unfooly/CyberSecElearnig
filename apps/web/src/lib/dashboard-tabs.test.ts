import { describe, expect, it } from 'vitest';
import { dashboardHref, parseTab } from './dashboard-tabs';

describe('zakładki dashboardu', () => {
  it('parseTab: znane zakładki, reszta i brak - Przegląd', () => {
    expect(parseTab('symulacje')).toBe('symulacje');
    expect(parseTab(['dowody', 'x'])).toBe('dowody');
    expect(parseTab(undefined)).toBe('przeglad');
    expect(parseTab('constructor')).toBe('przeglad');
    expect(parseTab('../admin')).toBe('przeglad');
  });

  it('dashboardHref: zachowuje okres, pomija wartości domyślne, dokleja kotwicę', () => {
    expect(dashboardHref('przeglad', 90)).toBe('/dashboard');
    expect(dashboardHref('przeglad', 30)).toBe('/dashboard?days=30');
    expect(dashboardHref('dzialy', 365, '/dashboard', '#status-pracownikow')).toBe('/dashboard?widok=dzialy&days=365#status-pracownikow');
    expect(dashboardHref('zgloszenia', 90, '/dev/dashboard-harness')).toBe('/dev/dashboard-harness?widok=zgloszenia');
  });
});
