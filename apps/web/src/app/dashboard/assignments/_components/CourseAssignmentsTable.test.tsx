import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { CourseAssignmentOverview } from '@/lib/assignment-types';
import CourseAssignmentsTable, { AssignmentsSummaryTiles, COLUMN_COUNT } from './CourseAssignmentsTable';

const course = (courseId: string, title: string, assigned: number, completed: number, overdue = 0): CourseAssignmentOverview => ({
  courseId,
  title,
  category: 'EMAIL_SECURITY',
  durationMinutes: 10,
  thumbnail: null,
  assigned,
  mandatory: assigned,
  completed,
  inProgress: assigned - completed,
  overdue,
});

const courses = [course('c1', 'Zabawa w phishing', 48, 40, 3), course('c2', 'Shadow IT', 0, 0)];

describe('CourseAssignmentsTable (makieta 06, D-262)', () => {
  it('wiersz kursu: liczba przypisań, pasek ukończenia z procentem, status; kurs bez przypisań - kreska zamiast 0%', () => {
    render(<CourseAssignmentsTable courses={courses} expanded={null} onToggle={vi.fn()} onAssign={vi.fn()} renderPanel={() => null} />);
    const [phishing, shadow] = screen.getAllByTestId('course-row');

    expect(within(phishing).getByRole('progressbar', { name: 'Ukończenie: Zabawa w phishing' })).toHaveAttribute('aria-valuenow', '83');
    expect(within(phishing).getByText('83%')).toBeInTheDocument();
    expect(within(phishing).getAllByText('Po terminie: 3').length).toBeGreaterThan(0);
    expect(within(shadow).queryByRole('progressbar')).toBeNull();
    expect(within(shadow).getAllByText('Nieprzypisany').length).toBeGreaterThan(0);
  });

  it('każda kolumna ukryta na wąskim ekranie ma odpowiednik pod tytułem kursu, widoczny dokładnie tam, gdzie kolumny nie ma', () => {
    render(<CourseAssignmentsTable courses={courses} expanded={null} onToggle={vi.fn()} onAssign={vi.fn()} renderPanel={() => null} />);
    const [phishing, shadow] = screen.getAllByTestId('course-row');
    const pairs: [string, string, string, string][] = [
      ['Przypisania', 'md:table-cell', 'sub-assigned', 'md:hidden'],
      ['Ukończenie', 'lg:table-cell', 'sub-completion', 'lg:hidden'],
      ['Status', 'sm:table-cell', 'sub-status', 'sm:hidden'],
    ];
    for (const [header, shownFrom, subId, hiddenFrom] of pairs) {
      expect(screen.getByRole('columnheader', { name: header }).className.split(' ')).toContain(shownFrom);
      expect(within(phishing).getByTestId(subId).className.split(' ')).toContain(hiddenFrom);
    }
    expect(within(phishing).getByTestId('sub-assigned')).toHaveTextContent('przypisania: 48');
    expect(within(phishing).getByTestId('sub-completion')).toHaveTextContent('ukończenie: 83%');
    // Kurs bez przypisań: bez procentu (kolumna pokazuje kreskę), liczba przypisań 0.
    expect(within(shadow).queryByTestId('sub-completion')).toBeNull();
    expect(within(shadow).getByTestId('sub-assigned')).toHaveTextContent('przypisania: 0');
    expect(screen.getAllByRole('columnheader')).toHaveLength(COLUMN_COUNT);
  });

  it('„Osoby” rozwija panel w wierszu pod kursem (aria-expanded, aria-controls), „Przypisz” woła onAssign z kursem', () => {
    const onToggle = vi.fn();
    const onAssign = vi.fn();
    const { rerender } = render(
      <CourseAssignmentsTable courses={courses} expanded={null} onToggle={onToggle} onAssign={onAssign} renderPanel={() => <p>Panel osób</p>} />,
    );
    const row = screen.getAllByTestId('course-row')[0];
    fireEvent.click(within(row).getByRole('button', { name: 'Osoby' }));
    expect(onToggle).toHaveBeenCalledWith('c1');
    fireEvent.click(within(row).getByRole('button', { name: 'Przypisz' }));
    expect(onAssign).toHaveBeenCalledWith(courses[0]);

    rerender(<CourseAssignmentsTable courses={courses} expanded="c1" onToggle={onToggle} onAssign={onAssign} renderPanel={() => <p>Panel osób</p>} />);
    const toggle = within(screen.getAllByTestId('course-row')[0]).getByRole('button', { name: 'Ukryj osoby' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!) as HTMLTableCellElement;
    expect(panel).toHaveTextContent('Panel osób');
    expect(panel.colSpan).toBe(COLUMN_COUNT);
  });

  it('kafelki: suma przypisań, po terminie i średnie ukończenie; bez przypisań kreska', () => {
    const { rerender } = render(<AssignmentsSummaryTiles courses={courses} />);
    expect(screen.getByTestId('assignments-summary')).toHaveTextContent('Przypisania48Po terminie3Średnie ukończenie83%');
    rerender(<AssignmentsSummaryTiles courses={[course('c2', 'Shadow IT', 0, 0)]} />);
    expect(screen.getByTestId('assignments-summary')).toHaveTextContent('Średnie ukończenie–');
  });
});
