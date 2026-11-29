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

describe('NextCaseHero (D-222)', () => {
  it('nowy moduł: numer w ścieżce, tytuł, czas i jeden przycisk „Zacznij moduł” do kursu', () => {
    render(<NextCaseHero courses={[course('1', 'COMPLETED'), course('2', 'NOT_STARTED', { mandatory: true }), course('3', 'NOT_STARTED')]} contentBase="/content" />);

    expect(screen.getByText('Następny moduł · 2 z 3')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Sprawa 2' })).toBeInTheDocument();
    expect(screen.getByText('Obowiązkowa')).toBeInTheDocument();
    expect(screen.getByText(/około 8 min/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zacznij moduł' })).toHaveAttribute('href', '/courses/2');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText('Ukończone: 1 z 3 modułów')).toBeInTheDocument();
  });

  it('jeden moduł: odmiana „z 1 modułu”', () => {
    render(<NextCaseHero courses={[course('1', 'NOT_STARTED')]} contentBase="/content" />);

    expect(screen.getByText('Ukończone: 0 z 1 modułu')).toBeInTheDocument();
  });

  it('rozpoczęta zaległa: „Kontynuuj moduł”, pigułka „Zaległa” i pasek postępu z nazwą', () => {
    render(<NextCaseHero courses={[course('9', 'OVERDUE')]} contentBase="/content" />);

    expect(screen.getByText('Zaległa')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kontynuuj moduł' })).toHaveAttribute('href', '/courses/9');
    expect(screen.getByRole('progressbar', { name: 'Postęp: Sprawa 9' })).toHaveAttribute('aria-valuenow', '30');
  });

  it('wszystko ukończone: gratulacje i link do osiągnięć zamiast przycisku sprawy', () => {
    render(<NextCaseHero courses={[course('1', 'COMPLETED')]} contentBase="/content" />);

    expect(screen.getByRole('heading', { name: 'Wszystkie moduły ukończone' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zobacz osiągnięcia' })).toHaveAttribute('href', '/courses/achievements');
  });

  it('bez przypisań: informacja, bez gratulacji za ukończenie (B-190)', () => {
    render(<NextCaseHero courses={[]} contentBase="/content" />);

    expect(screen.getByRole('heading', { name: 'Nie masz jeszcze przypisanych modułów' })).toBeInTheDocument();
    expect(screen.queryByText(/świetna robota/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
