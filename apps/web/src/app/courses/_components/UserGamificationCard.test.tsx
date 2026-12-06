import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import UserGamificationCard from './UserGamificationCard';
import type { GamificationOverview, PinnedAchievement } from '@/lib/gamification-types';

const badge = (code: string, unlockedAt: string) => ({ code, title: code, description: 'x', icon: 'osiagniecie-pierwsza-sprawa', xpReward: 50, unlockedAt });

const overview: GamificationOverview = {
  avatarUrl: 'fox',
  xp: 150,
  level: 2,
  nextLevelXp: 400,
  currentLevelProgressPercent: 25,
  badges: [badge('first-case-closed', '2026-09-28T00:00:00.000Z'), badge('second', '2026-09-29T00:00:00.000Z')],
};

const pin = (code: string): PinnedAchievement => ({ code, title: `Odznaka ${code}`, icon: 'pl/osiagniecie-pierwsza-sprawa', rank: null });

describe('UserGamificationCard', () => {
  it('pokazuje poziom i link do osiągnięć - bez XP, „ile brakuje” i licznika odznak (D-268)', () => {
    render(<UserGamificationCard overview={overview} />);

    expect(screen.getByText('Poziom 2')).toBeInTheDocument();
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Jeszcze/)).not.toBeInTheDocument();
    expect(screen.queryByText('Odznaki')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wszystkie osiągnięcia' })).toHaveAttribute('href', '/courses/achievements');
  });

  it('pierścień poziomu jest paskiem postępu z nazwą i wartością (jeden, bez drugiego paska z tym samym procentem)', () => {
    render(<UserGamificationCard overview={overview} />);

    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveAccessibleName('Postęp do poziomu 3');
    expect(bars[0]).toHaveAttribute('aria-valuenow', '25');
  });

  it('pokazuje ukończone moduły, gdy strona poda liczby; bez nieaktywnego „Wystaw certyfikat”', () => {
    render(<UserGamificationCard overview={overview} completedCourses={2} totalCourses={5} />);

    expect(screen.getByText('Ukończone moduły')).toBeInTheDocument();
    expect(screen.getByText('2 z 5')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /certyfikat/i })).not.toBeInTheDocument();
  });

  it('pokazuje wyłącznie przypięte odznaki, w kolejności przypięcia (D-268)', () => {
    render(<UserGamificationCard overview={overview} pinned={[pin('b'), pin('a')]} />);

    const list = screen.getByRole('list', { name: 'Przypięte odznaki' });
    expect(Array.from(list.querySelectorAll('img')).map((img) => img.getAttribute('alt'))).toEqual(['Odznaka b', 'Odznaka a']);
    // Zdobyte, ale nieprzypięte odznaki z `overview.badges` się nie pokazują.
    expect(screen.queryByAltText('first-case-closed')).not.toBeInTheDocument();
  });

  it('bez przypiętych odznak - bez listy; bez żadnej odznaki zachęca do zdobywania', () => {
    const { unmount } = render(<UserGamificationCard overview={overview} />);
    expect(screen.queryByRole('list', { name: 'Przypięte odznaki' })).not.toBeInTheDocument();
    unmount();

    render(<UserGamificationCard overview={{ ...overview, badges: [] }} />);
    expect(screen.getByRole('link', { name: 'Zobacz, co możesz zdobyć' })).toBeInTheDocument();
  });

  it('pokazuje avatar użytkownika, ale BEZ możliwości zmiany (ta jest w ustawieniach konta)', () => {
    render(<UserGamificationCard overview={overview} />);

    expect(screen.getByRole('img', { name: 'Avatar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /zmień avatar/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/zmień avatar/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
