import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AchievementsProfile from './AchievementsProfile';
import type { Badge } from '@/lib/gamification-types';

const earned = (code: string, title: string, pinned: number | null = null, rank: Badge['rank'] = 'MILESTONE'): Badge => ({
  code,
  title,
  description: `${title} - opis.`,
  conditionText: 'Warunek.',
  icon: `ikona-${code}`,
  lockedIcon: `ikona-${code}-zablokowane`,
  rank,
  hidden: false,
  scope: 'GLOBAL',
  xpReward: 50,
  isUnlocked: true,
  unlockedAt: '2026-09-28T10:00:00.000Z',
  pinned,
});
const locked: Badge = { ...earned('flawless-case', 'Flawless Case', null, 'LEGENDARY'), isUnlocked: false, unlockedAt: null };
const secret: Badge = {
  ...earned('secret-x', 'Tajny tytuł', null, 'SECRET'),
  hidden: true,
  isUnlocked: false,
  unlockedAt: null,
  title: null,
  description: null,
  conditionText: null,
};

const props = { contentBase: '/content', now: '2026-12-11T12:00:00.000Z', activity: { items: [], nextCursor: null } };
const card = (code: string) => screen.getAllByTestId('achievement-card').find((el) => el.dataset.code === code)!;
const pinnedCodes = () =>
  screen
    .getAllByTestId('achievement-card')
    .filter((el) => within(el).queryByTestId('achievement-pin-mark'))
    .map((el) => el.dataset.code);
const ok = () => vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });

