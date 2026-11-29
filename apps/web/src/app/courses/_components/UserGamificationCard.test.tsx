import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import UserGamificationCard from './UserGamificationCard';
import type { GamificationOverview } from '@/lib/gamification-types';

const badge = (code: string, unlockedAt: string) => ({ code, title: code, description: 'x', icon: 'osiagniecie-pierwsza-sprawa', xpReward: 50, unlockedAt });

const overview: GamificationOverview = {
  avatarUrl: 'fox',
  xp: 150,
  level: 2,
  nextLevelXp: 400,
  currentLevelProgressPercent: 25,
  badges: [badge('first-case-closed', '2026-09-28T00:00:00.000Z')],
};

describe('UserGamificationCard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('pokazuje poziom, XP, ile brakuje do następnego poziomu i link do osiągnięć (D-222)', () => {
    render(<UserGamificationCard overview={overview} />);

    expect(screen.getByText('Poziom 2')).toBeInTheDocument();
    expect(screen.getByText('150 XP')).toBeInTheDocument();
    expect(screen.getByText('Jeszcze 250 XP do poziomu 3')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wszystkie osiągnięcia (1)' })).toHaveAttribute('href', '/courses/achievements');
  });

  it('pierścień poziomu jest paskiem postępu z nazwą i wartością (jeden, bez drugiego paska z tym samym procentem)', () => {
    render(<UserGamificationCard overview={overview} />);

    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveAccessibleName('Postęp do poziomu 3');
    expect(bars[0]).toHaveAttribute('aria-valuenow', '25');
  });

  it('pokazuje zamknięte sprawy, gdy strona poda liczby; bez nieaktywnego „Wystaw certyfikat”', () => {
    render(<UserGamificationCard overview={overview} completedCourses={2} totalCourses={5} />);

    expect(screen.getByText('Ukończone moduły')).toBeInTheDocument();
    expect(screen.getByText('2 z 5')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /certyfikat/i })).not.toBeInTheDocument();
  });

  it('ostatnie odznaki od najnowszej, najwyżej 5 i licznik reszty', () => {
    const many = { ...overview, badges: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((code, index) => badge(code, `2026-10-0${index + 1}T00:00:00.000Z`)) };
    render(<UserGamificationCard overview={many} />);

    const list = screen.getByRole('list', { name: 'Ostatnie odznaki' });
    const images = list.querySelectorAll('img');
    expect(Array.from(images).map((img) => img.getAttribute('alt'))).toEqual(['g', 'f', 'e', 'd', 'c']);
    expect(screen.getByText('+2')).toBeInTheDocument();
  });

  it('bez odznak zachęca do zdobywania, bez pustej listy', () => {
    render(<UserGamificationCard overview={{ ...overview, badges: [] }} />);

    expect(screen.queryByRole('list', { name: 'Ostatnie odznaki' })).not.toBeInTheDocument();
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
