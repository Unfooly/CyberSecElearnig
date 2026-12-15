import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import CoursesPage from './page';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  usePathname: () => '/courses',
  // Topbar renderuje UserMenu (wylogowanie) i CourseCatalog (Katalog) jest komponentem klienckim - oba korzystają z routera.
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

function mockCookieValue(value: string | undefined) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (value === undefined ? undefined : { name: 'access_token', value }),
  } as unknown as ReturnType<typeof cookies>);
}

// decodeJwtPayload (lib/jwt.ts) nie weryfikuje podpisu - wystarczy poprawny
// KSZTAŁT (3 części, drugi człon to base64url JSON z wymaganymi polami).
function fakeJwt(payload: Record<string, unknown>): string {
  const base64url = (value: string) =>
    Buffer.from(value).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(JSON.stringify(payload));
  return `${header}.${body}.fake-signature`;
}

const VALID_TOKEN = fakeJwt({
  sub: 'user-1',
  organizationId: 'org-1',
  email: 'user@example.test',
  role: 'EMPLOYEE',
  exp: Math.floor(Date.now() / 1000) + 3600,
});

const gamificationResponse = {
  avatarUrl: 'fox',
  xp: 150,
  level: 2,
  nextLevelXp: 400,
  currentLevelProgressPercent: 25,
  badges: [],
};

