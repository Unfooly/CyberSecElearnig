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

function mockFetch(leaderboard: unknown, ok = true) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url.endsWith('/gamification/leaderboard')
          ? { ok, status: ok ? 200 : 500, json: async () => leaderboard }
          : { ok: false, status: 404, json: async () => ({}) },
      ),
    ),
  );
}

const entry = (rank: number, userId: string, firstName: string) => ({ rank, userId, firstName, lastInitial: 'K', avatarUrl: null, level: 2, xp: 500 - rank, pinned: [] });

describe('RankingPage (D-298)', () => {
  beforeEach(() => mockCookie(TOKEN));

  it('tabela z danymi z API i wierszem zalogowanej osoby', async () => {
    mockFetch({ enabled: true, top: [entry(1, 'a', 'Kasia'), entry(2, 'me', 'Ola')], me: entry(2, 'me', 'Ola') });
    render(await RankingPage());
    expect(screen.getByRole('heading', { level: 1, name: 'Ranking' })).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText(/Kasia/)).toBeInTheDocument();
    // Wyróżniony („Ty”) jest wyłącznie wiersz osoby z tokena (sub=me).
    const own = within(table).getByText('Ty').closest('tr')!;
    expect(own).toHaveTextContent(/Ola/);
    expect(within(table).getAllByText('Ty')).toHaveLength(1);
  });

  it('401 z API - przekierowanie na logowanie; 403 - sprawdzenie organizacji PENDING', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));
    await expect(RankingPage()).rejects.toThrow('redirect:/login');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }));
    render(await RankingPage());
    expect(vi.mocked(redirectIfPending)).toHaveBeenCalledWith(TOKEN);
  });

  it('ranking wyłączony w organizacji - komunikat zamiast tabeli', async () => {
    mockFetch({ enabled: false, top: [], me: null });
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
