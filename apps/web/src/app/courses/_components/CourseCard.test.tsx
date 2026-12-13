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

describe('CourseCard - kompaktowa karta modułu (D-317)', () => {
  it('nowy: tytuł, czas, status, pasek 0%; jeden neutralny przycisk „Zacznij moduł” z tytułem w nazwie', () => {
    render(<CourseCard course={base} />);

    expect(screen.getByRole('heading', { level: 3, name: 'Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.getByText('8 min')).toBeInTheDocument();
    expect(screen.getByText('Nierozpoczęty')).toBeInTheDocument();
    const bar = screen.getByRole('progressbar', { name: 'Postęp modułu Rozpoznawanie phishingu' });
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    // Procent tylko dla oka - czytnik dostaje wartość z paska (bez podwójnego odczytu).
    expect(screen.getByText('0%')).toHaveAttribute('aria-hidden', 'true');
    // Nazwa linku z tytułem - kilka kart z tym samym napisem jest rozróżnialnych dla czytnika (B-190).
    const link = screen.getByRole('link', { name: 'Zacznij moduł: Rozpoznawanie phishingu' });
    expect(link).toHaveTextContent('Zacznij moduł');
    expect(link).toHaveAttribute('href', '/courses/course-1');
    expect(link).toHaveClass('w-full', 'border-ink/20', 'bg-surface');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('bez okładki (ilustracja tylko na karcie „Aktualnie realizujesz”) - mała ikona tematu, neutralna dla nierozpoczętego', () => {
    const { container } = render(<CourseCard course={{ ...base, thumbnail: 'assets/m/miniatura.1a2b3c4d.svg' }} />);
    expect(container.querySelector('img')).toBeNull();
    const icon = container.querySelector('[data-course-icon]');
    expect(icon).toHaveAttribute('data-course-icon', 'neutral');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon?.querySelector('svg')).not.toBeNull();
  });

  it('rozpoczęty i zaległy rozpoczęty: „Kontynuuj moduł”, ikona w akcencie, pasek w procentach bloków', () => {
    const { container, unmount } = render(<CourseCard course={{ ...base, status: 'IN_PROGRESS', currentBlockIndex: 2 }} />);
    expect(screen.getByRole('link', { name: 'Kontynuuj moduł: Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByText('50%')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('[data-course-icon]')).toHaveAttribute('data-course-icon', 'active');
    unmount();

    render(<CourseCard course={{ ...base, status: 'OVERDUE', currentBlockIndex: 1 }} />);
    expect(screen.getByRole('link', { name: 'Kontynuuj moduł: Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.getByText('Zaległy')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
  });

  it('zaległy, ale nigdy nieotwarty: „Zacznij moduł”, pasek 0%, ikona neutralna', () => {
    const { container } = render(<CourseCard course={{ ...base, status: 'OVERDUE', currentBlockIndex: 0 }} />);
    expect(screen.getByRole('link', { name: 'Zacznij moduł: Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    expect(container.querySelector('[data-course-icon]')).toHaveAttribute('data-course-icon', 'neutral');
  });

  it('ukończony: „Zobacz podsumowanie” (nie „Powtórz”) w stonowanym przycisku, pasek 100% w zieleni, wynik przy czasie', () => {
    const { container } = render(<CourseCard course={{ ...base, status: 'COMPLETED', currentBlockIndex: 4, score: 75 }} />);

    const link = screen.getByRole('link', { name: 'Zobacz podsumowanie: Rozpoznawanie phishingu' });
    expect(link).toHaveClass('bg-raised', 'text-muted');
    expect(link).not.toHaveClass('bg-accent-solid');
    expect(screen.queryByRole('link', { name: /Powtórz/ })).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(container.querySelector('[role="progressbar"] > div')).toHaveClass('bg-success');
    expect(screen.getByText('wynik 75%')).toBeInTheDocument();
  });

  it('żadna karta w siatce nie ma pełnego fioletowego przycisku (jedno główne CTA na ekran - na karcie „Aktualnie realizujesz”)', () => {
    for (const course of [base, { ...base, status: 'IN_PROGRESS' as const, currentBlockIndex: 1 }, { ...base, status: 'COMPLETED' as const, score: 90 }]) {
      const { unmount } = render(<CourseCard course={course} />);
      expect(screen.getByRole('link')).not.toHaveClass('bg-accent-solid');
      unmount();
    }
  });

  it('ukończony bez wyniku - bez „wynik”; rozpoczęty bez bloków - pasek 0%', () => {
    const { unmount } = render(<CourseCard course={{ ...base, status: 'COMPLETED', score: null }} />);
    expect(screen.queryByText(/wynik/)).not.toBeInTheDocument();
    unmount();
    render(<CourseCard course={{ ...base, status: 'IN_PROGRESS', totalBlocks: 0 }} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });

  it('bez pigułki „Obowiązkowy” - obowiązkowe pokazuje filtr nad listą', () => {
    render(<CourseCard course={{ ...base, mandatory: true }} />);
    expect(screen.queryByText('Obowiązkowy')).not.toBeInTheDocument();
  });
});