describe('AchievementsProfile (D-341: baner, Działania | Doświadczenie i Odznaki; przypinanie z panelu odznaki)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('odznaki w grupach wg rangi z licznikami „a z b”; łączny licznik; tajna niezdobyta bez nazwy', () => {
    render(<AchievementsProfile {...props} badges={[earned('a', 'Alfa', 1), earned('b', 'Beta'), locked, secret]} />);
    expect(screen.getByTestId('achievements-counter')).toHaveTextContent('2 z 4 zdobytych');
    expect(screen.getAllByRole('heading', { level: 3 }).filter((h) => h.id.startsWith('badges-')).map((h) => h.textContent)).toEqual([
      'Kamienie milowe · 2 z 2',
      'Legendarne · 0 z 1',
      'Tajne · 0 z 1',
    ]);
    // Kafelki (D-341): zdobyta z grafiką, niezdobyta z kłódką; warunek / opis w podpowiedzi, tajna bez zdradzania warunku.
    expect(within(card('b')).getByTestId('achievement-image')).toBeInTheDocument();
    expect(card('b')).toHaveAttribute('title', 'Beta - opis.');
    expect(within(card('flawless-case')).getByTestId('achievement-lock')).toBeInTheDocument();
    expect(card('flawless-case')).toHaveAttribute('title', 'Warunek.');
    expect(card('secret-x')).toHaveAttribute('title', 'To osiągnięcie jest tajne. Szukaj uważnie.');
    expect(card('secret-x')).toHaveAccessibleName('Tajne osiągnięcie, niezdobyte');
    expect(card('a')).toHaveAccessibleName('Alfa, przypięte');
    expect(pinnedCodes()).toEqual(['a']);
  });

  it('odznaka bez opisu - bez podpowiedzi (sama nazwa dublowałaby nazwę przycisku)', () => {
    render(<AchievementsProfile {...props} badges={[{ ...earned('n', 'Bez opisu'), description: null }]} />);
    expect(card('n')).not.toHaveAttribute('title');
  });

  it('panel odznaki: data zdobycia, „Przypnij” zapisuje całą listę; niezdobyta - warunek, bez przycisku', async () => {
    const fetchMock = ok();
    vi.stubGlobal('fetch', fetchMock);
    render(<AchievementsProfile {...props} badges={[earned('a', 'Alfa', 1), earned('b', 'Beta'), locked]} />);

    fireEvent.click(card('flawless-case'));
    let dialog = screen.getByRole('dialog', { name: 'Flawless Case' });
    expect(dialog).toHaveTextContent('Warunek.');
    expect(within(dialog).queryByTestId('achievement-pin')).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Zamknij' }));

    fireEvent.click(card('b'));
    dialog = screen.getByRole('dialog', { name: 'Beta' });
    expect(dialog).toHaveTextContent('Zdobyto 28 września 2026');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Przypnij' }));
    expect(fetchMock).toHaveBeenCalledWith('/api/gamification/pinned', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ codes: ['a', 'b'] }) }));
    await waitFor(() => expect(pinnedCodes()).toEqual(['a', 'b']));
    expect(within(dialog).getByRole('button', { name: 'Odepnij' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Przypięta: pozycja 2 z 2');
    expect(screen.getByTestId('pin-announcement')).toHaveTextContent('Beta: przypięta, pozycja 2 z 2.');
  });

  it('tajna niezdobyta: panel bez nazwy i opisu, z tekstem o tajnym osiągnięciu', () => {
    render(<AchievementsProfile {...props} badges={[secret]} />);
    fireEvent.click(card('secret-x'));
    const dialog = screen.getByRole('dialog', { name: 'Tajne osiągnięcie' });
    expect(dialog).toHaveTextContent('To osiągnięcie jest tajne. Szukaj uważnie.');
    expect(within(dialog).queryByTestId('achievement-pin')).not.toBeInTheDocument();
  });

  it('czwarta odznaka: komunikat „Możesz przypiąć maksymalnie 3 odznaki.” bez zapisu', () => {
    const fetchMock = ok();
    vi.stubGlobal('fetch', fetchMock);
    render(<AchievementsProfile {...props} badges={[earned('a', 'Alfa', 1), earned('b', 'Beta', 2), earned('c', 'Gamma', 3), earned('d', 'Delta')]} />);
    fireEvent.click(card('d'));
    fireEvent.click(screen.getByRole('button', { name: 'Przypnij' }));
    expect(screen.getByTestId('pin-message')).toHaveTextContent('Możesz przypiąć maksymalnie 3 odznaki.');
    expect(fetchMock).not.toHaveBeenCalled();
    // Komunikat nie przechodzi do panelu innej odznaki.
    fireEvent.click(screen.getByRole('button', { name: 'Zamknij' }));
    fireEvent.click(card('a'));
    expect(screen.getByRole('dialog', { name: 'Alfa' })).toBeInTheDocument();
    expect(screen.queryByTestId('pin-message')).not.toBeInTheDocument();
  });

  it('kolejność przyciskami w panelu i odpinanie', async () => {
    const fetchMock = ok();
    vi.stubGlobal('fetch', fetchMock);
    render(<AchievementsProfile {...props} badges={[earned('a', 'Alfa', 1), earned('b', 'Beta', 2)]} />);
    fireEvent.click(card('a'));
    const dialog = screen.getByRole('dialog', { name: 'Alfa' });
    expect(within(dialog).getByRole('button', { name: 'Przesuń Alfa wcześniej' })).toHaveAttribute('aria-disabled', 'true');
    const later = within(dialog).getByRole('button', { name: 'Przesuń Alfa dalej' });
    later.focus();
    fireEvent.click(later);
    await waitFor(() => expect(dialog).toHaveTextContent('Przypięta: pozycja 2 z 2'));
    // Na skraju przycisk tylko aria-disabled (nie disabled) - fokus zostaje w panelu, a klik nic nie zapisuje.
    expect(later).toHaveAttribute('aria-disabled', 'true');
    expect(later).not.toBeDisabled();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    fireEvent.click(later);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ codes: ['b', 'a'] });
    expect(screen.getByTestId('pin-announcement')).toHaveTextContent('Alfa: pozycja 2 z 2.');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Odepnij' }));
    await waitFor(() => expect(pinnedCodes()).toEqual(['b']));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ codes: ['b'] });
  });

  it('zapis w toku blokuje kolejny; błąd: poprzedni stan wraca, komunikat z serwera, ogłoszenie wyczyszczone', async () => {
    let respond: (value: unknown) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => (respond = resolve))));
    render(<AchievementsProfile {...props} badges={[earned('a', 'Alfa', 1), earned('b', 'Beta')]} />);
    fireEvent.click(card('b'));
    fireEvent.click(screen.getByRole('button', { name: 'Przypnij' }));
    expect(screen.getByRole('button', { name: 'Odepnij' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Odepnij' }));
    expect(fetch).toHaveBeenCalledTimes(1);

    respond({ ok: false, status: 400, json: async () => ({ message: 'Możesz przypiąć tylko zdobyte osiągnięcia.' }) });
    expect(await screen.findByTestId('pin-message')).toHaveTextContent('Możesz przypiąć tylko zdobyte osiągnięcia. Przywróciliśmy poprzednie przypięte odznaki.');
    expect(pinnedCodes()).toEqual(['a']);
    expect(screen.getByTestId('pin-announcement')).toBeEmptyDOMElement();
  });

  it('błąd zapisu po zamknięciu panelu: komunikat w karcie odznak (nie znika bez śladu), „Zamknij” go chowa', async () => {
    let respond: (value: unknown) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => (respond = resolve))));
    render(<AchievementsProfile {...props} badges={[earned('a', 'Alfa', 1), earned('b', 'Beta')]} />);
    fireEvent.click(card('b'));
    fireEvent.click(screen.getByRole('button', { name: 'Przypnij' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zamknij' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(pinnedCodes()).toEqual(['a', 'b']);

    respond({ ok: false, status: 500, json: async () => ({ message: 'Internal server error' }) });
    const inline = await screen.findByTestId('pin-message-inline');
    expect(within(inline).getByRole('alert')).toHaveTextContent(/^Nie udało się zapisać przypiętych odznak\. Przywróciliśmy poprzednie przypięte odznaki\.$/);
    expect(pinnedCodes()).toEqual(['a']);

    fireEvent.click(within(inline).getByRole('button', { name: 'Zamknij komunikat' }));
    expect(screen.queryByTestId('pin-message-inline')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: /^Odznaki/ }));
  });

  it('błąd zapisu, gdy otwarty jest panel INNEJ odznaki: komunikat w karcie, nie w cudzym panelu; zamknięcie tamtego panelu go nie gubi', async () => {
    let respond: (value: unknown) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => (respond = resolve))));
    render(<AchievementsProfile {...props} badges={[earned('a', 'Alfa', 1), earned('b', 'Beta'), earned('c', 'Gamma')]} />);
    fireEvent.click(card('b'));
    fireEvent.click(screen.getByRole('button', { name: 'Przypnij' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zamknij' }));
    fireEvent.click(card('c'));

    respond({ ok: false, status: 400, json: async () => ({ message: 'Osiągnięcie jest już przypięte.' }) });
    const inline = await screen.findByTestId('pin-message-inline');
    expect(inline).toHaveTextContent('Osiągnięcie jest już przypięte. Przywróciliśmy poprzednie przypięte odznaki.');
    expect(within(screen.getByRole('dialog', { name: 'Gamma' })).queryByTestId('pin-message')).not.toBeInTheDocument();

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Zamknij' }));
    expect(screen.getByTestId('pin-message-inline')).toBeInTheDocument();
  });

  it('komunikat limitu nie trafia do karty po zamknięciu panelu', () => {
    vi.stubGlobal('fetch', ok());
    render(<AchievementsProfile {...props} badges={[earned('a', 'Alfa', 1), earned('b', 'Beta', 2), earned('c', 'Gamma', 3), earned('d', 'Delta')]} />);
    fireEvent.click(card('d'));
    fireEvent.click(screen.getByRole('button', { name: 'Przypnij' }));
    expect(screen.getByTestId('pin-message')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zamknij' }));
    expect(screen.queryByTestId('pin-message-inline')).not.toBeInTheDocument();
  });

  it('udany zapis po zamknięciu panelu: bez komunikatu w karcie', async () => {
    vi.stubGlobal('fetch', ok());
    render(<AchievementsProfile {...props} badges={[earned('a', 'Alfa', 1), earned('b', 'Beta')]} />);
    fireEvent.click(card('b'));
    fireEvent.click(screen.getByRole('button', { name: 'Przypnij' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zamknij' }));
    await waitFor(() => expect(screen.getByTestId('pin-announcement')).toHaveTextContent('Beta: przypięta'));
    expect(screen.queryByTestId('pin-message-inline')).not.toBeInTheDocument();
  });

  it('układ D-341: ścieżka i tytuł, baner z poziomem, przyciskiem i kafelkami, „Działania” | „Doświadczenie” i „Odznaki”; bez danych - bez poziomu i doświadczenia', () => {
    const { unmount } = render(
      <AchievementsProfile
        {...props}
        badges={[]}
        overview={{ xp: 300, level: 2, nextLevelXp: 450, currentLevelProgressPercent: 40 }}
        rank={7}
        courses={[
          {
            assignmentId: 'a1',
            courseId: 'c1',
            title: 'Vishing',
            category: 'EMAIL_SECURITY',
            durationMinutes: 5,
            mandatory: true,
            status: 'IN_PROGRESS',
            score: null,
            dueDate: null,
            completedAt: null,
            currentBlockIndex: 2,
            totalBlocks: 10,
          },
        ]}
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Osiągnięcia' })).toBeInTheDocument();
    const crumbs = within(screen.getByRole('navigation', { name: 'Ścieżka nawigacji' }));
    expect(crumbs.getByRole('link', { name: 'Szkolenia' })).toHaveAttribute('href', '/courses');
    expect(crumbs.getByText('Osiągnięcia')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { level: 2, name: 'Poziom 2 · Nowicjusz' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kontynuuj „Vishing”' })).toBeInTheDocument();
    expect(screen.getByText('#7')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Doświadczenie' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Działania' })).toBeInTheDocument();
    expect(screen.getByText('Historia postępów')).toBeInTheDocument();
    unmount();
    render(<AchievementsProfile {...props} badges={[]} />);
    expect(screen.queryByRole('heading', { name: /^Poziom/ })).not.toBeInTheDocument();
    expect(screen.queryByText('W firmie')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Doświadczenie' })).not.toBeInTheDocument();
    expect(screen.getByText('Brak osiągnięć do wyświetlenia.')).toBeInTheDocument();
  });
});
