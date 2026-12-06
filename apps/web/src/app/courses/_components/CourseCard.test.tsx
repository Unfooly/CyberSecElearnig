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

describe('CourseCard', () => {
  it('renderuje tytuł, czas trwania i link do odtwarzacza z etykietą "Start" dla NOT_STARTED', () => {
    render(<CourseCard course={base} />);

    expect(screen.getByText('Rozpoznawanie phishingu')).toBeInTheDocument();
    expect(screen.getByText('8 min')).toBeInTheDocument();
    // Nazwa linku z tytułem - kilka kart „Start” jest rozróżnialnych dla czytnika (B-190); widoczny napis bez zmian.
    const link = screen.getByRole('link', { name: 'Start: Rozpoznawanie phishingu' });
    expect(link).toHaveTextContent('Start');
    expect(link).toHaveAttribute('href', '/courses/course-1');
  });

  it('miniatura modułu (ozdobna, alt="" - tytuł jest w nagłówku obok) zamiast ikony kategorii; bez miniatury - bez obrazka', () => {
    const { container, unmount } = render(<CourseCard course={{ ...base, thumbnail: 'assets/m/miniatura.1a2b3c4d.svg' }} contentBase="https://content.unfooly.com" />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', 'https://content.unfooly.com/assets/m/miniatura.1a2b3c4d.svg');
    expect(img).toHaveAttribute('alt', '');
    unmount();
    const { container: noThumb } = render(<CourseCard course={base} contentBase="https://content.unfooly.com" />);
    expect(noThumb.querySelector('img')).toBeNull();
  });

  it('pokazuje pasek postępu i "Kontynuuj" dla IN_PROGRESS', () => {
    render(<CourseCard course={{ ...base, status: 'IN_PROGRESS', currentBlockIndex: 2 }} />);

    expect(screen.getByRole('link', { name: 'Kontynuuj: Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.getByText('2 / 4 bloków')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Postęp: Rozpoznawanie phishingu' })).toBeInTheDocument();
  });

  it('pokazuje "Kontynuuj" (nie "Start") dla OVERDUE, z paskiem postępu', () => {
    render(<CourseCard course={{ ...base, status: 'OVERDUE', currentBlockIndex: 1 }} />);

    expect(screen.getByRole('link', { name: 'Kontynuuj: Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.getByText('1 / 4 bloków')).toBeInTheDocument();
  });

  it('pokazuje "Zobacz podsumowanie" (nie "Powtórz") i wynik dla COMPLETED', () => {
    render(
      <CourseCard
        course={{ ...base, status: 'COMPLETED', currentBlockIndex: 4, score: 75 }}
      />,
    );

    expect(screen.getByRole('link', { name: 'Zobacz podsumowanie: Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Powtórz' })).not.toBeInTheDocument();
    expect(screen.getByText('Wynik: 75%')).toBeInTheDocument();
  });

  it('przycisk karty 48 px na całą szerokość (size lg, D-260)', () => {
    render(<CourseCard course={base} />);
    expect(screen.getByRole('link', { name: 'Start: Rozpoznawanie phishingu' })).toHaveClass('h-12', 'w-full');
  });

  it('IN_PROGRESS bez bloków (totalBlocks=0) - bez podpisu i bez paska', () => {
    const { container } = render(<CourseCard course={{ ...base, status: 'IN_PROGRESS', totalBlocks: 0 }} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByText(/bloków/)).not.toBeInTheDocument();
    expect(container.querySelector('div.px-1:empty')).toBeNull();
  });

  it('pokazuje tag "Obowiązkowy" tylko dla mandatory=true', () => {
    const { rerender } = render(<CourseCard course={{ ...base, mandatory: true }} />);
    expect(screen.getByText('Obowiązkowy')).toBeInTheDocument();

    rerender(<CourseCard course={{ ...base, mandatory: false }} />);
    expect(screen.queryByText('Obowiązkowy')).not.toBeInTheDocument();
  });
});
