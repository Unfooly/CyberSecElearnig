import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Leaderboard, LeaderboardEntry } from '@/lib/gamification-types';
import RankingBoard from './RankingBoard';
import RankingView from './RankingView';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const flawless = { code: 'flawless-case', title: 'Flawless Case', icon: 'osiagniecie-perfekcyjne-sledztwo', rank: 'LEGENDARY' as const };
const first = { code: 'first-case-closed', title: 'First Case Closed', icon: 'osiagniecie-pierwsza-sprawa', rank: 'MILESTONE' as const };
const entry = (rank: number, userId: string, firstName: string, overrides: Partial<LeaderboardEntry> = {}): LeaderboardEntry => ({
  rank,
  userId,
  firstName,
  lastName: 'Kowal',
  lastInitial: 'K',
  avatarUrl: null,
  level: 10 - rank,
  xp: 20000 - rank * 1000,
  modules: { completed: 3, total: 8 },
  pinned: [],
  department: 'Sprzedaż',
  ...overrides,
});
const TOP = [
  entry(1, 'u1', 'Marta', { pinned: [flawless, first] }),
  entry(2, 'u2', 'Jan'),
  entry(2, 'u3', 'Ewa'),
  entry(4, 'u4', 'Tomasz', { department: null }),
  entry(5, 'u5', 'Adrian', { department: null }),
  entry(6, 'u6', 'Iga'),
];
const board = (overrides: Partial<Leaderboard> = {}): Leaderboard => ({
  enabled: true,
  available: true,
  total: 42,
  departments: [
    { id: 'd1', name: 'IT' },
    { id: 'd2', name: 'Sprzedaż' },
  ],
  top: TOP,
  me: TOP[3],
  ...overrides,
});