describe('CoursesPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(redirect).mockClear();
  });

  it('przekierowuje do /login, gdy brak cookie access_token', async () => {
    mockCookieValue(undefined);

    await expect(CoursesPage()).rejects.toThrow('REDIRECT:/login');
    expect(redirect).toHaveBeenCalledWith('/login');
  });

  it('403 z guarda organizacji PENDING => /onboarding (stan potwierdzony w /organization/me)', async () => {
    mockCookieValue('some-token');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) =>
        url.endsWith('/organization/me')
          ? { ok: true, status: 200, json: async () => ({ status: 'PENDING_DOMAIN_VERIFICATION' }) }
          : { ok: false, status: 403, json: async () => ({}) },
      ),
    );

    await expect(CoursesPage()).rejects.toThrow('REDIRECT:/onboarding');
  });

  it('przekierowuje do /login, gdy API kursów zwraca 401', async () => {
    mockCookieValue(VALID_TOKEN);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }),
    );

    await expect(CoursesPage()).rejects.toThrow('REDIRECT:/login');
  });

  it('pokazuje komunikat błędu (nie przekierowuje) przy 5xx/awarii sieci listy kursów', async () => {
    mockCookieValue(VALID_TOKEN);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

    const jsx = await CoursesPage();
    render(jsx);

    expect(screen.getByText(/nie udało się załadować listy kursów/i)).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('renderuje bibliotekę z realnymi danymi z API, nawet gdy gamifikacja/leaderboard zawiodą', async () => {
    mockCookieValue(VALID_TOKEN);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              assignmentId: 'a1',
              courseId: 'course-1',
              title: 'Rozpoznawanie phishingu',
              category: 'EMAIL_SECURITY',
              durationMinutes: 8,
              mandatory: true,
              status: 'NOT_STARTED',
              score: null,
              dueDate: null,
              completedAt: null,
              currentBlockIndex: 0,
              totalBlocks: 4,
            },
          ],
        })
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
        .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) }),
    );

    const jsx = await CoursesPage();
    render(jsx);

    // Kurs jest w karcie „Następny moduł” i na liście „Twoje moduły” (D-222).
    expect(screen.getByRole('heading', { level: 2, name: 'Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rozpocznij naukę' })).toHaveAttribute('href', '/courses/course-1');
  });

  it('powitanie imieniem z GET /users/me/display-name; puste imię albo błąd - „Twoje szkolenia” (D-222)', async () => {
    mockCookieValue(VALID_TOKEN);
    const okEmpty = { ok: true, json: async () => [] };
    const withName = (firstName: unknown) =>
      vi
        .fn()
        .mockResolvedValueOnce(okEmpty)
        .mockResolvedValueOnce(okEmpty)
        .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ firstName, lastInitial: 'K' }) });

    vi.stubGlobal('fetch', withName('Anna'));
    const { unmount } = render(await CoursesPage());
    expect(screen.getByRole('heading', { level: 1, name: 'Cześć, Anna!' })).toBeInTheDocument();
    unmount();

    vi.stubGlobal('fetch', withName('   '));
    render(await CoursesPage());
    expect(screen.getByRole('heading', { level: 1, name: 'Twoje szkolenia' })).toBeInTheDocument();
  });

  it('karta profilu (poziom, XP, pasek); bez pełnego rankingu na Starcie - tylko własne miejsce (D-340)', async () => {
    mockCookieValue(VALID_TOKEN);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => gamificationResponse });
    vi.stubGlobal('fetch', fetchMock);

    render(await CoursesPage());

    expect(screen.getByRole('heading', { level: 2, name: 'Twój profil' })).toBeInTheDocument();
    expect(screen.getByText('Poziom 2 · Nowicjusz')).toBeInTheDocument();
    expect(screen.getByText(String(gamificationResponse.xp))).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Postęp do poziomu 3' })).toBeInTheDocument();
    expect(screen.queryByText('Ranking organizacji')).not.toBeInTheDocument();
    // Ranking nie przyszedł - bez statystyki miejsca.
    expect(screen.queryByText(/w firmie/)).not.toBeInTheDocument();
  });

  it('D-340: miejsce w firmie z GET /gamification/leaderboard - tylko gdy ranking włączony i dostępny; „Jakub P.” z display-name', async () => {
    mockCookieValue(VALID_TOKEN);
    const me = { rank: 4, userId: 'user-1', firstName: 'Jakub', lastInitial: 'P', avatarUrl: null, level: 2, xp: 150, pinned: [], department: null };
    const withLeaderboard = (leaderboard: unknown) =>
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: true, json: async () => gamificationResponse })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ firstName: 'Jakub', lastInitial: 'P' }) })
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: true, json: async () => leaderboard });

    const fetchMock = withLeaderboard({ enabled: true, available: true, top: [me], me });
    vi.stubGlobal('fetch', fetchMock);
    const { unmount } = render(await CoursesPage());
    expect(String(fetchMock.mock.calls[6][0])).toMatch(/\/gamification\/leaderboard$/);
    expect(screen.getByText('#4')).toBeInTheDocument();
    expect(screen.getByText('w firmie')).toBeInTheDocument();
    expect(screen.getByText('Jakub P.')).toBeInTheDocument();
    unmount();

    for (const leaderboard of [
      { enabled: false, available: true, top: [], me },
      { enabled: true, available: false, top: [], me },
    ]) {
      vi.stubGlobal('fetch', withLeaderboard(leaderboard));
      const { unmount: unmountHidden } = render(await CoursesPage());
      expect(screen.queryByText(/w firmie/)).not.toBeInTheDocument();
      expect(screen.queryByText('#4')).not.toBeInTheDocument();
      unmountHidden();
    }
  });

  it('D-345: „N dni nauki z rzędu” z GET /gamification/streak; seria 0, błąd albo nieznany kształt - profil bez licznika', async () => {
    mockCookieValue(VALID_TOKEN);
    const withStreak = (response: unknown) =>
      vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith('/gamification/streak')) return response;
        if (url.endsWith('/users/me/gamification')) return { ok: true, status: 200, json: async () => gamificationResponse };
        if (url.endsWith('/gamification/leaderboard')) return { ok: false, status: 500, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => [] };
      });
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data });

    const fetchMock = withStreak(ok({ current: 4, longest: 9, learnedToday: true }));
    vi.stubGlobal('fetch', fetchMock);
    const { unmount } = render(await CoursesPage());
    expect(screen.getByText('4 dni nauki z rzędu')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/gamification/streak'));
    expect(call?.[1]).toMatchObject({ headers: { Authorization: `Bearer ${VALID_TOKEN}` }, cache: 'no-store' });
    unmount();

    for (const response of [ok({ current: 0, longest: 9, learnedToday: false }), ok([]), ok({ current: '4' }), { ok: false, status: 500, json: async () => ({}) }]) {
      vi.stubGlobal('fetch', withStreak(response));
      const { unmount: unmountHidden } = render(await CoursesPage());
      expect(screen.getByRole('heading', { level: 2, name: 'Twój profil' })).toBeInTheDocument();
      expect(screen.queryByText(/nauki z rzędu/)).not.toBeInTheDocument();
      unmountHidden();
    }
  });

  it('D-268: karta gracza pokazuje tylko odznaki przypięte w profilu (GET /gamification/badges), w kolejności przypięcia', async () => {
    mockCookieValue(VALID_TOKEN);
    const achievement = (code: string, pinned: number | null, isUnlocked = true) => ({
      code,
      title: `Tytuł ${code}`,
      description: null,
      conditionText: null,
      icon: `pl/osiagniecie-${code}`,
      lockedIcon: null,
      rank: null,
      hidden: false,
      scope: null,
      xpReward: 50,
      isUnlocked,
      unlockedAt: isUnlocked ? '2026-11-20T10:00:00.000Z' : null,
      pinned,
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => gamificationResponse })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          achievement('drugi', 2),
          achievement('nieprzypiety', null),
          achievement('pierwszy', 1),
          // Niezdobyta z pozycją przypięcia i tajna bez nazwy - pomijane.
          achievement('niezdobyty', 3, false),
          { ...achievement('tajny', 3), title: null },
        ],
      });
    vi.stubGlobal('fetch', fetchMock);

    render(await CoursesPage());

    expect(String(fetchMock.mock.calls[5][0])).toMatch(/\/gamification\/badges$/);
    const list = screen.getByRole('list', { name: 'Przypięte odznaki' });
    expect(Array.from(list.querySelectorAll('img')).map((img) => img.getAttribute('alt'))).toEqual(['Tytuł pierwszy', 'Tytuł drugi']);
  });

  it('D-268: błąd GET /gamification/badges - karta gracza bez sekcji przypiętych odznak', async () => {
    mockCookieValue(VALID_TOKEN);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: true, json: async () => gamificationResponse })
        .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) }),
    );

    render(await CoursesPage());

    expect(screen.getByText('Poziom 2 · Nowicjusz')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Przypięte odznaki' })).not.toBeInTheDocument();
  });

  it('nie renderuje sekcji gamifikacji, gdy GET /users/me/gamification zawiedzie', async () => {
    mockCookieValue(VALID_TOKEN);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) }),
    );

    const jsx = await CoursesPage();
    render(jsx);

    expect(screen.queryByText(/^Poziom /)).not.toBeInTheDocument();
  });

  it('renderuje Katalog z danych GET /courses/catalog, z przyciskiem „Zacznij moduł”; pomija sekcję, gdy katalog jest pusty', async () => {
    mockCookieValue(VALID_TOKEN);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              courseId: 'course-catalog-1',
              title: 'Wyłudzone hasło',
              subtitle: 'Prawdziwy przypadek phishingu',
              level: 'basic',
              objectives: [],
              category: 'PHISHING_SOCIAL_ENGINEERING',
              durationMinutes: 12,
              totalBlocks: 9,
            },
          ],
        })
        .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
        .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) }),
    );

    const jsx = await CoursesPage();
    render(jsx);

    expect(screen.getByText('Katalog')).toBeInTheDocument();
    expect(screen.getByText('Wyłudzone hasło')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zacznij moduł: Wyłudzone hasło' })).toBeInTheDocument();
  });

  it('nie renderuje sekcji Katalog, gdy GET /courses/catalog zawiedzie (403 dla ról bez dostępu, np. SUPER_ADMIN)', async () => {
    mockCookieValue(VALID_TOKEN);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) })
        .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
        .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) }),
    );

    const jsx = await CoursesPage();
    render(jsx);

    expect(screen.queryByText('Katalog')).not.toBeInTheDocument();
  });
});
