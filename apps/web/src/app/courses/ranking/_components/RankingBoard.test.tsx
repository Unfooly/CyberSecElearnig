import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Leaderboard, LeaderboardEntry } from '@/lib/gamification-types';
import RankingBoard from './RankingBoard';

const flawless = { code: 'flawless-case', title: 'Flawless Case', icon: 'osiagniecie-perfekcyjne-sledztwo', rank: 'LEGENDARY' as const };
const first = { code: 'first-case-closed', title: 'First Case Closed', icon: 'osiagniecie-pierwsza-sprawa', rank: 'MILESTONE' as const };
const entry = (rank: number, userId: string, firstName: string, overrides: Partial<LeaderboardEntry> = {}): LeaderboardEntry => ({
  rank,
  userId,
  firstName,
  lastInitial: 'K',
  avatarUrl: null,
  level: 10 - rank,
  xp: 20000 - rank * 1000,
  pinned: [],
  department: 'Sprzedaż',
  ...overrides,
});
const TOP = [
  entry(1, 'u1', 'Marta', { pinned: [flawless, first] }),
  entry(2, 'u2', 'Jan'),
  entry(2, 'u3', 'Ewa'),
  entry(4, 'u4', 'Tomasz', { department: null }),
  entry(5, 'u5', 'Adrian'),
];
const board = (overrides: Partial<Leaderboard> = {}): Leaderboard => ({ enabled: true, available: true, top: TOP, me: TOP[3], ...overrides });