describe('RankingBoard (D-346)', () => {
  it('1. miejsce w szerokiej karcie, trzy następne w kartach, od piątej osoby tabela; pełne nazwiska i nazwy poziomów', () => {
    render(<RankingBoard leaderboard={board()} currentUserId="u4" />);
    const leader = screen.getByTestId('leader-card');
    expect(leader).toHaveTextContent(/Miejsce 1.*Marta Kowal.*Sprzedaż.*Poziom 9 · Obserwator.*19\s000 XP.*3\/8 modułów/);
    const cards = screen.getAllByTestId('place-card');
    expect(cards.map((card) => within(card).getByTestId('leaderboard-name').textContent)).toEqual(['Jan Kowal', 'Ewa Kowal', 'Tomasz Kowal']);
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Pozycja#', 'Pracownik', 'Dział', 'Moduły', 'Punkty XP']);
    const rows = screen.getAllByTestId('ranking-row');
    expect(rows.map((row) => within(row).getByTestId('leaderboard-name').textContent)).toEqual(['Adrian Kowal', 'Iga Kowal']);
    // Brak działu (poniżej 5 osób) - kreska.
    expect(rows[0]).toHaveTextContent('–');
    expect(rows[1]).toHaveTextContent('3 / 8');
  });

  it('medal i numer z miejsca, nie z kolejności: remis na 2. miejscu to dwa srebrne medale, potem #4', () => {
    render(<RankingBoard leaderboard={board()} currentUserId="u4" />);
    expect(screen.getAllByTestId('medal').map((medal) => medal.getAttribute('data-place'))).toEqual(['1', '2', '2', '4']);
  });

  it('konto bez nazwiska - imię z inicjałem', () => {
    render(<RankingBoard leaderboard={board({ top: [entry(1, 'u1', 'J', { lastName: null })], me: null })} currentUserId="x" />);
    expect(screen.getByTestId('leaderboard-name')).toHaveTextContent('J K.');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('„Ty” tylko na własnym wpisie (karta albo wiersz)', () => {
    const { rerender } = render(<RankingBoard leaderboard={board()} currentUserId="u4" />);
    expect(screen.getByText('Ty').closest('li')).toHaveAttribute('data-me', 'true');
    rerender(<RankingBoard leaderboard={board({ me: TOP[4] })} currentUserId="u5" />);
    expect(screen.getByText('Ty').closest('tr')).toHaveAttribute('data-me', 'true');
    // D-343: własny wiersz na neutralnym szarym tle, nie na fioletowym.
    expect(screen.getByText('Ty').closest('tr')!.querySelector('td')).toHaveClass('bg-hover');
  });

  it('osoba poza dwudziestką: separator i własny wiersz na końcu', () => {
    const me = entry(25, 'me', 'Ola', { xp: 20 });
    render(<RankingBoard leaderboard={board({ me })} currentUserId="me" />);
    const rows = screen.getAllByTestId('ranking-row');
    expect(rows[rows.length - 1]).toHaveTextContent(/25.*Ola Kowal.*Ty/);
    expect(screen.getByText('⋯')).toBeInTheDocument();
  });

  it('seria tylko na WŁASNEJ karcie 1. miejsca; zero i brak danych - bez serii', () => {
    const { rerender } = render(<RankingBoard leaderboard={board({ me: TOP[0] })} currentUserId="u1" streak={4} />);
    expect(screen.getByTestId('leader-streak')).toHaveTextContent('4 dni serii');
    rerender(<RankingBoard leaderboard={board({ me: TOP[0] })} currentUserId="u1" streak={1} />);
    expect(screen.getByTestId('leader-streak')).toHaveTextContent('1 dzień serii');
    for (const [userId, streak] of [['u2', 4], ['u1', 0], ['u1', null]] as const) {
      rerender(<RankingBoard leaderboard={board()} currentUserId={userId} streak={streak} />);
      expect(screen.queryByTestId('leader-streak')).not.toBeInTheDocument();
    }
  });

  it('przypięte odznaki: miniatury z nazwą, stuknięcie pokazuje nazwę', () => {
    render(<RankingBoard leaderboard={board()} currentUserId="u4" />);
    const card = screen.getByTestId('leader-card');
    const badges = within(card).getAllByTestId('pinned-badge');
    expect(badges.map((badge) => badge.getAttribute('title'))).toEqual(['Flawless Case', 'First Case Closed']);
    fireEvent.click(badges[0]);
    expect(within(card).getByRole('tooltip')).toHaveTextContent('Flawless Case');
  });

  it('pusty ranking: komunikat zależny od okresu', () => {
    const { rerender } = render(<RankingBoard leaderboard={board({ top: [], me: null })} currentUserId="u1" />);
    expect(screen.getByText('Ranking jest jeszcze pusty')).toBeInTheDocument();
    rerender(<RankingBoard leaderboard={board({ top: [], me: null })} currentUserId="u1" period="week" />);
    expect(screen.getByText('W tym tygodniu nikt jeszcze nie zdobył XP')).toBeInTheDocument();
    expect(screen.queryByTestId('leader-card')).not.toBeInTheDocument();
  });
});

describe('RankingView: baner i filtry (D-346)', () => {
  beforeEach(() => push.mockClear());
  const view = (leaderboard: Leaderboard, filter?: Parameters<typeof RankingView>[0]['filter']) =>
    render(<RankingView leaderboard={leaderboard} currentUserId="u4" quarter={null} all={null} filter={filter} />);

  it('baner z tytułem i własną pozycją; „#4 z 42” w pasku; informacja, co widzą inni', () => {
    view(board());
    expect(screen.getByRole('heading', { level: 1, name: 'Ranking firmowy' })).toBeInTheDocument();
    expect(screen.getByTestId('ranking-my-position')).toHaveTextContent(/Twoja pozycja: #4 · 16\s000 XP/);
    expect(screen.getByTestId('ranking-position')).toHaveTextContent('Twoja pozycja: #4 z 42');
    expect(screen.getByTestId('ranking-privacy')).toHaveTextContent('imię i nazwisko');
  });

  it('okres to linki zachowujące dział; wybór działu zachowuje okres', () => {
    view(board(), { period: 'month', departmentId: 'd1' });
    const periods = within(screen.getByRole('navigation', { name: 'Okres rankingu' })).getAllByRole('link');
    expect(periods.map((link) => [link.textContent, link.getAttribute('href'), link.getAttribute('aria-current')])).toEqual([
      ['Cały czas', '/courses/ranking?dzial=d1', null],
      ['Ten miesiąc', '/courses/ranking?okres=miesiac&dzial=d1', 'true'],
      ['Ten tydzień', '/courses/ranking?okres=tydzien&dzial=d1', null],
    ]);
    const select = screen.getByRole('combobox', { name: 'Dział' });
    expect(select).toHaveValue('d1');
    fireEvent.change(select, { target: { value: 'd2' } });
    expect(push).toHaveBeenLastCalledWith('/courses/ranking?okres=miesiac&dzial=d2', { scroll: false });
    fireEvent.change(select, { target: { value: '' } });
    expect(push).toHaveBeenLastCalledWith('/courses/ranking?okres=miesiac', { scroll: false });
  });

  it('brak XP w okresie: bez pigułki i bez pozycji, przełącznik zostaje', () => {
    view(board({ top: [], me: null }), { period: 'week', departmentId: null });
    expect(screen.queryByTestId('ranking-my-position')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ranking-position')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Okres rankingu' })).toBeInTheDocument();
  });

  it('dział z adresu spoza listy: komunikat i lista, z której można wybrać inny', () => {
    view(board({ available: false, total: 0, top: [], me: null }), { period: 'all', departmentId: 'stary' });
    expect(screen.getByTestId('ranking-unavailable')).toHaveTextContent('Ten dział nie ma rankingu');
    expect(screen.getByRole('combobox', { name: 'Dział' })).toHaveDisplayValue('Niedostępny dział');
  });

  it('bez działów od 5 osób - bez listy działów', () => {
    view(board({ departments: [] }));
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});
