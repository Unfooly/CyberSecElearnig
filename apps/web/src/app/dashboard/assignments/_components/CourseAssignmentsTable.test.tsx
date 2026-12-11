import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { CourseAssignmentOverview } from '@/lib/assignment-types';
import CourseAssignmentsTable from './CourseAssignmentsTable';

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

function renderTable(props: Partial<Parameters<typeof CourseAssignmentsTable>[0]> = {}) {
  return render(
    <CourseAssignmentsTable courses={courses} expanded={null} onToggle={vi.fn()} onAssign={vi.fn()} renderPanel={() => <p>Panel osób</p>} {...props} />,
  );
}

const cells = (row: HTMLElement) => within(row).getAllByRole('cell');

describe('CourseAssignmentsTable (makieta „przypisania”, D-303)', () => {
  it('kolumny wg makiety: Kurs (+ czas), Przypisania, Ukończenie (pasek + %), Po terminie', () => {
    renderTable();
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Kurs', 'Przypisania', 'Ukończenie', 'Po terminie', 'Akcje']);
    const [phishing, shadow] = screen.getAllByTestId('course-row');
    expect(cells(phishing)[0]).toHaveTextContent('Zabawa w phishing');
    expect(cells(phishing)[0]).toHaveTextContent('10 min');
    expect(cells(phishing)[1]).toHaveTextContent('48');
    expect(within(phishing).getByRole('progressbar', { name: 'Ukończenie: Zabawa w phishing' })).toHaveAttribute('aria-valuenow', '83');
    expect(cells(phishing)[2]).toHaveTextContent('83%');
    expect(cells(phishing)[3]).toHaveTextContent('3');
    // Kurs bez przypisań: kreska zamiast 0% (nie udajemy wyniku), po terminie 0 bez czerwieni.
    expect(within(shadow).queryByRole('progressbar')).toBeNull();
    expect(cells(shadow)[2]).toHaveTextContent('–');
    expect(cells(shadow)[3]).toHaveTextContent('0');
  });

  it('bez kafli z sumami (sekcja 4.6) i bez statusu kursu', () => {
    renderTable();
    expect(screen.queryByTestId('assignments-summary')).toBeNull();
    expect(screen.queryByText('Nieprzypisany')).toBeNull();
  });

  it('telefon: schowane kolumny mają odpowiednik pod tytułem (widoczny tylko poniżej md)', () => {
    renderTable();
    const [phishing, shadow] = screen.getAllByTestId('course-row');
    for (const header of ['Przypisania', 'Ukończenie', 'Po terminie']) {
      expect(screen.getByRole('columnheader', { name: header }).className.split(' ')).toContain('md:table-cell');
    }
    expect(within(phishing).getByTestId('sub-assigned')).toHaveTextContent('przypisania: 48');
    expect(within(phishing).getByTestId('sub-completion')).toHaveTextContent('ukończenie: 83%');
    expect(within(phishing).getByTestId('sub-overdue')).toHaveTextContent('po terminie: 3');
    for (const id of ['sub-assigned', 'sub-completion', 'sub-overdue']) {
      expect(within(phishing).getByTestId(id).className.split(' ')).toContain('md:hidden');
    }
    expect(within(shadow).queryByTestId('sub-completion')).toBeNull();
    expect(within(shadow).queryByTestId('sub-overdue')).toBeNull();
  });

  it('„Osoby” rozwija panel pod kursem (aria-expanded, aria-controls), „Przypisz” woła onAssign', () => {
    const onToggle = vi.fn();
    const onAssign = vi.fn();
    const { rerender } = renderTable({ onToggle, onAssign });
    const row = screen.getAllByTestId('course-row')[0];
    fireEvent.click(within(row).getByRole('button', { name: 'Osoby: Zabawa w phishing' }));
    expect(onToggle).toHaveBeenCalledWith('c1');
    fireEvent.click(within(row).getByRole('button', { name: 'Przypisz: Zabawa w phishing' }));
    expect(onAssign).toHaveBeenCalledWith(courses[0]);

    rerender(<CourseAssignmentsTable courses={courses} expanded="c1" onToggle={onToggle} onAssign={onAssign} renderPanel={() => <p>Panel osób</p>} />);
    const toggle = within(screen.getAllByTestId('course-row')[0]).getByRole('button', { name: 'Ukryj osoby: Zabawa w phishing' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toHaveTextContent('Panel osób');
    expect(screen.getAllByText('Panel osób')).toHaveLength(1);
  });

  it('telefon: te same akcje w menu „•••”', () => {
    const onToggle = vi.fn();
    const onAssign = vi.fn();
    renderTable({ onToggle, onAssign });
    const row = screen.getAllByTestId('course-row')[1];
    fireEvent.click(within(row).getByRole('button', { name: 'Akcje: Shadow IT' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Przypisz' }));
    expect(onAssign).toHaveBeenCalledWith(courses[1]);
    fireEvent.click(within(row).getByRole('button', { name: 'Akcje: Shadow IT' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Osoby' }));
    expect(onToggle).toHaveBeenCalledWith('c2');
  });

  it('telefon: po otwarciu osób z menu fokus przechodzi na panel (czytnik ogłasza region); z przycisku na komputerze - nie', () => {
    const onToggle = vi.fn();
    const { rerender } = renderTable({ onToggle });
    fireEvent.click(within(screen.getAllByTestId('course-row')[1]).getByRole('button', { name: 'Akcje: Shadow IT' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Osoby' }));
    rerender(<CourseAssignmentsTable courses={courses} expanded="c2" onToggle={onToggle} onAssign={vi.fn()} renderPanel={() => <p>Panel osób</p>} />);
    expect(screen.getByRole('region', { name: 'Osoby: Shadow IT' })).toHaveFocus();

    rerender(<CourseAssignmentsTable courses={courses} expanded={null} onToggle={onToggle} onAssign={vi.fn()} renderPanel={() => <p>Panel osób</p>} />);
    const button = within(screen.getAllByTestId('course-row')[0]).getByRole('button', { name: 'Osoby: Zabawa w phishing' });
    button.focus();
    fireEvent.click(button);
    rerender(<CourseAssignmentsTable courses={courses} expanded="c1" onToggle={onToggle} onAssign={vi.fn()} renderPanel={() => <p>Panel osób</p>} />);
    expect(screen.getByRole('region', { name: 'Osoby: Zabawa w phishing' })).not.toHaveFocus();
  });
});
