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

const renderCard = (course: CourseAssignmentSummary, active = false) => render(<CourseCard course={course} contentBase="/content" active={active} />);

describe('CourseCard - klikalna okładka modułu (D-339)', () => {
  it('cała karta jest jednym linkiem do modułu: tytuł (h3) PIERWSZY w nazwie, potem czas, procent i status; bez osobnego przycisku', () => {
    renderCard(base);

    const link = screen.getByRole('link');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(link).toHaveAttribute('href', '/courses/course-1');
    // Czytnik słyszy najpierw, który to moduł (B-190), a po siatce da się chodzić nagłówkami.
    expect(link).toHaveAccessibleName(/^Rozpoznawanie phishingu\s*8 min · 0% ukończone\s*Nie rozpoczęto$/);
    expect(screen.getByRole('heading', { level: 3, name: 'Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/Zacznij moduł|Kontynuuj moduł|Zobacz podsumowanie/)).not.toBeInTheDocument();
    // Żadna karta w siatce nie jest pełnym fioletowym przyciskiem - jedyne CTA jest na karcie „Aktywna misja”.
    expect(link).not.toHaveClass('bg-accent-solid');
  });

  it('okładka z miniatury modułu na całej karcie (ozdobna, bez alt); bez miniatury - ikona tematu w tle', () => {
    const { container, unmount } = renderCard({ ...base, thumbnail: 'assets/m/miniatura.1a2b3c4d.svg' });
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveClass('object-cover', 'h-full', 'w-full');
    unmount();

    const { container: fallback } = renderCard(base);
    expect(fallback.querySelector('img')).toBeNull();
    expect(fallback.querySelector('svg')).not.toBeNull();
  });

  it('rozpoczęty: „W toku · X%” z procentem bloków; zaległy rozpoczęty: „Zaległy · X%”', () => {
    const { unmount } = renderCard({ ...base, status: 'IN_PROGRESS', currentBlockIndex: 2 });
    expect(screen.getByText('W toku · 50%')).toBeInTheDocument();
    expect(screen.getByText(/8 min · 50% ukończone/)).toBeInTheDocument();
    unmount();

    renderCard({ ...base, status: 'OVERDUE', currentBlockIndex: 1 });
    expect(screen.getByText('Zaległy · 25%')).toBeInTheDocument();
  });

  it('zaległy, ale nigdy nieotwarty: „Zaległy” bez procentu, 0% ukończone', () => {
    renderCard({ ...base, status: 'OVERDUE', currentBlockIndex: 0 });
    expect(screen.getByText('Zaległy')).toBeInTheDocument();
    expect(screen.getByText(/0% ukończone/)).toBeInTheDocument();
  });

  it('ukończony: „Ukończony”, 100% i wynik; pasek w zieleni; bez wyniku - bez „wynik”', () => {
    const { container, unmount } = renderCard({ ...base, status: 'COMPLETED', currentBlockIndex: 4, score: 75 });
    expect(screen.getByText('Ukończony')).toBeInTheDocument();
    expect(screen.getByText('8 min · 100% ukończone · wynik 75%')).toBeInTheDocument();
    expect(container.querySelector('.bg-emerald-400')).not.toBeNull();
    unmount();

    renderCard({ ...base, status: 'COMPLETED', score: null });
    expect(screen.queryByText(/wynik/)).not.toBeInTheDocument();
  });

  it('nierozpoczęty i rozpoczęty bez bloków: pasek bez wypełnienia', () => {
    const { container, unmount } = renderCard(base);
    expect(container.querySelector('.bg-purple-500, .bg-emerald-400, .bg-zinc-400')).toBeNull();
    unmount();
    const { container: noBlocks } = renderCard({ ...base, status: 'IN_PROGRESS', totalBlocks: 0 });
    expect(screen.getByText('W toku · 0%')).toBeInTheDocument();
    expect(noBlocks.querySelector('.bg-purple-500')).toBeNull();
  });

  it('aktywny moduł (z karty „Aktywna misja”) ma fioletową obwódkę; pozostałe nie', () => {
    const { unmount } = renderCard({ ...base, status: 'IN_PROGRESS', currentBlockIndex: 1 }, true);
    expect(screen.getByRole('link')).toHaveClass('ring-2', 'ring-accent');
    // Obrys fokusu dalej niż obwódka - inaczej fokus na aktywnej karcie byłby niewidoczny (WCAG 2.4.7).
    expect(screen.getByRole('link')).toHaveClass('focus-visible:outline-offset-[6px]');
    expect(screen.getByRole('link')).toHaveAttribute('data-active', 'true');
    unmount();
    renderCard(base);
    expect(screen.getByRole('link')).not.toHaveClass('ring-2');
  });

  it('bez pigułki „Obowiązkowy” - obowiązkowe pokazuje filtr nad listą', () => {
    renderCard({ ...base, mandatory: true });
    expect(screen.queryByText('Obowiązkowy')).not.toBeInTheDocument();
  });
});
