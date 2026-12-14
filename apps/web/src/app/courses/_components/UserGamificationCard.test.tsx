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
  it('D-339: „Twój postęp”, poziom, „XP / próg” po polsku, „X XP do Poziomu N+1” i link „Wszystkie osiągnięcia”', () => {
    render(<UserGamificationCard overview={overview} />);

    expect(screen.getByText('Twój postęp')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Poziom 13' })).toBeInTheDocument();
    expect(screen.getByText(/^15\s700 \/ 18\s000 XP$/)).toBeInTheDocument();
    // nextLevelXp to próg łączny: 18 000 - 15 700 = 2 300.
    // pl-PL nie grupuje liczb czterocyfrowych („2300”), pięciocyfrowe tak („15 700”).
    expect(screen.getByText(/^2\s?300 XP do Poziomu 14$/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wszystkie osiągnięcia' })).toHaveAttribute('href', '/courses/achievements');
  });

  it('XP ponad próg (dane w trakcie przeliczenia) - „0 XP do Poziomu”, nigdy ujemne', () => {
    render(<UserGamificationCard overview={{ ...overview, xp: 18500 }} />);
    expect(screen.getByText(/^0 XP do Poziomu 14$/)).toBeInTheDocument();
  });

  it('jeden pasek postępu do następnego poziomu, z nazwą i zaokrągloną wartością', () => {
    render(<UserGamificationCard overview={overview} />);

    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveAccessibleName('Postęp do poziomu 14');
    expect(bars[0]).toHaveAttribute('aria-valuenow', '52');
  });

  it('wyłącznie przypięte odznaki, w kolejności przypięcia (D-268); bez przypiętych - bez listy, z podpowiedzią', () => {
    const { unmount } = render(<UserGamificationCard overview={overview} pinned={[pin('b'), pin('a')]} />);
    const list = screen.getByRole('list', { name: 'Przypięte odznaki' });
    expect(Array.from(list.querySelectorAll('img')).map((img) => img.getAttribute('alt'))).toEqual(['Odznaka b', 'Odznaka a']);
    expect(screen.queryByAltText('first-case-closed')).not.toBeInTheDocument();
    unmount();

    render(<UserGamificationCard overview={overview} />);
    expect(screen.queryByRole('list', { name: 'Przypięte odznaki' })).not.toBeInTheDocument();
    expect(screen.getByText('Przypnij odznaki na stronie osiągnięć.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wszystkie osiągnięcia' })).toBeInTheDocument();
  });

  it('bez avatara i bez zmiany avatara (avatar na stronie osiągnięć, zmiana w ustawieniach konta)', () => {
    render(<UserGamificationCard overview={overview} />);
    expect(screen.queryByRole('img', { name: 'Avatar' })).not.toBeInTheDocument();
    expect(screen.queryByText(/zmień avatar/i)).not.toBeInTheDocument();
  });
});
