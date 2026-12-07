// Zakładki dashboardu administratora (przebudowa 2026-12-07): widok w adresie `?widok=…`, okres `?days=…` wspólny dla wszystkich zakładek.
// Czyste funkcje - testy w dashboard-tabs.test.ts.
import { DEFAULT_PERIOD } from './dashboard-format';
import type { SummaryPeriodDays } from './dashboard-summary-types';

export const DASHBOARD_TABS = [
  { id: 'przeglad', label: 'Przegląd' },
  { id: 'szkolenia', label: 'Szkolenia' },
  { id: 'symulacje', label: 'Symulacje' },
  { id: 'dzialy', label: 'Działy i ludzie' },
  { id: 'zgloszenia', label: 'Zgłoszenia' },
  { id: 'dowody', label: 'Dowody dla audytora' },
] as const;

export type DashboardTab = (typeof DASHBOARD_TABS)[number]['id'];

export const DEFAULT_TAB: DashboardTab = 'przeglad';

/** `?widok=` z adresu: tylko znane zakładki, inne (i brak) - Przegląd. */
export function parseTab(raw: string | string[] | undefined): DashboardTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return DASHBOARD_TABS.some((tab) => tab.id === value) ? (value as DashboardTab) : DEFAULT_TAB;
}

/** Adres zakładki z zachowaniem okresu; wartości domyślne (Przegląd, 90 dni) pomijamy, żeby adres był krótki. */
export function dashboardHref(tab: DashboardTab, days: SummaryPeriodDays, basePath = '/dashboard', hash = ''): string {
  const params = new URLSearchParams();
  if (tab !== DEFAULT_TAB) params.set('widok', tab);
  if (days !== DEFAULT_PERIOD) params.set('days', String(days));
  const query = params.toString();
  return `${basePath}${query ? `?${query}` : ''}${hash}`;
}
