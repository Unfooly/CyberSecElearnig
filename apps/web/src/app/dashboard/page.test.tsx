import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import DashboardPage from './page';
import { INACTIVE_PANEL } from './_components/DashboardView';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import type { DashboardInsights } from '@/lib/dashboard-insights-types';
import type { DashboardStanding } from '@/lib/dashboard-standing-types';

vi.mock('./_components/UsersComplianceTable', () => ({
  default: () => <div data-testid="users-compliance-table" />,
}));
vi.mock('./_components/RiskPeople', () => ({
  default: () => <div data-testid="risk-people" />,
  RiskPeopleScope: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RiskPeopleLink: () => <div data-testid="risk-people" />,
  RiskPeopleResults: () => null,
}));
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
    overdue: { value: 1, previous: 0, series: [0, 1], oldestDays: 3, mandatory: { count: 1, people: 1, oldestDays: 3 } },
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

  it('pełna szerokość strony (prośba właściciela 2026-12-15, zastępuje kontener 1440 px z D-342), także przy awarii API', async () => {
    mockCookieValue('token');
    api();
    const { container, unmount } = render(await DashboardPage({}));
    expect(container.querySelector('main')).toHaveClass('w-full', 'max-w-none');
    expect(container.querySelector('main')?.className).not.toMatch(/mx-auto|1440/);
    unmount();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    const failed = render(await DashboardPage({}));
    expect(failed.getByRole('alert')).toHaveTextContent(/nie udało się załadować danych dashboardu/i);
    expect(failed.container.querySelector('main')).toHaveClass('max-w-none');
  });

  it('wydruk (raport dla zarządu): tła kart drukują się (print-color-adjust na całej siatce - dziedziczone)', async () => {
    mockCookieValue('token');
    api();
    render(await DashboardPage({}));
    const grid = screen.getByRole('region', { name: /Ryzyko ludzkie/ }).closest('[class*="print-color-adjust"]');
    expect(grid?.className).toContain('[print-color-adjust:exact]');
    expect(grid).toContainElement(screen.getByRole('region', { name: 'Status wymogów regulacyjnych' }));
  });

  it('zakładki (D-314): na ekranie tylko aktywna, na wydruku wszystkie; okres i CTA zależne od zakładki', async () => {
    mockCookieValue('token');
    api();
    const { container, unmount } = render(await DashboardPage({}));
    const panels = () => [...container.querySelectorAll('[data-tab-panel]')].map((panel) => [panel.getAttribute('data-tab-panel'), panel.className.includes(INACTIVE_PANEL)]);
    // Nieaktywne NIE przez display:none - wykresy muszą mieć szerokość, żeby wydrukować się w raporcie (review D-314).
    expect(INACTIVE_PANEL).not.toMatch(/(?:^|\s)hidden(?:\s|$)/);
    expect(INACTIVE_PANEL).toContain('invisible');
    expect(panels()).toEqual([
      ['przeglad', false],
      ['aktywnosc', true],
      ['zgodnosc', true],
    ]);
    const tabs = within(screen.getByRole('navigation', { name: 'Widok dashboardu' }));
    expect(tabs.getByRole('link', { name: 'Przegląd' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: 'Zgodność i audyt' })).toHaveAttribute('href', '/dashboard?tab=zgodnosc&days=90');
    expect(screen.getByRole('button', { name: 'Raport dla zarządu' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '30 dni' })).toHaveAttribute('href', '/dashboard?days=30');
    expect(screen.getByRole('link', { name: 'Zobacz zaległe' })).toHaveAttribute('href', '/dashboard?tab=zgodnosc&days=90#status-pracownikow');
    unmount();

    render(await DashboardPage({ searchParams: { tab: 'zgodnosc', days: '30' } }));
    expect(screen.getByRole('link', { name: 'Zgodność i audyt' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Pobierz pakiet dowodów' })).toHaveAttribute('href', '/dashboard/evidence?days=30');
    expect(screen.queryByRole('button', { name: 'Raport dla zarządu' })).toBeNull();
    expect(screen.getByRole('link', { name: '90 dni' })).toHaveAttribute('href', '/dashboard?tab=zgodnosc&days=90');
    // D-343: przełącznik segmentowy - aktywny okres biały z wyraźną ramką na szarym torze, bez fioletu; nieaktywny bez ramki.
    const activePeriod = screen.getByRole('link', { name: '30 dni' });
    expect(activePeriod).toHaveAttribute('aria-current', 'page');
    expect(activePeriod).toHaveClass('bg-surface', 'border-border-strong', 'font-semibold');
    expect(activePeriod.className).not.toMatch(/accent-soft|text-accent/);
    expect(screen.getByRole('link', { name: '90 dni' })).toHaveClass('border-transparent');
    expect(screen.getByRole('navigation', { name: 'Okres danych' })).toHaveClass('bg-hover');
    // Panel materiałów audytowych: tylko to, co platforma generuje.
    const materials = within(screen.getByRole('region', { name: 'Materiały i raporty audytowe' }));
    expect(materials.getByRole('link', { name: 'Pobierz PDF: pakiet dowodów szkoleń' })).toHaveAttribute('href', '/dashboard/evidence?days=30');
    expect(materials.getByRole('button', { name: 'Pobierz CSV: raport organizacji' })).toBeInTheDocument();
    expect(materials.getByRole('button', { name: 'Pobierz PDF: raport dla zarządu' })).toBeInTheDocument();
    // D-349: CSV tylko w karcie materiałów, nie drugi raz w nagłówku.
    expect(screen.queryByRole('button', { name: 'Eksport CSV' })).toBeNull();
  });

  it('nieznana zakładka w adresie - przegląd', async () => {
    mockCookieValue('token');
    api();
    render(await DashboardPage({ searchParams: { tab: 'cokolwiek' } }));
    expect(screen.getByRole('link', { name: 'Przegląd' })).toHaveAttribute('aria-current', 'page');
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

  it('organizacja z małą ilością danych: nagłówek z liczbą osób, KPI, puste stany phishingu zamiast zer, ryzyko i rekomendacja', async () => {
    mockCookieValue('token');
    api();
    render(await DashboardPage({}));

    expect(screen.getByText(/4 osoby, 1 dział/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Ryzyko ludzkie/ })).toBeInTheDocument();
    expect(screen.getByText('1 osoba ma zaległe szkolenie obowiązkowe')).toBeInTheDocument();

    // Phishing poniżej progu: kreska, zdanie w dymku, nigdy zero.
    const clicks = screen.getByRole('group', { name: 'Kliknięcia w symulacji' });
    expect(clicks).toHaveTextContent('–');
    expect(clicks).not.toHaveTextContent(/\d/);
    fireEvent.click(within(clicks).getByRole('button', { name: 'Kliknięcia w symulacji: kiedy pojawi się liczba' }));
    expect(within(clicks).getByRole('tooltip')).toHaveTextContent('Pojawi się po kampanii, która dotrze do co najmniej 3 osób.');
    fireEvent.keyDown(document, { key: 'Escape' });

    const completion = screen.getByRole('group', { name: 'Ukończenie szkoleń' });
    expect(within(completion).getByText('50%')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Zaległe szkolenia' })).toHaveTextContent(/^Zaległe szkolenia\s*są zaległości\s*1 osoba\s*Najstarsze: 3 dni\s*1 zaległe przypisanie$/);

    expect(screen.getByText(/Wykres pojawi się po kampanii/)).toBeInTheDocument();
    expect(screen.getByText(/Porównanie działów pojawi się/)).toBeInTheDocument();
    expect(screen.getByText(/Statystyki modułów pojawią się/)).toBeInTheDocument();
    expect(screen.getByTestId('users-compliance-table')).toBeInTheDocument();

    // Karty B1 (D-239): grupy po progu, kalendarz, zgłoszenia z pustym stanem.
    const groups = screen.getByRole('region', { name: 'Grupy ryzyka' });
    expect(within(groups).getByText('mniej niż 3 osoby')).toHaveClass('sr-only');
    fireEvent.click(within(groups).getByRole('button', { name: 'Grupy ryzyka: jak czytać' }));
    expect(within(groups).getByRole('tooltip')).toHaveTextContent('Dane z opóźnieniem do 1 h.');
    fireEvent.keyDown(document, { key: 'Escape' });
    const calendarCard = screen.getByRole('region', { name: 'Symulacje (Grudzień)' });
    expect(within(calendarCard).getByText('Brak zaplanowanych symulacji w tym miesiącu')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Zgłoszenia od zespołu' })).toHaveTextContent(/Brak zgłoszeń prawdziwych wiadomości w tym okresie/);

    // Karty B2 (D-240): liga z pustym stanem, zgodność z procentem i ostrzeżeniem kierownictwa przy NIS2 (D-314).
    expect(screen.getByRole('region', { name: 'Liga działów' })).toHaveTextContent(/Liga pojawi się, gdy co najmniej 2 działy/);
    const complianceCard = screen.getByRole('region', { name: 'Status wymogów regulacyjnych' });
    expect(complianceCard).toHaveTextContent('Kierownictwo: brak ścieżki NIS2');
    fireEvent.click(within(complianceCard).getByRole('button', { name: /NIS2 \/ KSC/ }));
    expect(complianceCard).toHaveTextContent('Pasek: 50% osób (2 z 4)');
  });

  it('kolejność kart wg makiet zakładek (D-314); nagłówki kart h2 z unikalnymi identyfikatorami', async () => {
    mockCookieValue('token');
    api();
    const { container } = render(await DashboardPage({}));
    const titles = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    // Tytuły zakładek („Przegląd”…) to nagłówki tylko na wydruku (raport dla zarządu z trzema częściami).
    expect(titles).toEqual([
      'Przegląd',
      'Najważniejsze liczby',
      'Ryzyko ludzkie & Postęp szkoleń',
      'Co zrobić najpierw',
      'Działy',
      'Grupy ryzyka',
      'Liga działów',
      'Aktywność i symulacje',
      'Phishing w czasie',
      'Symulacje (Grudzień)',
      'Zgłoszenia od zespołu',
      'Moduły',
      'Zgodność i audyt',
      'Status wymogów regulacyjnych',
      'Materiały i raporty audytowe',
    ]);
    const ids = [...container.querySelectorAll('[id]')].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('awaria samego /dashboard/standing - karty B2 z komunikatem, reszta działa', async () => {
    mockCookieValue('token');
    api({ '/dashboard/standing': { ok: false, status: 500 } });
    render(await DashboardPage({}));
    expect(screen.getByText(/Nie udało się wczytać ligi działów/)).toBeInTheDocument();
    expect(screen.getByText(/Nie udało się wczytać danych o szkoleniach wymaganych/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Grupy ryzyka' })).toBeInTheDocument();
  });

  it('awaria samego /dashboard/insights - karty B1 z komunikatem, reszta działa', async () => {
    mockCookieValue('token');
    api({ '/dashboard/insights': { ok: false, status: 500 } });
    render(await DashboardPage({}));
    expect(screen.getByText(/Nie udało się wczytać grup ryzyka/)).toBeInTheDocument();
    expect(screen.getByText(/Nie udało się wczytać kalendarza symulacji/)).toBeInTheDocument();
    expect(screen.getByText(/Nie udało się wczytać zgłoszeń/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Ryzyko ludzkie/ })).toBeInTheDocument();
  });

  it('awaria samego /dashboard/summary nie zasłania wskaźnika ryzyka', async () => {
    mockCookieValue('token');
    api({ '/dashboard/summary': { ok: false, status: 500 } });
    render(await DashboardPage({}));
    expect(screen.getByRole('region', { name: /Ryzyko ludzkie/ })).toBeInTheDocument();
    expect(screen.getByText(/Nie udało się wczytać liczb dashboardu/)).toBeInTheDocument();
  });
});
