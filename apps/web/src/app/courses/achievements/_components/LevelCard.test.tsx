import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import LevelCard, { type HeroStats } from './LevelCard';

const stats: HeroStats = { badges: { unlocked: 9, total: 10 }, topCategory: { label: 'Higiena IT', percent: 67 }, rank: 1 };

describe('LevelCard - ciemny baner „Osiągnięć” (D-341)', () => {
  it('poziom, łączne XP po polsku, pasek i „Do poziomu N+1: X XP”; przycisk do następnego modułu jako jedyne pełne CTA', () => {
    render(<LevelCard overview={{ xp: 15700, level: 13, nextLevelXp: 16900, currentLevelProgressPercent: 64.4 }} next={{ courseId: 'c-1', title: 'Vishing' }} stats={stats} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Poziom 13 · Analityk' })).toBeInTheDocument();
    const banner = screen.getByTestId('level-card');
    expect(banner).toHaveTextContent(/15\s700 XP/);
    // pl-PL nie grupuje liczb czterocyfrowych (1200), pięciocyfrowe tak (15 700).
    expect(banner).toHaveTextContent(/Do poziomu 14: 1200 XP/);
    expect(screen.getByRole('progressbar', { name: 'Postęp do poziomu 14' })).toHaveAttribute('aria-valuenow', '64');
    // D-343: wypełnienie w kolorze akcentu ciemnego motywu (#8B5CF6), jednolite.
    const fill = screen.getByRole('progressbar', { name: 'Postęp do poziomu 14' }).querySelector('[data-progress-fill]')!;
    expect(fill).toHaveClass('bg-[#8B5CF6]');
    expect(fill.className).not.toMatch(/gradient|purple/);
    expect(screen.getByRole('link', { name: 'Kontynuuj „Vishing”' })).toHaveAttribute('href', '/courses/c-1');
    expect(screen.getByRole('img', { name: 'Twój avatar' })).toBeInTheDocument();
  });

  it('kafelki: odznaki, najmocniejsza kategoria, miejsce w firmie (wartość i podpis w liście opisów)', () => {
    render(<LevelCard overview={null} stats={stats} />);
    const tiles = within(screen.getByTestId('level-card').querySelector('dl') as HTMLElement);
    // „Najmocniejsza:” - bez kontekstu kafelek wyglądałby jak postęp jedynej kategorii (review D-341).
    expect(tiles.getAllByRole('term').map((term) => term.textContent)).toEqual(['Zdobyte odznaki', 'Najmocniejsza: Higiena IT', 'W firmie']);
    expect(tiles.getAllByRole('definition').map((value) => value.textContent)).toEqual(['9 z 10', '67%', '#1']);
  });

  it('układ: obok siebie dopiero od 2xl (przy lg/xl z menu kafelki szły pod spód); telefon - kafelek w wierszu; od 2xl stała szerokość kafelków', () => {
    render(<LevelCard overview={{ xp: 10, level: 1, nextLevelXp: 100, currentLevelProgressPercent: 10 }} stats={stats} />);
    const dl = screen.getByTestId('level-card').querySelector('dl') as HTMLElement;
    expect(dl.parentElement).toHaveClass('flex-col', '2xl:flex-row');
    expect(dl.parentElement).not.toHaveClass('lg:flex-row');
    expect(dl).toHaveClass('grid-cols-1', 'sm:grid-cols-3', '2xl:w-[26rem]');
    // Kategoria w osobnej linii pod „Najmocniejsza” - skraca się sama nazwa, nie prefiks (review D-341, runda 2).
    const category = within(dl).getAllByRole('term')[1];
    expect(within(category).getByText('Higiena IT')).toHaveClass('block', 'truncate');
    expect(within(category).getByText('Najmocniejsza', { exact: false })).not.toHaveClass('truncate');
  });

  it('długi tytuł modułu w przycisku skraca się wielokropkiem (przycisk nie łamie linii), nazwa dostępna pełna', () => {
    const title = 'Bezpieczne korzystanie z poczty elektronicznej';
    render(<LevelCard overview={null} next={{ courseId: 'c-9', title }} stats={stats} />);
    const link = screen.getByRole('link', { name: `Kontynuuj „${title}”` });
    expect(link).toHaveClass('max-w-full');
    expect(within(link).getByText(`„${title}”`)).toHaveClass('min-w-0', 'truncate');
  });

  it('bez kategorii i rankingu - tylko kafelek odznak, siatka bez pustych kolumn; bez danych poziomu - bez nagłówka „Poziom”', () => {
    render(<LevelCard overview={null} stats={{ badges: { unlocked: 0, total: 4 }, topCategory: null, rank: null }} />);
    const dl = screen.getByTestId('level-card').querySelector('dl') as HTMLElement;
    expect(within(dl).getAllByRole('term')).toHaveLength(1);
    expect(dl).toHaveClass('grid-cols-1');
    expect(screen.queryByRole('heading', { name: /^Poziom/ })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Twój postęp' })).toBeInTheDocument();
  });

  it('XP ponad próg - 0 XP brakujących, procent obcięty do 0-100; bez modułu - bez przycisku; nieotwarty moduł - „Zacznij”', () => {
    const { unmount } = render(<LevelCard overview={{ xp: 520, level: 3, nextLevelXp: 500, currentLevelProgressPercent: 130 }} stats={stats} />);
    expect(screen.getByTestId('level-card')).toHaveTextContent(/Do poziomu 4: 0 XP/);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    unmount();
    const notStarted = render(
      <LevelCard overview={{ xp: 0, level: 1, nextLevelXp: 100, currentLevelProgressPercent: 0 }} next={{ courseId: 'c-2', title: 'Vishing', started: false }} stats={stats} />,
    );
    expect(screen.getByRole('link', { name: 'Zacznij „Vishing”' })).toHaveAttribute('href', '/courses/c-2');
    notStarted.unmount();
    render(<LevelCard overview={{ xp: 0, level: 1, nextLevelXp: 100, currentLevelProgressPercent: -5 }} stats={stats} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });
});
