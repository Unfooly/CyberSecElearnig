import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import UserGamificationCard from './UserGamificationCard';
import type { GamificationOverview, PinnedAchievement } from '@/lib/gamification-types';

const badge = (code: string, unlockedAt: string) => ({ code, title: code, description: 'x', icon: 'osiagniecie-pierwsza-sprawa', xpReward: 50, unlockedAt });

const overview: GamificationOverview = {
  avatarUrl: 'fox',
  xp: 15700,
  level: 13,
  nextLevelXp: 18000,
  currentLevelProgressPercent: 52.4,
  badges: [badge('first-case-closed', '2026-09-28T00:00:00.000Z'), badge('second', '2026-09-29T00:00:00.000Z')],
};

const pin = (code: string): PinnedAchievement => ({ code, title: `Odznaka ${code}`, icon: 'pl/osiagniecie-pierwsza-sprawa', rank: null });

describe('UserGamificationCard (makieta „start”, D-306)', () => {
  it('numer poziomu, nagłówek „Poziom N”, XP po polsku (spacja tysięcy) i link „Osiągnięcia”', () => {
    render(<UserGamificationCard overview={overview} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Poziom 13' })).toBeInTheDocument();
    expect(screen.getByText(/^15\s700 XP$/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Osiągnięcia' })).toHaveAttribute('href', '/courses/achievements');
    // Bez „ile brakuje” i licznika odznak (D-268).
    expect(screen.queryByText(/Jeszcze/)).not.toBeInTheDocument();
  });

  it('jeden pasek postępu do następnego poziomu, z nazwą i zaokrągloną wartością', () => {
    render(<UserGamificationCard overview={overview} />);

    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveAccessibleName('Postęp do poziomu 14');
    expect(bars[0]).toHaveAttribute('aria-valuenow', '52');
  });

  it('„Ukończone moduły X z Y”, gdy strona poda liczby; bez liczb - bez wiersza', () => {
    const { unmount } = render(<UserGamificationCard overview={overview} completedCourses={4} totalCourses={5} />);
    expect(screen.getByText('Ukończone moduły')).toBeInTheDocument();
    expect(screen.getByText('4 z 5')).toBeInTheDocument();
    unmount();

    const { unmount: unmountNone } = render(<UserGamificationCard overview={overview} />);
    expect(screen.queryByText('Ukończone moduły')).not.toBeInTheDocument();
    unmountNone();

    render(<UserGamificationCard overview={overview} completedCourses={0} totalCourses={0} />);
    expect(screen.queryByText('Ukończone moduły')).not.toBeInTheDocument();
  });

  it('wyłącznie przypięte odznaki, w kolejności przypięcia (D-268); bez przypiętych - bez listy', () => {
    const { unmount } = render(<UserGamificationCard overview={overview} pinned={[pin('b'), pin('a')]} />);
    const list = screen.getByRole('list', { name: 'Przypięte odznaki' });
    expect(Array.from(list.querySelectorAll('img')).map((img) => img.getAttribute('alt'))).toEqual(['Odznaka b', 'Odznaka a']);
    expect(screen.queryByAltText('first-case-closed')).not.toBeInTheDocument();
    unmount();

    render(<UserGamificationCard overview={overview} />);
    expect(screen.queryByRole('list', { name: 'Przypięte odznaki' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Osiągnięcia' })).toBeInTheDocument();
  });

  it('bez avatara i bez zmiany avatara (avatar na stronie osiągnięć, zmiana w ustawieniach konta)', () => {
    render(<UserGamificationCard overview={overview} />);
    expect(screen.queryByRole('img', { name: 'Avatar' })).not.toBeInTheDocument();
    expect(screen.queryByText(/zmień avatar/i)).not.toBeInTheDocument();
  });
});
