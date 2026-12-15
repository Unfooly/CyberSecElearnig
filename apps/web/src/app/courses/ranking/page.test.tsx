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

const UNAVAILABLE = { total: 0, departments: [], top: [], me: null };

function mockFetch(leaderboard: unknown, { ok = true, leagueOk = true, streakOk = true } = {}) {
  const respond = (success: boolean, body: unknown) => Promise.resolve({ ok: success, status: success ? 200 : 500, json: async () => body });
  const fetchMock = vi.fn((url: string) => {
    if (url.includes('/gamification/leaderboard')) return respond(ok, leaderboard);
    if (url.endsWith('/gamification/streak')) return respond(streakOk, { current: 4, longest: 9, learnedToday: true });
    const period = /\/gamification\/departments\?period=(quarter|all)$/.exec(url)?.[1];
    if (period) return respond(leagueOk, league(period));
    return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const urlsOf = (fetchMock: ReturnType<typeof mockFetch>, part: string) => fetchMock.mock.calls.map(([url]) => url).filter((url) => url.includes(part));

const entry = (rank: number, userId: string, firstName: string) => ({
  rank,
  userId,
  firstName,
  lastName: 'Kowal',
  lastInitial: 'K',
  avatarUrl: null,
  level: 2,
  xp: 500 - rank,
  modules: { completed: 1, total: 8 },
  pinned: [],
  department: 'IT',
});
const TOP = ['Kasia', 'Ola', 'Jan', 'Ewa', 'Piotr'].map((name, index) => entry(index + 1, name === 'Ola' ? 'me' : `u${index}`, name));
const BOARD = { enabled: true, available: true, total: 12, departments: [{ id: 'd1', name: 'IT' }], top: TOP, me: TOP[1] };

describe('RankingPage (D-298, D-346)', () => {
  beforeEach(() => mockCookie(TOKEN));

  it('karty, tabela i liga działów z API; wyróżniona wyłącznie osoba z tokena; bez pytania o serię, gdy prowadzi ktoś inny', async () => {
    const fetchMock = mockFetch(BOARD);
    render(await RankingPage({}));
    expect(screen.getByRole('heading', { level: 1, name: 'Ranking firmowy' })).toBeInTheDocument();
    expect(screen.getByTestId('leader-card')).toHaveTextContent('Kasia Kowal');
    expect(screen.getAllByTestId('place-card')).toHaveLength(3);
    expect(within(screen.getByRole('table')).getByText('Piotr Kowal')).toBeInTheDocument();
    expect(screen.getAllByText('Ty')).toHaveLength(1);
    expect(screen.getByText('Ty').closest('li')).toHaveTextContent(/Ola/);
    // Organizacja wyłącznie z tokena: bez filtra adres nie ma parametrów; oba okresy ligi działów od razu.
    expect(urlsOf(fetchMock, '/gamification/leaderboard')).toEqual([expect.stringMatching(/\/gamification\/leaderboard$/)]);
    expect(urlsOf(fetchMock, '/gamification/departments')).toEqual([expect.stringMatching(/\?period=quarter$/), expect.stringMatching(/\?period=all$/)]);
    expect(urlsOf(fetchMock, '/gamification/streak')).toEqual([]);
    expect(within(screen.getByTestId('department-league')).getByText('Twój dział')).toBeInTheDocument();
  });

  it('okres i dział z adresu strony trafiają do API; nieznany okres - cały czas', async () => {
    const fetchMock = mockFetch(BOARD);
    render(await RankingPage({ searchParams: { okres: 'tydzien', dzial: 'd1' } }));
    expect(urlsOf(fetchMock, '/gamification/leaderboard')).toEqual([expect.stringMatching(/\/leaderboard\?period=week&departmentId=d1$/)]);
    expect(screen.getByRole('link', { name: 'Ten tydzień' })).toHaveAttribute('aria-current', 'true');

    const second = mockFetch(BOARD);
    await RankingPage({ searchParams: { okres: 'rok' } });
    expect(urlsOf(second, '/gamification/leaderboard')).toEqual([expect.stringMatching(/\/leaderboard$/)]);
  });

  it('własne 1. miejsce: seria z API na karcie; błąd serii - karta bez serii', async () => {
    const mine = { ...BOARD, top: [TOP[1], TOP[0]], me: TOP[1] };
    mockFetch(mine);
    const { unmount } = render(await RankingPage({}));
    expect(screen.getByTestId('leader-streak')).toHaveTextContent('4 dni serii');
    unmount();

    mockFetch(mine, { streakOk: false });
    render(await RankingPage({}));
    expect(screen.getByTestId('leader-card')).toHaveTextContent('Ola Kowal');
    expect(screen.queryByTestId('leader-streak')).not.toBeInTheDocument();
  });

  it('błąd samej ligi działów: ranking osób widoczny, liga z alertem', async () => {
    mockFetch(BOARD, { leagueOk: false });
    render(await RankingPage({}));
    expect(screen.getByTestId('leader-card')).toBeInTheDocument();
    expect(within(screen.getByTestId('department-league')).getByRole('alert')).toHaveTextContent('Nie udało się załadować rankingu działów.');
  });

  it('organizacja poniżej 5 osób - komunikat zamiast rankingu osób, bez paska filtrów', async () => {
    mockFetch({ enabled: true, available: false, ...UNAVAILABLE });
    render(await RankingPage({}));
    expect(screen.getByTestId('ranking-unavailable')).toHaveTextContent('Ranking pojawi się wkrótce');
    expect(screen.queryByTestId('leader-card')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ranking-toolbar')).not.toBeInTheDocument();
  });

  it('401 z API - przekierowanie na logowanie; 403 - sprawdzenie organizacji PENDING', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));
    await expect(RankingPage({})).rejects.toThrow('redirect:/login');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }));
    render(await RankingPage({}));
    expect(vi.mocked(redirectIfPending)).toHaveBeenCalledWith(TOKEN);
  });

  it('ranking wyłączony w organizacji - komunikat zamiast tabeli', async () => {
    mockFetch({ enabled: false, available: false, ...UNAVAILABLE });
    render(await RankingPage({}));
    expect(screen.getByText('Ranking jest wyłączony w Twojej organizacji.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('błąd API - komunikat błędu', async () => {
    mockFetch({}, { ok: false });
    render(await RankingPage({}));
    expect(within(screen.getByRole('alert')).getByText(/Nie udało się załadować rankingu/)).toBeInTheDocument();
  });

  it('bez cookie - przekierowanie na logowanie', async () => {
    mockCookie(undefined);
    await expect(RankingPage({})).rejects.toThrow('redirect:/login');
  });
});
