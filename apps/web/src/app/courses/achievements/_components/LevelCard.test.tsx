import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import LevelCard from './LevelCard';

describe('LevelCard (makieta 04, D-264)', () => {
  it('poziom, XP, ile brakuje do następnego i pasek postępu z etykietą', () => {
    render(<LevelCard overview={{ xp: 320, level: 3, nextLevelXp: 500, currentLevelProgressPercent: 64.4 }} />);
    const card = screen.getByTestId('level-card');
    expect(card).toHaveTextContent('Poziom 3');
    expect(card).toHaveTextContent('320 XP');
    expect(card).toHaveTextContent('180 XP do poziomu 4');
    expect(screen.getByRole('progressbar', { name: 'Postęp do poziomu 4' })).toHaveAttribute('aria-valuenow', '64');
  });

  it('XP równe progowi (albo ponad) - bez ujemnej liczby, „tuż-tuż”; procent ograniczony do 0-100', () => {
    render(<LevelCard overview={{ xp: 520, level: 3, nextLevelXp: 500, currentLevelProgressPercent: 130 }} />);
    expect(screen.getByTestId('level-card')).toHaveTextContent('Poziom 4 tuż-tuż');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('procent ujemny - pasek od zera', () => {
    render(<LevelCard overview={{ xp: 0, level: 1, nextLevelXp: 100, currentLevelProgressPercent: -5 }} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });
});
