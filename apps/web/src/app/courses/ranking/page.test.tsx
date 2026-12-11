import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { cookies } from 'next/headers';
import { redirectIfPending } from '@/lib/organization';
import RankingPage from './page';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
  headers: () => ({ get: () => null }),
}));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
  usePathname: () => '/courses/ranking',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/lib/organization', () => ({ redirectIfPending: vi.fn() }));

// Token z sub=me (bez podpisu - front tylko odczytuje payload).
const TOKEN = `x.${Buffer.from(JSON.stringify({ sub: 'me', organizationId: 'org', email: 'ola@firma-demo.test', role: 'EMPLOYEE', exp: 9999999999 })).toString('base64url')}.y`;

function mockCookie(value: string | undefined) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (value === undefined ? undefined : { name: 'access_token', value }),
  } as unknown as ReturnType<typeof cookies>);
}

const league = (period: string) => ({
  enabled: true,
  period,
  quarter: { label: 'Q4', year: 2026 },
  departments: [
    { name: 'IT', people: 7, pointsPerPerson: period === 'all' ? 900 : 243, mine: true },
    { name: 'HR', people: 5, pointsPerPerson: 100, mine: false },
  ],
});

function mockFetch(leaderboard: unknown, ok = true) {
  const fetchMock = vi.fn((url: string) => {
    if (url.endsWith('/gamification/leaderboard')) return Promise.resolve({ ok, status: ok ? 200 : 500, json: async () => leaderboard });
    const period = /\/gamification\/departments\?period=(quarter|all)$/.exec(url)?.[1];
    if (period) return Promise.resolve({ ok: true, status: 200, json: async () => league(period) });
    return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const entry = (rank: number, userId: string, firstName: string) => ({
  rank,
  userId,
  firstName,
  lastInitial: 'K',
  avatarUrl: null,
  level: 2,
  xp: 500 - rank,
  pinned: [],
  department: 'IT',
});
const TOP = ['Kasia', 'Ola', 'Jan', 'Ewa', 'Piotr'].map((name, index) => entry(index + 1, name === 'Ola' ? 'me' : `u${index}`, name));

describe('RankingPage (D-298, D-310)', () => {
  beforeEach(() => mockCookie(TOKEN));

  it('podium, wiersze i liga działów z API; wyróżniona wyłącznie osoba z tokena', async () => {
    const fetchMock = mockFetch({ enabled: true, available: true, top: TOP, me: TOP[1] });
    render(await RankingPage());
    expect(screen.getByRole('heading', { level: 1, name: 'Ranking' })).toBeInTheDocument();
    expect(screen.getAllByTestId('podium-card')).toHaveLength(3);
    expect(within(screen.getByRole('table')).getByText('Piotr K.')).toBeInTheDocument();
    // Wyróżniona („Ty”) jest wyłącznie osoba z tokena (sub=me) - tu na podium.
    expect(screen.getAllByText('Ty')).toHaveLength(1);
    expect(screen.getByText('Ty').closest('li')).toHaveTextContent(/Ola/);
    // Oba okresy ligi działów pobrane od razu; organizacja wyłącznie z tokena (bez parametrów w adresie).
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls.filter((url) => url.includes('/gamification/departments'))).toEqual([
      expect.stringMatching(/\/gamification\/departments\?period=quarter$/),
      expect.stringMatching(/\/gamification\/departments\?period=all$/),
    ]);
    expect(within(screen.getByTestId('department-league')).getByText('Twój dział')).toBeInTheDocument();
  });

  it('błąd samej ligi działów: ranking osób widoczny, liga z alertem', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url.endsWith('/gamification/leaderboard')
            ? { ok: true, status: 200, json: async () => ({ enabled: true, available: true, top: TOP, me: TOP[1] }) }
            : { ok: false, status: 500, json: async () => ({}) },
        ),
      ),
    );
    render(await RankingPage());
    expect(screen.getAllByTestId('podium-card')).toHaveLength(3);
    expect(within(screen.getByTestId('department-league')).getByRole('alert')).toHaveTextContent('Nie udało się załadować rankingu działów.');
  });

  it('organizacja poniżej 5 osób - komunikat zamiast rankingu osób', async () => {
    mockFetch({ enabled: true, available: false, top: [], me: null });
    render(await RankingPage());
    expect(screen.getByTestId('ranking-unavailable')).toHaveTextContent('Ranking pojawi się wkrótce');
    expect(screen.queryByTestId('podium-card')).not.toBeInTheDocument();
  });

  it('401 z API - przekierowanie na logowanie; 403 - sprawdzenie organizacji PENDING', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));
    await expect(RankingPage()).rejects.toThrow('redirect:/login');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }));
    render(await RankingPage());
    expect(vi.mocked(redirectIfPending)).toHaveBeenCalledWith(TOKEN);
  });

  it('ranking wyłączony w organizacji - komunikat zamiast tabeli', async () => {
    mockFetch({ enabled: false, available: false, top: [], me: null });
    render(await RankingPage());
    expect(screen.getByText('Ranking jest wyłączony w Twojej organizacji.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('błąd API - komunikat błędu', async () => {
    mockFetch({}, false);
    render(await RankingPage());
    expect(within(screen.getByRole('alert')).getByText(/Nie udało się załadować rankingu/)).toBeInTheDocument();
  });

  it('bez cookie - przekierowanie na logowanie', async () => {
    mockCookie(undefined);
    await expect(RankingPage()).rejects.toThrow('redirect:/login');
  });
});
