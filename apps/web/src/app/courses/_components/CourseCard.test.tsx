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
  it('cała karta to jeden link: nazwa „tytuł. status. czas. obowiązkowy/opcjonalny. akcja”, opis jako aria-describedby; tytuł h3; bez osobnych przycisków', () => {
    renderCard({ ...base, subtitle: 'Jak nie dać się złapać na maile.' });

    const link = screen.getByRole('link');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(link).toHaveAttribute('href', '/courses/course-1');
    expect(link).toHaveAccessibleName('Rozpoznawanie phishingu. Nie rozpoczęto. 8 min. Opcjonalny. Rozpocznij');
    expect(link).toHaveAccessibleDescription('Jak nie dać się złapać na maile.');
    expect(screen.getByRole('heading', { level: 3, name: 'Rozpoznawanie phishingu' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    // Żadna karta nie ma pełnego fioletu - jedyne pełne CTA jest w „Aktualnym module”.
    expect(link.querySelector('.bg-accent-solid')).toBeNull();
  });

  it('metadane: sam czas (bez liczby bloków); pod paskiem „Opcjonalny”/„Obowiązkowy” zamiast procentu i „Rozpocznij →”; bez miniatury - ikona tematu', () => {
    const mandatoryCard = renderCard({ ...base, mandatory: true });
    expect(screen.getByText('Obowiązkowy')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAccessibleName('Rozpoznawanie phishingu. Nie rozpoczęto. 8 min. Obowiązkowy. Rozpocznij');
    mandatoryCard.unmount();

    const { container } = renderCard(base);
    expect(screen.getByText('8 min')).toBeInTheDocument();
    expect(screen.getByText('Opcjonalny')).toBeInTheDocument();
    expect(screen.queryByText(/blok/)).not.toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
    expect(screen.getByText('Rozpocznij →')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
    // D-343: neutralny kafel ikony - biały z ramką (tło `hover` zlewałoby się z tłem okładki `raised`), bez miękkiego fioletu.
    const tile = container.querySelector('[data-cover-icon]')!;
    expect(tile).toHaveClass('border', 'bg-surface', 'text-ink');
    expect(tile).not.toHaveClass('bg-accent-soft');
  });

  it('z miniaturą - obrazek ozdobny (bez alt) w górnej warstwie', () => {
    const { container } = renderCard({ ...base, thumbnail: 'assets/m/miniatura.1a2b3c4d.svg' });
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute('alt', '');
  });

  it('rozpoczęty: „W toku · X%”, sam czas, „Kontynuuj →”; ukończony: „Ukończony”, bez procentu pod paskiem, „Podsumowanie →”, zielony pasek', () => {
    const { unmount } = renderCard({ ...base, status: 'IN_PROGRESS', currentBlockIndex: 2 });
    expect(screen.getByText('W toku · 50%')).toBeInTheDocument();
    expect(screen.getByText('8 min')).toBeInTheDocument();
    expect(screen.getByText('Kontynuuj →')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAccessibleName('Rozpoznawanie phishingu. W toku · 50%. 8 min. Opcjonalny. Kontynuuj');
    unmount();

    const { container } = renderCard({ ...base, status: 'COMPLETED', currentBlockIndex: 4, score: 75, completionXp: 100 });
    // Nagroda już zdobyta - bez „+100 XP”; wynik jest w podsumowaniu modułu, nie na karcie (D-340).
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
    expect(screen.queryByText(/75/)).not.toBeInTheDocument();
    expect(screen.getByText('Ukończony')).toBeInTheDocument();
    expect(screen.getByText('8 min')).toBeInTheDocument();
    expect(screen.queryByText('100%')).not.toBeInTheDocument();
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
    // Panel to <div> (h3 nie może leżeć w <span>); wysunięty kończy się pod pigułkami (40 px).
    expect(panel.tagName).toBe('DIV');
    expect(panel).toHaveClass('top-[96px]', '[@media(hover:hover)]:group-hover:top-[40px]', 'group-focus-visible:top-[40px]', 'motion-reduce:transition-none');
    expect(screen.getByText('Opis modułu.')).toHaveClass('line-clamp-1', '[@media(hover:hover)]:group-hover:line-clamp-3');
  });

  it('na dotyku (hover: none) panel startuje wyżej, a tytuł zawsze ma 2 linie', () => {
    const { container } = renderCard(base);
    const title = container.querySelector('h3') as HTMLElement;
    expect(title).toHaveClass('line-clamp-1', '[@media(hover:none)]:line-clamp-2');
    expect(title.parentElement).toHaveClass('[@media(hover:none)]:top-[76px]');
  });

  it('pigułki na miniaturze: ciemne nieprzezroczyste tło i biały tekst (kontrast niezależny od obrazka)', () => {
    renderCard({ ...base, status: 'OVERDUE', currentBlockIndex: 1, completionXp: 100 });
    expect(screen.getByText('Zaległy · 25%').closest('span')).toHaveClass('bg-black/70', 'text-white');
    expect(screen.getByText('+100 XP')).toHaveClass('bg-black/70', 'text-white');
  });

  it('moduł bez bloków: sam czas, bez procentu pod paskiem i pusty pasek', () => {
    const { container } = renderCard({ ...base, status: 'IN_PROGRESS', totalBlocks: 0, currentBlockIndex: 0 });
    expect(screen.getByText('8 min')).toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
    expect(container.querySelector('.bg-accent.h-full')).toBeNull();
  });

  it('aktywny moduł (ten z karty „Aktualny moduł”) z fioletową ramką; pozostałe bez', () => {
    const { unmount } = renderCard(base, true);
    expect(screen.getByRole('link')).toHaveAttribute('data-active', 'true');
    // D-343 etap 3: fioletowa ramka 2 px, bez poświaty i cienia; promień z tokenu.
    expect(screen.getByRole('link')).toHaveClass('border-2', 'border-accent', 'rounded-card');
    expect(screen.getByRole('link').className).not.toMatch(/ring-1|shadow-|rounded-2xl/);
    unmount();

    renderCard(base);
    expect(screen.getByRole('link')).not.toHaveAttribute('data-active');
    expect(screen.getByRole('link')).toHaveClass('border-border');
  });
});
