import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import DashboardPage from './page';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import type { DashboardInsights } from '@/lib/dashboard-insights-types';
import type { DashboardStanding } from '@/lib/dashboard-standing-types';

vi.mock('./_components/UsersComplianceTable', () => ({
  default: () => <div data-testid="users-compliance-table" />,
}));
vi.mock('./_components/RiskPeople', () => ({ default: () => <div data-testid="risk-people" /> }));
// jsdom nie liczy layoutu - ResponsiveContainer nic nie rysuje; asercje po tabelach sr-only.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return { ...actual, ResponsiveContainer: () => null };
});

vi.mock('next/headers', () => ({ cookies: vi.fn() }));

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    // redirect() w Next.js przerywa render wyjątkiem - odtwarzamy to w teście.
    throw new Error(`REDIRECT:${url}`);
  }),
  usePathname: () => '/dashboard',
  // Przycisk „Ustaw trudność symulacji” (D-242) odświeża stronę po zapisie.
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

function mockCookieValue(value: string | undefined) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (value === undefined ? undefined : { name: 'access_token', value }),
  } as unknown as ReturnType<typeof cookies>);
}

const nullSeries = { value: null, previous: null, series: [null, null] };
const summary: DashboardSummary = {
  periodDays: 90,
  people: 4,
  departmentsCount: 1,
  kpis: {
    mandatoryCompletion: { value: 50, previous: 25, series: [25, 50] },
    activeUsers: { value: 2, previous: 1, series: [1, 2], total: 4 },
    overdue: { value: 1, previous: 0, series: [0, 1], oldestDays: 3 },
    clickRate: { ...nullSeries, submitRate: null },
    reportRate: { ...nullSeries, target: 50 },
    medianReportMinutes: nullSeries,
  },
  trainingTrend: [{ month: '2026-11', completionRate: 50 }],
  phishingTrend: [{ month: '2026-11', clickRate: null, reportRate: null }],
  modules: [],
  hardestQuestion: null,
  recommendations: [{ kind: 'OVERDUE', priority: 2, value: 1, detailValue: 3 }],
};
const risk = {
  organization: { people: 4, score: 40, level: 'MEDIUM', trainingScore: 40, phishingScore: null, drivers: [], completionRate: 50, clickRate: null, reportRate: null },
  departments: [],
  recommendations: [],
  history: [],
  minDepartmentSize: 5,
  phishingWindowDays: 90,
};

