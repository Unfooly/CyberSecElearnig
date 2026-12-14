import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import NextCaseHero, { nextCourse } from './NextCaseHero';
import type { CourseAssignmentSummary } from '@/lib/courses-types';

function course(id: string, status: CourseAssignmentSummary['status'], over: Partial<CourseAssignmentSummary> = {}): CourseAssignmentSummary {
  return {
    assignmentId: `a-${id}`,
    courseId: id,
    title: `Sprawa ${id}`,
    category: 'GENERAL_AWARENESS',
    durationMinutes: 8,
    mandatory: false,
    status,
    score: null,
    dueDate: null,
    completedAt: null,
    currentBlockIndex: status === 'IN_PROGRESS' || status === 'OVERDUE' ? 3 : 0,
    totalBlocks: 10,
    ...over,
  };
}

describe('nextCourse', () => {
  it('najpierw zaległa, potem rozpoczęta, potem pierwsza nowa; ukończone pomija', () => {
    expect(nextCourse([course('1', 'COMPLETED'), course('2', 'NOT_STARTED'), course('3', 'IN_PROGRESS'), course('4', 'OVERDUE')])?.courseId).toBe('4');
    expect(nextCourse([course('1', 'COMPLETED'), course('2', 'NOT_STARTED'), course('3', 'IN_PROGRESS')])?.courseId).toBe('3');
    expect(nextCourse([course('1', 'COMPLETED'), course('2', 'NOT_STARTED')])?.courseId).toBe('2');
    expect(nextCourse([course('1', 'COMPLETED')])).toBeUndefined();
  });
});

describe('NextCaseHero (makieta „start”, D-306)', () => {
  it('nowy moduł: tytuł, czas, pasek „0 z N bloków” i jeden przycisk „Zacznij moduł”; bez powtórzeń', () => {
    render(<NextCaseHero courses={[course('1', 'COMPLETED'), course('2', 'NOT_STARTED', { mandatory: true }), course('3', 'NOT_STARTED')]} contentBase="/content" />);

    expect(screen.getByRole('heading', { level: 2, name: 'Sprawa 2' })).toBeInTheDocument();
    // D-339: jedna linia „X% · Y z Z bloków · N min” pod paskiem.
    expect(screen.getByText(/· 0 z 10 bloków · 8 min$/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Postęp: Sprawa 2' })).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByText('Aktywna misja')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zacznij moduł' })).toHaveAttribute('href', '/courses/2');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    // Usunięte powtórzenia (sekcja 5.1 specyfikacji).
    expect(screen.queryByText(/Następny moduł/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ukończone:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/około/)).not.toBeInTheDocument();
  });

  it('rozpoczęty zaległy: „Kontynuuj moduł”, pigułka „Zaległy” i pasek z blokami', () => {
    render(<NextCaseHero courses={[course('9', 'OVERDUE')]} contentBase="/content" />);

    expect(screen.getByText('Zaległy')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kontynuuj moduł' })).toHaveAttribute('href', '/courses/9');
    expect(screen.getByRole('progressbar', { name: 'Postęp: Sprawa 9' })).toHaveAttribute('aria-valuenow', '30');
    expect(screen.getByText(/3 z 10 bloków/)).toBeInTheDocument();
    expect(screen.getByText('30%')).toBeInTheDocument();
  });

  it('D-339: krótki opis z katalogu (podtytuł) pod tytułem; bez opisu - bez linii', () => {
    const { unmount } = render(<NextCaseHero courses={[course('2', 'NOT_STARTED')]} contentBase="/content" descriptions={{ '2': 'Odbierz podejrzany telefon.' }} />);
    expect(screen.getByText('Odbierz podejrzany telefon.')).toBeInTheDocument();
    unmount();
    render(<NextCaseHero courses={[course('2', 'NOT_STARTED')]} contentBase="/content" descriptions={{ '2': '  ' }} />);
    expect(screen.queryByText('Odbierz podejrzany telefon.')).not.toBeInTheDocument();
  });

  it('zaległy nieotwarty: pigułka „Zaległy”, ale „Zacznij moduł”', () => {
    render(<NextCaseHero courses={[course('9', 'OVERDUE', { currentBlockIndex: 0 })]} contentBase="/content" />);
    expect(screen.getByText('Zaległy')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zacznij moduł' })).toBeInTheDocument();
    expect(screen.getByText(/0 z 10 bloków/)).toBeInTheDocument();
  });

  it('odmiana bloków i moduł bez bloków (bez paska)', () => {
    const { unmount } = render(<NextCaseHero courses={[course('1', 'IN_PROGRESS', { currentBlockIndex: 1, totalBlocks: 1 })]} contentBase="/content" />);
    expect(screen.getByText(/1 z 1 bloku/)).toBeInTheDocument();
    unmount();
    render(<NextCaseHero courses={[course('1', 'NOT_STARTED', { totalBlocks: 0 })]} contentBase="/content" />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zacznij moduł' })).toBeInTheDocument();
  });

  it('wszystko ukończone: gratulacja bez przycisku', () => {
    render(<NextCaseHero courses={[course('1', 'COMPLETED')]} contentBase="/content" />);

    expect(screen.getByRole('heading', { name: 'Wszystkie moduły ukończone' })).toBeInTheDocument();
    expect(screen.getByText(/Gratulacje!/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('bez przypisań: informacja, bez gratulacji za ukończenie (B-190)', () => {
    render(<NextCaseHero courses={[]} contentBase="/content" />);

    expect(screen.getByRole('heading', { name: 'Nie masz jeszcze przypisanych modułów' })).toBeInTheDocument();
    expect(screen.queryByText(/Gratulacje/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
