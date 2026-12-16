import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { CourseAssignmentOverview, LearningPath } from '@/lib/assignment-types';
import CourseAssignmentsTable, { pathAndCategory } from './CourseAssignmentsTable';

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

const path = (id: string, name: string, courseIds: string[]): LearningPath => ({
  id,
  name,
  description: null,
  isBoardPath: false,
  courses: courseIds.map((courseId) => ({ courseId, title: courseId, durationMinutes: 10, dueInDays: 7 })),
  updatedAt: '2026-12-01T10:00:00Z',
});

const courses = [course('c1', 'Zabawa w phishing', 48, 40, 3), course('c2', 'Shadow IT', 0, 0)];
const paths = [path('p1', 'Podstawowa', ['c1'])];

function table(props: Partial<Parameters<typeof CourseAssignmentsTable>[0]> = {}) {
  return (
    <CourseAssignmentsTable
      courses={courses}
      paths={paths}
      expanded={null}
      onToggle={vi.fn()}
      onAssign={vi.fn()}
      onRemind={vi.fn()}
      onNewPath={vi.fn()}
      renderPanel={() => <p>Panel osób</p>}
      {...props}
    />
  );
}

const cells = (row: HTMLElement) => within(row).getAllByRole('cell');
const openMenu = (title: string) => fireEvent.click(screen.getByRole('button', { name: `Akcje: ${title}` }));

describe('pathAndCategory (D-352)', () => {
  it('jedna ścieżka, kilka, żadna i ścieżki jeszcze niewczytane', () => {
    expect(pathAndCategory(courses[0], paths)).toBe('Ścieżka: Podstawowa · Bezpieczeństwo e-mail');
    expect(pathAndCategory(courses[0], [...paths, path('p2', 'Zarząd', ['c1'])])).toBe('Ścieżki: Podstawowa, Zarząd · Bezpieczeństwo e-mail');
    expect(pathAndCategory(courses[1], paths)).toBe('Bez ścieżki · Bezpieczeństwo e-mail');
    expect(pathAndCategory(courses[1], null)).toBe('Bezpieczeństwo e-mail');
  });
});

describe('CourseAssignmentsTable (makieta Szkolenia, D-352)', () => {
  it('kolumny wg makiety; kurs bez przypisań ma kreskę zamiast 0% i nie ma linku do osób', () => {
    render(table());
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Kurs',
      'Ścieżka / Kategoria',
      'Przypisania',
      'Ukończenie',
      'Po terminie',
      'Akcje',
    ]);
    const [phishing, shadow] = screen.getAllByTestId('course-row');
    expect(cells(phishing)[0]).toHaveTextContent('Zabawa w phishing');
    expect(cells(phishing)[0]).toHaveTextContent('10 min');
    expect(cells(phishing)[1]).toHaveTextContent('Ścieżka: Podstawowa · Bezpieczeństwo e-mail');
    expect(cells(phishing)[2]).toHaveTextContent('48 osób');
    expect(within(phishing).getByRole('progressbar', { name: 'Ukończenie: Zabawa w phishing' })).toHaveAttribute('aria-valuenow', '83');
    expect(cells(phishing)[3]).toHaveTextContent('83%');
    expect(cells(phishing)[4]).toHaveTextContent('3');
    expect(within(shadow).queryByRole('progressbar')).toBeNull();
    expect(cells(shadow)[2]).toHaveTextContent('0 osób');
    expect(within(shadow).queryByRole('button', { name: /0 osób/ })).toBeNull();
    expect(cells(shadow)[3]).toHaveTextContent('–');
    expect(cells(shadow)[4]).toHaveTextContent('0');
  });

  it('telefon: schowane kolumny mają odpowiednik pod tytułem (widoczny tylko poniżej md)', () => {
    render(table());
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
    expect(within(phishing).getByTestId('sub-path')).toHaveTextContent('Ścieżka: Podstawowa');
    expect(within(shadow).queryByTestId('sub-completion')).toBeNull();
    expect(within(shadow).queryByTestId('sub-overdue')).toBeNull();
  });

  it('„Postęp osób” i link „48 osób” rozwijają ten sam panel; „Przypisz” woła onAssign', () => {
    const onToggle = vi.fn();
    const onAssign = vi.fn();
    const { rerender } = render(table({ onToggle, onAssign }));
    fireEvent.click(screen.getByRole('button', { name: 'Postęp osób: Zabawa w phishing' }));
    fireEvent.click(screen.getByRole('button', { name: '48 osób: Zabawa w phishing' }));
    expect(onToggle.mock.calls).toEqual([['c1'], ['c1']]);
    fireEvent.click(screen.getByRole('button', { name: 'Przypisz: Zabawa w phishing' }));
    expect(onAssign).toHaveBeenCalledWith(courses[0]);

    rerender(table({ expanded: 'c1' }));
    for (const name of ['Ukryj osoby: Zabawa w phishing', '48 osób: Zabawa w phishing']) {
      const toggle = screen.getByRole('button', { name });
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toHaveTextContent('Panel osób');
    }
    expect(screen.getAllByText('Panel osób')).toHaveLength(1);
  });

  it('„Przypomnij” tylko przy kursie z zaległościami - w kolumnie i w menu', () => {
    const onRemind = vi.fn();
    render(table({ onRemind }));
    expect(screen.queryByRole('button', { name: 'Przypomnij: Shadow IT' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Przypomnij: Zabawa w phishing' }));
    openMenu('Zabawa w phishing');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Przypomnij osobom po terminie' }));
    expect(onRemind.mock.calls).toEqual([[courses[0]], [courses[0]]]);
    openMenu('Shadow IT');
    expect(screen.queryByRole('menuitem', { name: 'Przypomnij osobom po terminie' })).toBeNull();
  });

  it('menu „•••”: wszystkie akcje wiersza, po otwarciu osób fokus na panelu', () => {
    const onToggle = vi.fn();
    const onAssign = vi.fn();
    const onNewPath = vi.fn();
    const { rerender } = render(table({ onToggle, onAssign, onNewPath }));
    openMenu('Shadow IT');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Przypisz' }));
    expect(onAssign).toHaveBeenCalledWith(courses[1]);
    openMenu('Shadow IT');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Utwórz ścieżkę z tym kursem' }));
    expect(onNewPath).toHaveBeenCalledWith(courses[1]);
    openMenu('Shadow IT');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Postęp osób' }));
    expect(onToggle).toHaveBeenCalledWith('c2');
    rerender(table({ expanded: 'c2' }));
    expect(screen.getByRole('region', { name: 'Osoby: Shadow IT' })).toHaveFocus();
  });
});