const insights: DashboardInsights = {
  periodDays: 90,
  timezone: 'Europe/Warsaw',
  visibilityDelayMinutes: 60,
  riskGroups: {
    people: 4,
    minCount: 3,
    groups: [
      { kind: 'FIRST_CLICK', available: true, unavailableReason: null, count: 0 },
      { kind: 'REPEAT_CLICK', available: true, unavailableReason: null, count: 0 },
      { kind: 'OVERDUE_TRAINING', available: true, unavailableReason: null, count: null },
      { kind: 'NEW_EMPLOYEES', available: true, unavailableReason: null, count: 4 },
      { kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_BOARD_PATH', count: null },
    ],
  },
  calendar: { month: '2026-12', today: '2026-12-01', minCount: 3, days: [{ date: '2026-12-01', sent: null, scheduled: false }], nextCampaign: null },
  reports: { total: 0, realThreats: 0, awaitingReview: 0, recent: [] },
};

// Karty B2 (D-240): organizacja testowa - za mało działów do ligi, 2 z 4 osób z kompletem szkoleń obowiązkowych.
const standing: DashboardStanding = {
  timezone: 'Europe/Warsaw',
  league: {
    quarter: { label: 'Q4', year: 2026, from: '2026-09-30T22:00:00.000Z', to: '2026-12-31T23:00:00.000Z' },
    enabled: true,
    minDepartmentSize: 5,
    minDepartments: 2,
    departments: [],
    totals: { achievements: 1, easterEggs: 0, streaks: null },
  },
  compliance: {
    scopePeople: 4,
    covered: 2,
    rate: 50,
    norms: (['NIS2', 'RODO', 'ISO27001', 'DORA', 'INTERNAL'] as const).map((code) => ({ code, rate: 50 })),
    management: { boardPath: null, people: 0, completed: 0 },
  },
};

function api(overrides: Record<string, { ok: boolean; status: number; body?: unknown }> = {}) {
  const fetchMock = vi.fn().mockImplementation(async (url: string) => {
    const key = Object.keys(overrides).find((path) => url.includes(path));
    if (key) return { ok: overrides[key].ok, status: overrides[key].status, json: async () => overrides[key].body ?? {} };
    if (url.includes('/dashboard/summary')) return { ok: true, status: 200, json: async () => summary };
    if (url.includes('/dashboard/insights')) return { ok: true, status: 200, json: async () => insights };
    if (url.includes('/dashboard/standing')) return { ok: true, status: 200, json: async () => standing };
    if (url.includes('/dashboard/risk')) return { ok: true, status: 200, json: async () => risk };
    if (url.includes('/dashboard/departments')) return { ok: true, status: 200, json: async () => [{ departmentId: 'd1', departmentName: 'IT', completionRate: 80, mandatoryTotal: 5, mandatoryCompleted: 4 }] };
    return { ok: false, status: 404, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('DashboardPage (D-238)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(redirect).mockClear();
  });

  it('przekierowuje do /login, gdy brak cookie access_token', async () => {
    mockCookieValue(undefined);
    await expect(DashboardPage({})).rejects.toThrow('REDIRECT:/login');
  });

  it('okres z ?days= idzie do API; nieznana wartość - domyślne 90 dni', async () => {
    mockCookieValue('token');
    const fetchMock = api();
    render(await DashboardPage({ searchParams: { days: '30' } }));
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/dashboard/summary?days=30'))).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/dashboard/insights?days=30'))).toBe(true);
    expect(screen.getByRole('link', { name: '30 dni' })).toHaveAttribute('aria-current', 'page');

    fetchMock.mockClear();
    render(await DashboardPage({ searchParams: { days: '7' } }));
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/dashboard/summary?days=90'))).toBe(true);
  });

  it('403 z guarda organizacji PENDING => /onboarding', async () => {
    mockCookieValue('token');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) =>
        url.endsWith('/organization/me')
          ? { ok: true, status: 200, json: async () => ({ status: 'PENDING_DOMAIN_VERIFICATION' }) }
          : { ok: false, status: 403, json: async () => ({}) },
      ),
    );
    await expect(DashboardPage({})).rejects.toThrow('REDIRECT:/onboarding');
  });

  it('401 z API => /login', async () => {
    mockCookieValue('token');
    api({ '/dashboard/summary': { ok: false, status: 401 } });
    await expect(DashboardPage({})).rejects.toThrow('REDIRECT:/login');
  });

  it('awaria całego API - komunikat zamiast przekierowania', async () => {
    mockCookieValue('token');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    render(await DashboardPage({}));
    expect(screen.getByText(/nie udało się załadować danych dashboardu/i)).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('Przegląd (domyślna zakładka), organizacja z małą ilością danych: nagłówek, ryzyko, co zrobić, czeka, kafelki, działy, moduły, dowody', async () => {
    mockCookieValue('token');
    api();
    render(await DashboardPage({}));

    expect(screen.getByText(/4 osoby, 1 dział/)).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Widoki dashboardu' });
    expect(within(tabs).getByRole('link', { name: 'Przegląd' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: 'Działy i ludzie' })).toHaveAttribute('href', '/dashboard?widok=dzialy');

    const riskCard = screen.getByRole('region', { name: 'Ryzyko ludzkie' });
    expect(riskCard).toHaveTextContent('Do niskiego ryzyka brakuje 7 punktów.');
    expect(riskCard).toHaveTextContent('50% ukończyło');
    expect(riskCard).toHaveTextContent('Trend pokażemy po drugim pełnym miesiącu danych.');

    expect(screen.getByText('1 osoba ma zaległe szkolenie obowiązkowe')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zobacz zaległe' })).toHaveAttribute('href', '/dashboard?widok=dzialy#status-pracownikow');
    // Ścieżka NIS2 dla zarządu nie jest wskazana - luka konfiguracji w „Czeka na Ciebie”.
    expect(screen.getByRole('region', { name: 'Czeka na Ciebie' })).toHaveTextContent('Ścieżka NIS2 dla zarządu nie jest wskazana');

    const clicks = screen.getByRole('group', { name: 'Kliknięcia w symulacji' });
    expect(within(clicks).getByText('Pojawi się po kampanii, która dotrze do co najmniej 3 osób.')).toBeInTheDocument();
    const completion = screen.getByRole('group', { name: 'Ukończone szkolenia obowiązkowe' });
    expect(within(completion).getByText('50')).toBeInTheDocument();
    expect(within(completion).getByText(/wzrost o 25 pp/)).toBeInTheDocument();
    // Bez porównania - bez „brak porównania”.
    expect(screen.queryByText('brak porównania')).not.toBeInTheDocument();

    expect(screen.getByText(/Porównanie działów pojawi się/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Dowody dla audytora' })).toHaveTextContent('2 z 4 osób ma komplet obowiązkowych szkoleń (50%)');
    // Karty innych zakładek nie renderują się (i nie pobierają danych osobowych).
    expect(screen.queryByTestId('users-compliance-table')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Grupy ryzyka' })).not.toBeInTheDocument();
  });

  it('zakładki: ?widok= wybiera karty, okres zostaje w linkach', async () => {
    mockCookieValue('token');
    api();
    const { unmount } = render(await DashboardPage({ searchParams: { widok: 'dzialy', days: '30' } }));
    expect(screen.getByRole('link', { name: 'Działy i ludzie' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '12 mies.' })).toHaveAttribute('href', '/dashboard?widok=dzialy&days=365');
    expect(within(screen.getByRole('region', { name: 'Grupy ryzyka' })).getByText('mniej niż 3 osoby')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Liga działów' })).toHaveTextContent(/Liga pojawi się, gdy co najmniej 2 działy/);
    expect(screen.getByTestId('users-compliance-table')).toBeInTheDocument();
    expect(screen.getByTestId('risk-people')).toBeInTheDocument();
    // Pełny trend ryzyka z 12 miesięcy (D-280) - tu, nie na Przeglądzie.
    expect(screen.getByRole('region', { name: 'Trend ryzyka' })).toHaveTextContent('Teraz 40 na 100');
    unmount();

    render(await DashboardPage({ searchParams: { widok: 'symulacje' } }));
    expect(screen.getByRole('region', { name: /Symulacje · grudzień/ })).toHaveTextContent('Brak zaplanowanej kampanii.');
    expect(screen.getByText(/Wykres pojawi się po kampanii/)).toBeInTheDocument();
  });

  it('zakładki Szkolenia, Zgłoszenia i Dowody', async () => {
    mockCookieValue('token');
    api();
    let view = render(await DashboardPage({ searchParams: { widok: 'szkolenia' } }));
    expect(screen.getByText(/Statystyki modułów pojawią się/)).toBeInTheDocument();
    view.unmount();

    view = render(await DashboardPage({ searchParams: { widok: 'zgloszenia' } }));
    expect(screen.getByRole('region', { name: 'Zgłoszenia od zespołu' })).toHaveTextContent(/Brak zgłoszeń prawdziwych wiadomości w tym okresie/);
    view.unmount();

    render(await DashboardPage({ searchParams: { widok: 'dowody' } }));
    expect(screen.getByRole('region', { name: 'Zgodność i audyt' })).toHaveTextContent('Pasek: 50% osób (2 z 4)');
    expect(screen.getByRole('link', { name: 'Pobierz pakiet dowodów' })).toHaveAttribute('href', '/dashboard/evidence');
  });

  it('licznik zgłoszeń do oceny przy zakładce i „Oceń” w „Czeka na Ciebie”', async () => {
    mockCookieValue('token');
    api({
      '/dashboard/insights': {
        ok: true,
        status: 200,
        body: {
          ...insights,
          reports: {
            total: 5,
            realThreats: 0,
            awaitingReview: 3,
            recent: [
              { id: 'r1', subject: 'Weryfikacja konta', contentPurged: false, createdAt: '2026-12-05T10:00:00.000Z', status: 'TO_REVIEW' },
              { id: 'r2', subject: null, contentPurged: false, createdAt: '2026-12-04T10:00:00.000Z', status: 'TO_REVIEW' },
              { id: 'r3', subject: 'Faktura', contentPurged: false, createdAt: '2026-12-03T10:00:00.000Z', status: 'TO_REVIEW' },
            ],
          },
        },
      },
    });
    render(await DashboardPage({}));
    expect(screen.getByRole('link', { name: /Zgłoszenia 3 czekają na ocenę/ })).toBeInTheDocument();
    const waiting = screen.getByRole('region', { name: 'Czeka na Ciebie' });
    expect(within(waiting).getByRole('link', { name: 'Oceń zgłoszenie „Weryfikacja konta”' })).toHaveAttribute('href', '/reports/r1');
    expect(within(waiting).getByRole('link', { name: 'Oceń zgłoszenie (bez tematu)' })).toHaveAttribute('href', '/reports/r2');
    expect(within(waiting).queryByText(/Faktura/)).not.toBeInTheDocument();
    expect(within(waiting).getByRole('link', { name: 'Jeszcze 1 zgłoszenie do oceny' })).toHaveAttribute('href', '/dashboard?widok=zgloszenia');
  });

  it('awaria samego /dashboard/standing - karty z komunikatem, reszta działa', async () => {
    mockCookieValue('token');
    api({ '/dashboard/standing': { ok: false, status: 500 } });
    render(await DashboardPage({}));
    expect(screen.getByRole('region', { name: 'Dowody dla audytora' })).toHaveTextContent(/Nie udało się wczytać danych zgodności/);
    expect(screen.getByRole('region', { name: 'Ryzyko ludzkie' })).toBeInTheDocument();
  });

  it('awaria samego /dashboard/insights - karty z komunikatem, reszta działa', async () => {
    mockCookieValue('token');
    api({ '/dashboard/insights': { ok: false, status: 500 } });
    const { unmount } = render(await DashboardPage({ searchParams: { widok: 'dzialy' } }));
    expect(screen.getByText(/Nie udało się wczytać grup ryzyka/)).toBeInTheDocument();
    unmount();
    const view = render(await DashboardPage({ searchParams: { widok: 'symulacje' } }));
    expect(screen.getByText(/Nie udało się wczytać kalendarza symulacji/)).toBeInTheDocument();
    view.unmount();
    // Przegląd: „Czeka na Ciebie” bez fałszywego „Nic nie czeka” - komunikat, luka konfiguracji (z /standing) zostaje.
    render(await DashboardPage({}));
    const waiting = screen.getByRole('region', { name: 'Czeka na Ciebie' });
    expect(waiting).not.toHaveTextContent('Nic nie czeka');
    expect(waiting).toHaveTextContent('Nie udało się sprawdzić zgłoszeń do oceny.');
    expect(waiting).toHaveTextContent('Ścieżka NIS2 dla zarządu nie jest wskazana');
  });

  it('awaria samego /dashboard/summary nie zasłania wskaźnika ryzyka', async () => {
    mockCookieValue('token');
    api({ '/dashboard/summary': { ok: false, status: 500 } });
    render(await DashboardPage({}));
    expect(screen.getByRole('region', { name: /Ryzyko ludzkie/ })).toBeInTheDocument();
    expect(screen.getByText(/Nie udało się wczytać liczb dashboardu/)).toBeInTheDocument();
  });
});
