import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import CourseCard from './CourseCard';
import type { CourseAssignmentSummary } from '@/lib/courses-types';

const base: CourseAssignmentSummary = {
  assignmentId: 'a1',
  courseId: 'course-1',
  title: 'Rozpoznawanie phishingu',
  category: 'EMAIL_SECURITY',
  durationMinutes: 8,
  mandatory: false,
  status: 'NOT_STARTED',
  score: null,
  dueDate: null,
  completedAt: null,
  currentBlockIndex: 0,
  totalBlocks: 4,
};

describe('CourseCard (makieta „start”, D-306)', () => {
  it('nowy: tytuł, czas, status, bez liczby po prawej; jeden przycisk „Zacznij moduł” z tytułem w nazwie', () => {
    render(<CourseCard course={base} />);

    expect(screen.getByRole('heading', { level: 3, name: 'Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.getByText('8 min')).toBeInTheDocument();
    expect(screen.getByText('Nierozpoczęty')).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    // Nazwa linku z tytułem - kilka kart z tym samym napisem jest rozróżnialnych dla czytnika (B-190).
    const link = screen.getByRole('link', { name: 'Zacznij moduł: Rozpoznawanie phishingu' });
    expect(link).toHaveTextContent('Zacznij moduł');
    expect(link).toHaveAttribute('href', '/courses/course-1');
    expect(link).toHaveClass('w-full');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('okładka (ozdobna, alt="") zamiast ikony kategorii; bez okładki - bez obrazka', () => {
    const { container, unmount } = render(<CourseCard course={{ ...base, thumbnail: 'assets/m/miniatura.1a2b3c4d.svg' }} contentBase="https://content.unfooly.com" />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', 'https://content.unfooly.com/assets/m/miniatura.1a2b3c4d.svg');
    expect(img).toHaveAttribute('alt', '');
    unmount();
    const { container: noThumb } = render(<CourseCard course={base} contentBase="https://content.unfooly.com" />);
    expect(noThumb.querySelector('img')).toBeNull();
  });

  it('rozpoczęty i zaległy: „Kontynuuj moduł” i postęp w procentach bloków (bez paska - pasek ma karta następnego modułu)', () => {
    const { unmount } = render(<CourseCard course={{ ...base, status: 'IN_PROGRESS', currentBlockIndex: 2 }} />);
    expect(screen.getByRole('link', { name: 'Kontynuuj moduł: Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.getByText('50%')).toHaveTextContent('50% ukończone');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    unmount();

    render(<CourseCard course={{ ...base, status: 'OVERDUE', currentBlockIndex: 1 }} />);
    expect(screen.getByRole('link', { name: 'Kontynuuj moduł: Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.getByText('Zaległy')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
  });

  it('zaległy, ale nigdy nieotwarty: „Zacznij moduł”, bez „0% ukończone”', () => {
    render(<CourseCard course={{ ...base, status: 'OVERDUE', currentBlockIndex: 0 }} />);
    expect(screen.getByRole('link', { name: 'Zacznij moduł: Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it('ukończony: „Zobacz podsumowanie” (nie „Powtórz”) w stonowanym przycisku i wynik', () => {
    render(<CourseCard course={{ ...base, status: 'COMPLETED', currentBlockIndex: 4, score: 75 }} />);

    const link = screen.getByRole('link', { name: 'Zobacz podsumowanie: Rozpoznawanie phishingu' });
    // Wariant `soft` od D-314 neutralny (grafit z ramką), bez fioletu.
    expect(link).toHaveClass('border-border', 'bg-surface');
    expect(link).not.toHaveClass('bg-accent-solid');
    expect(screen.queryByRole('link', { name: /Powtórz/ })).not.toBeInTheDocument();
    expect(screen.getByText('75%')).toHaveTextContent('75% wynik');
  });

  it('ukończony bez wyniku i rozpoczęty bez bloków - bez liczby po prawej', () => {
    const { unmount } = render(<CourseCard course={{ ...base, status: 'COMPLETED', score: null }} />);
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    unmount();
    render(<CourseCard course={{ ...base, status: 'IN_PROGRESS', totalBlocks: 0 }} />);
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it('bez pigułki „Obowiązkowy” - obowiązkowe pokazuje filtr nad listą', () => {
    render(<CourseCard course={{ ...base, mandatory: true }} />);
    expect(screen.queryByText('Obowiązkowy')).not.toBeInTheDocument();
  });
});
