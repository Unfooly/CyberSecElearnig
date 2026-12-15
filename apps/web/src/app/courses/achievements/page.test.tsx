import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AchievementsPage from './page';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  usePathname: () => '/courses/achievements',
}));

function mockCookieValue(value: string | undefined) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (value === undefined ? undefined : { name: 'access_token', value }),
  } as unknown as ReturnType<typeof cookies>);
}

describe('AchievementsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(redirect).mockClear();
  });

  it('przekierowuje do /login, gdy brak cookie access_token', async () => {
    mockCookieValue(undefined);

    await expect(AchievementsPage()).rejects.toThrow('REDIRECT:/login');
  });

  it('przekierowuje do /login, gdy API zwraca 401', async () => {
    mockCookieValue('some-token');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));

    await expect(AchievementsPage()).rejects.toThrow('REDIRECT:/login');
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

    await expect(AchievementsPage()).rejects.toThrow('REDIRECT:/onboarding');
  });

  it('403 z innego powodu (organizacja ACTIVE) nie przekierowuje na onboarding', async () => {
    mockCookieValue('some-token');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) =>
        url.endsWith('/organization/me')
          ? { ok: true, status: 200, json: async () => ({ status: 'ACTIVE' }) }
          : { ok: false, status: 403, json: async () => ({}) },
      ),
    );

    render(await AchievementsPage());

    expect(redirect).not.toHaveBeenCalled();
  });

  it('pokazuje komunikat błędu (nie przekierowuje) przy 5xx/awarii sieci', async () => {
    mockCookieValue('some-token');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

    const jsx = await AchievementsPage();
    render(jsx);

    expect(screen.getByText(/nie udało się załadować osiągnięć/i)).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('renderuje osiągnięcia z API i licznik „zdobyte / wszystkie”', async () => {
    mockCookieValue('some-token');
    const achievement = {
      description: 'Twoja pierwsza zamknięta sprawa.',
      conditionText: 'Ukończ dowolne szkolenie.',
      lockedIcon: 'osiagniecie-pierwsza-sprawa-zablokowane',
      rank: 'MILESTONE',
      hidden: false,
      scope: 'GLOBAL',
      xpReward: 50,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          { ...achievement, code: 'first-case-closed', title: 'First Case Closed', icon: 'osiagniecie-pierwsza-sprawa', isUnlocked: true, unlockedAt: '2026-09-28T10:00:00.000Z' },
          { ...achievement, code: 'flawless-case', title: 'Flawless Case', icon: 'osiagniecie-perfekcyjne-sledztwo', rank: 'LEGENDARY', isUnlocked: false, unlockedAt: null },
          { ...achievement, code: 'secret-3', title: null, description: null, conditionText: null, scope: null, hidden: true, rank: 'SECRET', icon: 'osiagniecie-tajne-zablokowane', isUnlocked: false, unlockedAt: null },
        ],
      }),
    );

    const jsx = await AchievementsPage();
    render(jsx);

    expect(screen.getAllByTestId('achievement-card')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'First Case Closed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tajne osiągnięcie, niezdobyte' })).toBeInTheDocument();
    expect(screen.getByTestId('achievements-counter')).toHaveTextContent('1 z 3');
  });

  it('karta poziomu z GET /users/me/gamification (D-264); niepoprawne dane albo błąd - strona bez karty, osiągnięcia dalej widać', async () => {
    mockCookieValue('some-token');
    const level = { avatarUrl: null, xp: 320, level: 3, nextLevelXp: 500, currentLevelProgressPercent: 64, badges: [] };
    const stub = (gamification: () => unknown) =>
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async (url: string) =>
          url.endsWith('/users/me/gamification') ? gamification() : { ok: true, status: 200, json: async () => [] },
        ),
      );

    stub(() => ({ ok: true, status: 200, json: async () => level }));
    const { unmount } = render(await AchievementsPage());
    expect(screen.getByTestId('level-card')).toHaveTextContent('Poziom 3');
    unmount();

    // Baner zostaje (kafelek odznak), ale bez części o poziomie (D-341).
    stub(() => ({ ok: true, status: 200, json: async () => ({ ...level, xp: '320' }) }));
    const second = render(await AchievementsPage());
    expect(screen.queryByRole('heading', { name: /^Poziom/ })).toBeNull();
    second.unmount();

    stub(() => ({ ok: false, status: 500, json: async () => ({}) }));
    render(await AchievementsPage());
    expect(screen.queryByRole('heading', { name: /^Poziom/ })).toBeNull();
    expect(screen.getByTestId('achievements-counter')).toBeInTheDocument();
  });

  it('avatar z GET /users/me/gamification w banerze (D-341): tekst trafia do awatara, inny typ - ikona domyślna', async () => {
    mockCookieValue('some-token');
    const level = { xp: 320, level: 3, nextLevelXp: 500, currentLevelProgressPercent: 64, badges: [] };
    const stub = (avatarUrl: unknown) =>
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async (url: string) =>
          url.endsWith('/users/me/gamification')
            ? { ok: true, status: 200, json: async () => ({ ...level, avatarUrl }) }
            : { ok: true, status: 200, json: async () => [] },
        ),
      );

    stub('upload:abc123');
    const first = render(await AchievementsPage());
    const avatar = screen.getByRole('img', { name: 'Twój avatar' });
    expect(avatar.tagName === 'IMG' ? avatar : avatar.querySelector('img')).toHaveAttribute('src', '/api/users/me/avatar/image?v=abc123');
    first.unmount();

    stub({ url: 'https://evil.example/x.png' });
    render(await AchievementsPage());
    expect(screen.getByRole('heading', { name: 'Poziom 3 · Nowicjusz' })).toBeInTheDocument();
    expect(document.querySelector('img[src*="evil"]')).toBeNull();
    expect(screen.getByRole('img', { name: 'Twój avatar' }).querySelector('svg')).not.toBeNull();
  });

  it('miejsce w firmie z GET /gamification/leaderboard (D-341): tylko przy włączonym i dostępnym rankingu; błąd - bez kafelka', async () => {
    mockCookieValue('some-token');
    const stub = (leaderboard: () => unknown) =>
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async (url: string) =>
          url.endsWith('/gamification/leaderboard') ? leaderboard() : { ok: true, status: 200, json: async () => [] },
        ),
      );
    const me = { rank: 4, firstName: 'Jakub', lastInitial: 'P', xp: 100, level: 2, avatarUrl: null, pinnedBadges: [] };

    stub(() => ({ ok: true, status: 200, json: async () => ({ enabled: true, available: true, top: [], me }) }));
    const first = render(await AchievementsPage());
    expect(screen.getByText('#4')).toBeInTheDocument();
    expect(screen.getByText('W firmie')).toBeInTheDocument();
    first.unmount();

    for (const response of [
      { ok: true, status: 200, json: async () => ({ enabled: false, available: true, top: [], me }) },
      { ok: true, status: 200, json: async () => ({ enabled: true, available: false, top: [], me }) },
      { ok: true, status: 200, json: async () => ({ enabled: true, available: true, top: [], me: null }) },
      { ok: false, status: 500, json: async () => ({}) },
    ]) {
      stub(() => response);
      const view = render(await AchievementsPage());
      expect(screen.queryByText('W firmie')).toBeNull();
      view.unmount();
    }
  });

  it('powrót do kursów przez górne menu (bez małego linku „Wróć do kursów” poniżej 44 px, B-190); treść we wspólnym kontenerze', async () => {
    mockCookieValue('some-token');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [] }));

    const jsx = await AchievementsPage();
    const { container } = render(jsx);

    // Nawigacja wyłącznie z menu bocznego (D-298); token bez roli = menu administratora.
    expect(screen.getByRole('complementary', { name: 'Menu' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /wróć do kursów/i })).not.toBeInTheDocument();
    // Trzy kolumny makiety potrzebują szerokiego kontenera (D-308, D-316: 'wide' zastępuje pełną szerokość).
    expect(container.querySelector('main')).toHaveClass('max-w-[1440px]');
  });

  it('pobiera moduły i pierwszą stronę osi czasu (D-307/D-308); błąd osi - komunikat w karcie, reszta strony działa', async () => {
    mockCookieValue('some-token');
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith('/gamification/activity')) return { ok: false, status: 500, json: async () => ({}) };
      if (url.endsWith('/courses/my'))
        return {
          ok: true,
          status: 200,
          json: async () => [
            { assignmentId: 'a1', courseId: 'c1', title: 'Vishing', category: 'EMAIL_SECURITY', durationMinutes: 5, mandatory: true, status: 'NOT_STARTED', score: null, dueDate: null, completedAt: null, currentBlockIndex: 0, totalBlocks: 8 },
          ],
        };
      return { ok: true, status: 200, json: async () => [] };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(await AchievementsPage());
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    for (const path of ['/gamification/badges', '/courses/my', '/gamification/activity']) expect(urls.some((url) => url.endsWith(path))).toBe(true);
    expect(screen.getByRole('heading', { name: 'Doświadczenie' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Nie udało się wczytać działań');
  });
});
