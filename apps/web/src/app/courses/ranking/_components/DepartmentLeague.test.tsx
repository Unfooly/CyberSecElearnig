import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { DepartmentLeaderboard } from '@/lib/gamification-types';
import DepartmentLeague from './DepartmentLeague';

const league = (period: 'quarter' | 'all', rows: [string, number, number, boolean][]): DepartmentLeaderboard => ({
  enabled: true,
  period,
  quarter: { label: 'Q4', year: 2026 },
  departments: rows.map(([name, people, pointsPerPerson, mine]) => ({ name, people, pointsPerPerson, mine })),
});
const QUARTER = league('quarter', [
  ['Księgowość', 5, 300, false],
  ['IT', 22, 150, true],
]);
const ALL = league('all', [['IT', 22, 1200, true]]);

describe('DepartmentLeague (D-310)', () => {
  it('kwartał domyślnie: miejsce, nazwa, „Twój dział”, liczba osób z odmianą, punkty na osobę, pasek względem lidera', () => {
    render(<DepartmentLeague quarter={QUARTER} all={ALL} />);
    expect(screen.getByRole('button', { name: 'Q4 2026' })).toHaveAttribute('aria-pressed', 'true');
    // D-343 etap 3: przełącznik segmentowy - aktywny biały z ramką, nieaktywny bez tła; bez fioletu.
    expect(screen.getByRole('button', { name: 'Q4 2026' })).toHaveClass('bg-surface', 'border-border-strong', 'text-ink');
    expect(screen.getByRole('button', { name: 'Cały czas' })).toHaveClass('border-transparent', 'text-muted');
    expect(screen.getByRole('group', { name: 'Okres rankingu działów' })).toHaveClass('bg-hover', 'border');
    const rows = screen.getAllByTestId('department-row');
    expect(rows[0]).toHaveTextContent(/^1Księgowość5 osób300/);
    expect(rows[1]).toHaveTextContent(/^2ITTwój dział22 osoby150/);
    expect(rows[1]).toHaveAttribute('data-mine', 'true');
    expect(within(rows[0]).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(within(rows[1]).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  });

  it('przełącznik „Cały czas” pokazuje drugi okres bez żądania', () => {
    render(<DepartmentLeague quarter={QUARTER} all={ALL} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cały czas' }));
    expect(screen.getByRole('button', { name: 'Cały czas' })).toHaveAttribute('aria-pressed', 'true');
    const rows = screen.getAllByTestId('department-row');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('1200');
  });

  it('remis punktów na osobę - to samo miejsce („1, 2, 2, 4”)', () => {
    const tied = league('quarter', [
      ['A', 5, 300, false],
      ['B', 5, 200, false],
      ['C', 5, 200, true],
      ['D', 5, 100, false],
    ]);
    render(<DepartmentLeague quarter={tied} all={ALL} />);
    expect(screen.getAllByTestId('department-row').map((row) => row.textContent?.charAt(0))).toEqual(['1', '2', '2', '4']);
  });

  it('błąd tylko kwartału: przycisk „Kwartał”, domyślnie alert, po przełączeniu dane z „Cały czas”', () => {
    render(<DepartmentLeague quarter={null} all={ALL} />);
    expect(screen.getByRole('button', { name: 'Kwartał' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Nie udało się załadować rankingu działów.');
    fireEvent.click(screen.getByRole('button', { name: 'Cały czas' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('department-row')).toHaveLength(1);
  });

  it('brak ligi (mniej niż 2 działy po 5 osób) - komunikat; błąd API - alert', () => {
    const { rerender } = render(<DepartmentLeague quarter={league('quarter', [])} all={league('all', [])} />);
    expect(screen.getByTestId('department-league-empty')).toBeInTheDocument();
    rerender(<DepartmentLeague quarter={null} all={null} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Nie udało się załadować rankingu działów.');
  });
});
