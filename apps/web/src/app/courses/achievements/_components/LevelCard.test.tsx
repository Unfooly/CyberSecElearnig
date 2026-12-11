import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import LevelCard from './LevelCard';

describe('LevelCard (makieta „osiągnięcia”, D-308)', () => {
  it('poziom, XP po polsku, „Do poziomu N+1” z brakującym XP, pasek i przycisk do następnego modułu', () => {
    render(<LevelCard overview={{ xp: 15700, level: 13, nextLevelXp: 16900, currentLevelProgressPercent: 64.4 }} next={{ courseId: 'c-1', title: 'Vishing' }} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Poziom 13' })).toBeInTheDocument();
    const card = screen.getByTestId('level-card');
    expect(card).toHaveTextContent(/15\s700 XP/);
    // pl-PL nie grupuje liczb czterocyfrowych (1200), pięciocyfrowe tak (15 700).
    expect(card).toHaveTextContent(/Do poziomu 14\s*1200 XP/);
    expect(screen.getByRole('progressbar', { name: 'Postęp do poziomu 14' })).toHaveAttribute('aria-valuenow', '64');
    expect(screen.getByRole('link', { name: 'Kontynuuj „Vishing”' })).toHaveAttribute('href', '/courses/c-1');
  });

  it('XP ponad próg - 0 XP brakujących, procent obcięty do 0-100; bez modułu do zrobienia - bez przycisku', () => {
    const { unmount } = render(<LevelCard overview={{ xp: 520, level: 3, nextLevelXp: 500, currentLevelProgressPercent: 130 }} />);
    expect(screen.getByTestId('level-card')).toHaveTextContent(/Do poziomu 4\s*0 XP/);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    unmount();
    // Nieotwarty moduł - „Zacznij” jak na Starcie (D-306).
    const notStarted = render(<LevelCard overview={{ xp: 0, level: 1, nextLevelXp: 100, currentLevelProgressPercent: 0 }} next={{ courseId: 'c-2', title: 'Vishing', started: false }} />);
    expect(screen.getByRole('link', { name: 'Zacznij „Vishing”' })).toHaveAttribute('href', '/courses/c-2');
    notStarted.unmount();
    render(<LevelCard overview={{ xp: 0, level: 1, nextLevelXp: 100, currentLevelProgressPercent: -5 }} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });
});
