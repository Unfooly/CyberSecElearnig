import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import UserGamificationCard from './UserGamificationCard';
import type { GamificationOverview, PinnedAchievement } from '@/lib/gamification-types';

const badge = (code: string, unlockedAt: string) => ({ code, title: code, description: 'x', icon: 'osiagniecie-pierwsza-sprawa', xpReward: 50, unlockedAt });

const overview: GamificationOverview = {
  avatarUrl: null,
  xp: 15700,
  level: 13,
  nextLevelXp: 18000,
  currentLevelProgressPercent: 52.4,
  badges: [badge('first-case-closed', '2026-09-28T00:00:00.000Z'), badge('second', '2026-09-29T00:00:00.000Z')],
};

const pin = (code: string): PinnedAchievement => ({ code, title: `Odznaka ${code}`, icon: 'pl/osiagniecie-pierwsza-sprawa', rank: null });

describe('UserGamificationCard - „Twój profil” (D-340)', () => {
  it('nagłówek, awatar z inicjałami, imię, „Poziom N · nazwa”, „Do Poziomu N+1: X XP”, „XP / próg” i „Zobacz osiągnięcia”', () => {
    render(<UserGamificationCard overview={overview} name="Jakub P." />);

    expect(screen.getByRole('heading', { level: 2, name: 'Twój profil' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Twój avatar' })).toHaveTextContent('JP');
    expect(screen.getByText('Jakub P.')).toBeInTheDocument();
    expect(screen.getByText('Poziom 13 · Analityk')).toBeInTheDocument();
    // D-343 etap 3: neutralna pigułka z ramką; osobne klasy (sklejone „text-ink[...]” Tailwind po cichu pomija).
    expect(screen.getByText('Poziom 13 · Analityk')).toHaveClass('border', 'text-ink', 'tabular-nums');
    expect(screen.getByText('Poziom 13 · Analityk')).not.toHaveClass('bg-accent-soft');
    // nextLevelXp to próg łączny: 18 000 - 15 700 = 2 300 (pl-PL nie grupuje liczb czterocyfrowych).
    expect(screen.getByText(/^Do Poziomu 14: 2\s?300 XP$/)).toBeInTheDocument();
    expect(screen.getByText(/^15\s700 \/ 18\s000 XP$/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zobacz osiągnięcia' })).toHaveAttribute('href', '/courses/achievements');
  });

  it('XP ponad próg (dane w trakcie przeliczenia) - „Do Poziomu: 0 XP”, nigdy ujemne', () => {
    render(<UserGamificationCard overview={{ ...overview, xp: 18500 }} />);
    expect(screen.getByText(/^Do Poziomu 14: 0 XP$/)).toBeInTheDocument();
  });

  it('statystyki tylko z danymi: miejsce w firmie, gdy jest ranking; zawsze XP', () => {
    const { container, unmount } = render(<UserGamificationCard overview={overview} rank={3} />);
    const stats = within(container.querySelector('dl') as HTMLElement);
    expect(stats.getByText('#3')).toBeInTheDocument();
    expect(stats.getByText('w firmie')).toBeInTheDocument();
    expect(stats.getByText(/^15\s700$/)).toBeInTheDocument();
    unmount();

    render(<UserGamificationCard overview={overview} />);
    expect(screen.queryByText('w firmie')).not.toBeInTheDocument();
  });

  it.each([
    [1, '1 dzień nauki z rzędu'],
    [4, '4 dni nauki z rzędu'],
    [22, '22 dni nauki z rzędu'],
  ])('D-345: seria %i - „%s”', (streak, text) => {
    render(<UserGamificationCard overview={overview} streak={streak} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it.each([0, null, undefined])('D-345: bez licznika, gdy serii nie ma (%s)', (streak) => {
    render(<UserGamificationCard overview={overview} streak={streak} />);
    expect(screen.queryByText(/nauki z rzędu/)).not.toBeInTheDocument();
  });

  it('jeden pasek postępu do następnego poziomu, z nazwą i zaokrągloną wartością', () => {
    render(<UserGamificationCard overview={overview} />);

    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveAccessibleName('Postęp do poziomu 14');
    expect(bars[0]).toHaveAttribute('aria-valuenow', '52');
  });

  it('„Osiągnięcia (X z Y)”, gdy przyszła lista; bez listy - sam nagłówek', () => {
    const { unmount } = render(<UserGamificationCard overview={overview} badges={{ unlocked: 3, total: 8 }} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Osiągnięcia (3 z 8)' })).toBeInTheDocument();
    unmount();

    render(<UserGamificationCard overview={overview} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Osiągnięcia' })).toBeInTheDocument();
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
  });

  it('bez imienia: bez linii z imieniem, awatar z ikoną domyślną', () => {
    render(<UserGamificationCard overview={overview} />);
    const avatar = screen.getByRole('img', { name: 'Twój avatar' });
    expect(avatar).not.toHaveTextContent(/\w/);
    expect(avatar.querySelector('svg')).not.toBeNull();
    expect(screen.queryByText(/zmień avatar/i)).not.toBeInTheDocument();
  });
});
