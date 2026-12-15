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

describe('CourseCard - kafelek modułu wg makiety (D-348)', () => {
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

  it('moduł z makiety: ilustracja i krótki opis z lib/module-art zamiast miniatury i opisu z API', () => {
    const { container } = renderCard({ ...base, subtitle: 'Opis z API.', thumbnail: 'assets/glos-z-helpdesku/images/miniatura.1a2b3c4d.webp' });
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', '/modules/glos-z-helpdesku.webp');
    expect(img).toHaveAttribute('alt', '');
    expect(screen.getByRole('link')).toHaveAccessibleDescription('Telefoniczne próby wyłudzenia haseł, kodów i danych przez rzekome IT.');
    expect(screen.queryByText('Opis z API.')).not.toBeInTheDocument();
  });

  it('moduł spoza listy: miniatura (ozdobna, bez alt) i opis z API; bez miniatury - ikona tematu', () => {
    const { container, unmount } = renderCard({ ...base, subtitle: 'Opis z API.', thumbnail: 'assets/m/miniatura.1a2b3c4d.svg' });
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
    expect(container.querySelector('img')?.getAttribute('src')).toMatch(/^\/content\//);
    expect(screen.getByText('Opis z API.')).toBeInTheDocument();
    unmount();

    const { container: bare } = renderCard({ ...base, subtitle: '  ' });
    expect(bare.querySelector('img')).toBeNull();
    expect(bare.querySelector('[data-cover-icon]')).not.toBeNull();
    expect(screen.getByRole('link')).not.toHaveAttribute('aria-describedby');
  });

  it('nierozpoczęty: linia zamiast paska, „Obowiązkowy”/„Opcjonalny”, sam czas bez bloków i bez procentu', () => {
    const mandatoryCard = renderCard({ ...base, mandatory: true });
    expect(screen.getByText('Obowiązkowy')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAccessibleName('Rozpoznawanie phishingu. Nie rozpoczęto. 8 min. Obowiązkowy. Rozpocznij');
    mandatoryCard.unmount();

    const { container } = renderCard(base);
    expect(screen.getByText('Nie rozpoczęto')).toBeInTheDocument();
    expect(screen.getByText('8 min')).toBeInTheDocument();
    expect(screen.getByText('Opcjonalny')).toBeInTheDocument();
    expect(screen.getByText('Rozpocznij')).toBeInTheDocument();
    expect(screen.queryByText(/blok/)).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(container.querySelector('[data-progress]')).toBeNull();
  });

  it('rozpoczęty: „W toku · X%”, „Kontynuuj naukę”, pasek; ukończony: zielony pasek, „Podsumowanie”, bez „+X XP” i wyniku', () => {
    const { container: started, unmount } = renderCard({ ...base, status: 'IN_PROGRESS', currentBlockIndex: 2 });
    expect(screen.getByText('W toku · 50%')).toBeInTheDocument();
    expect(screen.getByText('Kontynuuj naukę')).toBeInTheDocument();
    expect(started.querySelector('[data-progress-fill]')).toHaveStyle({ width: '50%' });
    expect(screen.getByRole('link')).toHaveAccessibleName('Rozpoznawanie phishingu. W toku · 50%. 8 min. Opcjonalny. Kontynuuj naukę');
    unmount();

    const { container } = renderCard({ ...base, status: 'COMPLETED', currentBlockIndex: 4, score: 75, completionXp: 100 });
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
    expect(screen.queryByText(/75/)).not.toBeInTheDocument();
    expect(screen.getByText('Ukończony')).toBeInTheDocument();
    expect(screen.getByText('Podsumowanie')).toBeInTheDocument();
    expect(container.querySelector('[data-progress-fill]')).toHaveClass('bg-success');
  });

  it('zaległy rozpoczęty: „Zaległy · X%” i „Kontynuuj naukę”; zaległy nieotwarty: „Zaległy” i „Rozpocznij”', () => {
    const { unmount } = renderCard({ ...base, status: 'OVERDUE', currentBlockIndex: 1 });
    expect(screen.getByText('Zaległy · 25%')).toBeInTheDocument();
    expect(screen.getByText('Kontynuuj naukę')).toBeInTheDocument();
    unmount();

    renderCard({ ...base, status: 'OVERDUE', currentBlockIndex: 0 });
    expect(screen.getByText('Zaległy')).toBeInTheDocument();
    expect(screen.getByText('Rozpocznij')).toBeInTheDocument();
  });

  it('„+X XP” z API; bez danych - bez pigułki', () => {
    const { unmount } = renderCard({ ...base, completionXp: 100 });
    expect(screen.getByText('+100 XP')).toBeInTheDocument();
    unmount();

    renderCard(base);
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
  });

  it('moduł bez bloków: pusty pasek, bez wypełnienia', () => {
    const { container } = renderCard({ ...base, status: 'IN_PROGRESS', totalBlocks: 0, currentBlockIndex: 0 });
    expect(container.querySelector('[data-progress]')).not.toBeNull();
    expect(container.querySelector('[data-progress-fill]')).toBeNull();
  });

  it('aktywny moduł (ten z karty „Aktualny moduł”) z fioletową ramką; pozostałe bez', () => {
    const { unmount } = renderCard(base, true);
    expect(screen.getByRole('link')).toHaveAttribute('data-active', 'true');
    expect(screen.getByRole('link')).toHaveClass('border-2', 'border-accent', 'rounded-card');
    unmount();

    renderCard(base);
    expect(screen.getByRole('link')).not.toHaveAttribute('data-active');
    expect(screen.getByRole('link')).toHaveClass('border-border');
  });
});