describe('RankingBoard (D-310)', () => {
  it('miejsca 1-3 jako karty podium, od 4. wiersze tabeli; remis - to samo miejsce', () => {
    render(<RankingBoard leaderboard={board()} currentUserId="u4" />);
    const podium = screen.getAllByTestId('podium-card');
    expect(podium).toHaveLength(3);
    expect(podium.map((card) => card.textContent)).toEqual([
      expect.stringMatching(/^Miejsce 1.*Marta K\..*Poziom 9 · Sprzedaż.*19\s000 XP/),
      expect.stringMatching(/^Miejsce 2.*Jan K\./),
      expect.stringMatching(/^Miejsce 2.*Ewa K\./),
    ]);
    const rows = screen.getAllByTestId('ranking-row');
    expect(rows.map((row) => within(row).getByTestId('leaderboard-name').textContent)).toEqual(['Tomasz K.', 'Adrian K.']);
    expect(within(screen.getByRole('table')).getByRole('columnheader', { name: 'Dział' })).toBeInTheDocument();
  });

  it('dział przy wpisie; brak działu (mały dział) - kreska', () => {
    render(<RankingBoard leaderboard={board()} currentUserId="u4" />);
    const [tomasz, adrian] = screen.getAllByTestId('ranking-row');
    expect(tomasz).toHaveTextContent('–');
    expect(adrian).toHaveTextContent('Sprzedaż');
  });

  it('„Ty” wyróżniony tylko na własnym wpisie (karta podium albo wiersz)', () => {
    const { rerender } = render(<RankingBoard leaderboard={board()} currentUserId="u4" />);
    expect(screen.getAllByText('Ty')).toHaveLength(1);
    expect(screen.getByText('Ty').closest('tr')).toHaveAttribute('data-me', 'true');
    // D-343 etap 3: własny wiersz na neutralnym szarym tle, nie na fioletowym.
    const myCell = screen.getByText('Ty').closest('tr')!.querySelector('td, th')!;
    expect(myCell).toHaveClass('bg-hover');
    expect(myCell).not.toHaveClass('bg-accent-soft');

    rerender(<RankingBoard leaderboard={board({ me: TOP[0] })} currentUserId="u1" />);
    expect(screen.getAllByText('Ty')).toHaveLength(1);
    expect(screen.getByText('Ty').closest('li')).toHaveAttribute('data-me', 'true');
  });

  it('osoba poza dziesiątką: separator i własny wiersz na końcu', () => {
    const me = entry(15, 'me', 'Ola', { xp: 20 });
    render(<RankingBoard leaderboard={board({ me })} currentUserId="me" />);
    const rows = screen.getAllByTestId('ranking-row');
    expect(rows[rows.length - 1]).toHaveTextContent(/15.*Ola K\..*Ty/);
    expect(rows[rows.length - 1]).toHaveAttribute('data-me', 'true');
  });

  it('przypięte odznaki: miniatury z nazwą, stuknięcie pokazuje nazwę', () => {
    render(<RankingBoard leaderboard={board()} currentUserId="u4" />);
    const card = screen.getAllByTestId('podium-card')[0];
    const badges = within(card).getAllByTestId('pinned-badge');
    expect(badges.map((badge) => badge.getAttribute('title'))).toEqual(['Flawless Case', 'First Case Closed']);
    fireEvent.click(badges[0]);
    expect(within(card).getByRole('tooltip')).toHaveTextContent('Flawless Case');
  });

  it('podium (D-319): puchar w kolorze miejsca zamiast cyfry (remis - ten sam), mocniejsza neutralna ramka 1. miejsca i własnej karty (D-343)', () => {
    render(<RankingBoard leaderboard={board({ me: TOP[2] })} currentUserId="u3" />);
    const trophies = screen.getAllByTestId('podium-trophy');
    expect(trophies.map((trophy) => trophy.getAttribute('data-place'))).toEqual(['1', '2', '2']);
    expect(trophies[0]).toHaveTextContent('Miejsce 1');
    expect(trophies.map((trophy) => trophy.getAttribute('title'))).toEqual(['Miejsce 1', 'Miejsce 2', 'Miejsce 2']);
    const cards = screen.getAllByTestId('podium-card');
    expect(cards.map((card) => card.getAttribute('data-highlighted'))).toEqual(['true', null, 'true']);
    expect(cards[0]).toHaveClass('border-border-strong');
    expect(cards[1]).toHaveClass('border-border');
    cards.forEach((card) => expect(card.className).not.toMatch(/border-accent|shadow-/));
  });

  it('tabela w jednej karcie: nagłówek z #, linie między wierszami, stopka z licznikiem bez paginacji', () => {
    render(<RankingBoard leaderboard={board()} currentUserId="u4" />);
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['# Miejsce', 'Pracownik', 'Dział', 'Poziom', 'Odznaki', 'XP']);
    expect(table.querySelector('tbody')).toHaveClass('divide-y');
    expect(screen.getByTestId('ranking-count')).toHaveTextContent('Pierwsza dziesiątka organizacji');
    expect(screen.queryByRole('button', { name: /Następna|Poprzednia/ })).not.toBeInTheDocument();
  });

  it('wyszukiwarka filtruje wiersze tabeli po imieniu i dziale (bez polskich znaków i wielkości liter); brak wyników - komunikat', () => {
    const me = entry(15, 'me', 'Łucja', { xp: 20, department: 'Księgowość' });
    render(<RankingBoard leaderboard={board({ me })} currentUserId="me" />);
    const search = screen.getByRole('searchbox', { name: 'Szukaj pracownika' });
    expect(screen.getByTestId('ranking-count')).toHaveTextContent('Pierwsza dziesiątka organizacji i Twoje miejsce');

    fireEvent.change(search, { target: { value: 'adr' } });
    expect(screen.getAllByTestId('ranking-row').map((row) => within(row).getByTestId('leaderboard-name').textContent)).toEqual(['Adrian K.']);
    expect(screen.getByTestId('ranking-count')).toHaveTextContent('Wyświetlono 1 z 3 w tabeli');

    fireEvent.change(search, { target: { value: 'ksiegowosc' } });
    expect(screen.getAllByTestId('ranking-row')).toHaveLength(1);
    expect(screen.getByTestId('ranking-row')).toHaveAttribute('data-me', 'true');
    // Sam własny wiersz - bez separatora „⋯” nad nim.
    expect(screen.queryByText('⋯')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'lucja' } });
    expect(screen.getByTestId('ranking-row')).toHaveTextContent('Łucja K.');

    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.queryByTestId('ranking-row')).not.toBeInTheDocument();
    expect(screen.getByText('Nikt w tabeli nie pasuje do „zzz”.')).toBeInTheDocument();
    expect(screen.getByTestId('ranking-count')).toHaveTextContent('Wyświetlono 0 z 3 w tabeli');
    // Podium nie podlega filtrowi.
    expect(screen.getAllByTestId('podium-card')).toHaveLength(3);
  });

  it('wyszukiwarka, „Ty” w dziesiątce: wiersz z pigułką zostaje przy dopasowaniu, licznik bez własnego miejsca', () => {
    render(<RankingBoard leaderboard={board()} currentUserId="u4" />);
    expect(screen.getByTestId('ranking-count')).toHaveTextContent(/^Pierwsza dziesiątka organizacji$/);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Szukaj pracownika' }), { target: { value: 'tom' } });
    expect(screen.getByTestId('ranking-row')).toHaveAttribute('data-me', 'true');
    expect(screen.getByTestId('ranking-row')).toHaveTextContent('Ty');
    expect(screen.getByTestId('ranking-count')).toHaveTextContent('Wyświetlono 1 z 2 w tabeli');
  });

  it('pusty ranking - komunikat zamiast podium i tabeli', () => {
    render(<RankingBoard leaderboard={board({ top: [], me: null })} currentUserId="u1" />);
    expect(screen.getByText('Ranking jest jeszcze pusty')).toBeInTheDocument();
    expect(screen.queryByTestId('podium-card')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
