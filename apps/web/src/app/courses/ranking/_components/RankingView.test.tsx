import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Leaderboard } from '@/lib/gamification-types';
import RankingView from './RankingView';

const DISABLED = { enabled: false, available: false, top: [], me: null } as unknown as Leaderboard;

describe('RankingView - ranking wyłączony (D-312)', () => {
  it('pracownik: sam komunikat, bez odnośnika do ustawień', () => {
    render(<RankingView leaderboard={DISABLED} currentUserId="u1" quarter={null} all={null} />);
    expect(screen.getByText(/Ranking jest wyłączony w Twojej organizacji\./)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('administrator: odnośnik do ustawień, gdzie włącza ranking', () => {
    render(<RankingView leaderboard={DISABLED} currentUserId="u1" quarter={null} all={null} isAdmin />);
    expect(screen.getByRole('link', { name: 'Ustawieniach' })).toHaveAttribute('href', '/dashboard/settings');
  });
});
