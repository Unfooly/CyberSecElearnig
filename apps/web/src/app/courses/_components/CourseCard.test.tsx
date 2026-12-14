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

describe('CourseCard - karta z wysuwanym opisem (D-340)', () => {
  it('cała karta to jeden link: nazwa „tytuł. status. akcja”, opis jako aria-describedby; tytuł h3; bez osobnych przycisków', () => {
    renderCard({ ...base, subtitle: 'Jak nie dać się złapać na maile.' });

    const link = screen.getByRole('link');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(link).toHaveAttribute('href', '/courses/course-1');
    expect(link).toHaveAccessibleName('Rozpoznawanie phishingu. Nie rozpoczęto. Rozpocznij');
    expect(link).toHaveAccessibleDescription('Jak nie dać się złapać na maile.');
    expect(screen.getByRole('heading', { level: 3, name: 'Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    // Żadna karta nie ma pełnego fioletu - jedyne pełne CTA jest w „Aktualnej misji”.
    expect(link.querySelector('.bg-accent-solid')).toBeNull();
  });

  it('metadane „N min · Y z Z bloków”, procent i „Rozpocznij →”; bez miniatury - ikona tematu', () => {
    const { container } = renderCard(base);
    expect(screen.getByText('8 min · 0 z 4 bloków')).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByText('Rozpocznij →')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('z miniaturą - obrazek ozdobny (bez alt) w górnej warstwie', () => {
    const { container } = renderCard({ ...base, thumbnail: 'assets/m/miniatura.1a2b3c4d.svg' });
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute('alt', '');
  });

  it('rozpoczęty: „W toku · X%”, bloki, „Kontynuuj →”; ukończony: „Ukończony”, wszystkie bloki, 100%, „Podsumowanie →”, zielony pasek', () => {
    const { unmount } = renderCard({ ...base, status: 'IN_PROGRESS', currentBlockIndex: 2 });
    expect(screen.getByText('W toku · 50%')).toBeInTheDocument();
    expect(screen.getByText('8 min · 2 z 4 bloków')).toBeInTheDocument();
    expect(screen.getByText('Kontynuuj →')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAccessibleName('Rozpoznawanie phishingu. W toku · 50%. Kontynuuj');
    unmount();

    const { container } = renderCard({ ...base, status: 'COMPLETED', currentBlockIndex: 4, score: 75 });
    expect(screen.getByText('Ukończony')).toBeInTheDocument();
    expect(screen.getByText('8 min · 4 z 4 bloków')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('Podsumowanie →')).toBeInTheDocument();
    expect(container.querySelector('.bg-success')).not.toBeNull();
  });

  it('zaległy rozpoczęty: „Zaległy · X%” i „Kontynuuj”; zaległy nieotwarty: „Zaległy” i „Rozpocznij”', () => {
    const { unmount } = renderCard({ ...base, status: 'OVERDUE', currentBlockIndex: 1 });
    expect(screen.getByText('Zaległy · 25%')).toBeInTheDocument();
    expect(screen.getByText('Kontynuuj →')).toBeInTheDocument();
    unmount();

    renderCard({ ...base, status: 'OVERDUE', currentBlockIndex: 0 });
    expect(screen.getByText('Zaległy')).toBeInTheDocument();
    expect(screen.getByText('Rozpocznij →')).toBeInTheDocument();
  });

  it('„+X XP” i opis z API; bez danych - bez pigułki XP i bez opisu', () => {
    const { unmount } = renderCard({ ...base, subtitle: 'Opis modułu.', completionXp: 100 });
    expect(screen.getByText('+100 XP')).toBeInTheDocument();
    expect(screen.getByText('Opis modułu.')).toBeInTheDocument();
    unmount();

    renderCard({ ...base, subtitle: '  ' });
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
    expect(screen.getByRole('link')).not.toHaveAttribute('aria-describedby');
  });

  it('wysuwanie panelu tylko z kursorem (hover: hover) i przy fokusie z klawiatury; bez animacji przy reduced motion', () => {
    const { container } = renderCard({ ...base, subtitle: 'Opis modułu.' });
    const panel = container.querySelector('h3')?.parentElement as HTMLElement;
    expect(panel).toHaveClass('top-[96px]', '[@media(hover:hover)]:group-hover:top-[14px]', 'group-focus-visible:top-[14px]', 'motion-reduce:transition-none');
    expect(screen.getByText('Opis modułu.')).toHaveClass('line-clamp-1', '[@media(hover:hover)]:group-hover:line-clamp-4');
  });

  it('aktywny moduł (ten z „Aktualnej misji”) z fioletową ramką; pozostałe bez', () => {
    const { unmount } = renderCard(base, true);
    expect(screen.getByRole('link')).toHaveAttribute('data-active', 'true');
    expect(screen.getByRole('link')).toHaveClass('border-accent', 'ring-1');
    unmount();

    renderCard(base);
    expect(screen.getByRole('link')).not.toHaveAttribute('data-active');
    expect(screen.getByRole('link')).toHaveClass('border-border');
  });
});
