import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import ExperienceCard, { experienceAxes, topCategory } from './ExperienceCard';
import type { CourseAssignmentSummary } from '@/lib/courses-types';

const course = (id: string, category: string, status: CourseAssignmentSummary['status'], currentBlockIndex = 0): CourseAssignmentSummary => ({
  assignmentId: `a-${id}`,
  courseId: id,
  title: `Moduł ${id}`,
  category,
  durationMinutes: 5,
  mandatory: true,
  status,
  score: null,
  dueDate: null,
  completedAt: null,
  currentBlockIndex,
  totalBlocks: 10,
});

describe('Doświadczenie (D-308)', () => {
  it('co najmniej 3 kategorie - osie to kategorie, procent = średni postęp modułów kategorii', () => {
    const axes = experienceAxes([
      course('1', 'EMAIL_SECURITY', 'COMPLETED'),
      course('2', 'EMAIL_SECURITY', 'IN_PROGRESS', 5),
      course('3', 'IT_HYGIENE', 'NOT_STARTED'),
      course('4', 'MALWARE', 'OVERDUE', 2),
    ]);
    expect(axes).toEqual([
      { label: 'Bezpieczeństwo e-mail', percent: 75 },
      { label: 'Higiena IT', percent: 0 },
      { label: 'Złośliwe oprogramowanie', percent: 20 },
    ]);
  });

  it('mniej niż 3 kategorie - osie to moduły; radar i lista z tymi samymi numerami', () => {
    const courses = [course('1', 'EMAIL_SECURITY', 'COMPLETED'), course('2', 'EMAIL_SECURITY', 'IN_PROGRESS', 3), course('3', 'IT_HYGIENE', 'NOT_STARTED')];
    expect(experienceAxes(courses).map((axis) => axis.label)).toEqual(['Moduł 1', 'Moduł 2', 'Moduł 3']);
    render(<ExperienceCard courses={courses} />);
    expect(screen.getByRole('heading', { name: 'Doświadczenie' })).toBeInTheDocument();
    expect(screen.getByTestId('experience-radar')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1. Moduł 1100%', '2. Moduł 230%', '3. Moduł 30%']);
  });

  it('najmocniejsza kategoria do banera (D-341): tylko przy osiach-kategoriach i postępie powyżej 0', () => {
    expect(
      topCategory([course('1', 'EMAIL_SECURITY', 'COMPLETED'), course('2', 'IT_HYGIENE', 'IN_PROGRESS', 5), course('3', 'MALWARE', 'NOT_STARTED')]),
    ).toEqual({ label: 'Bezpieczeństwo e-mail', percent: 100 });
    // Mniej niż 3 kategorie - osie to moduły, kafelek pokazywałby tytuł modułu jako „kategorię”.
    expect(topCategory([course('1', 'EMAIL_SECURITY', 'COMPLETED'), course('2', 'IT_HYGIENE', 'NOT_STARTED')])).toBeNull();
    expect(topCategory([course('1', 'EMAIL_SECURITY', 'NOT_STARTED'), course('2', 'IT_HYGIENE', 'NOT_STARTED'), course('3', 'MALWARE', 'NOT_STARTED')])).toBeNull();
  });

  it('pasek przy każdej kategorii: wypełnienie = procent, przy 0% bez wypełnienia', () => {
    const { container } = render(<ExperienceCard courses={[course('1', 'EMAIL_SECURITY', 'IN_PROGRESS', 3), course('2', 'IT_HYGIENE', 'NOT_STARTED')]} />);
    const fills = Array.from(container.querySelectorAll<HTMLElement>('li .bg-accent'));
    expect(fills.map((fill) => fill.style.width)).toEqual(['30%']);
  });

  it('mniej niż 3 osie - sama lista bez radaru; brak modułów - brak karty', () => {
    const { unmount } = render(<ExperienceCard courses={[course('1', 'EMAIL_SECURITY', 'COMPLETED'), course('2', 'IT_HYGIENE', 'NOT_STARTED')]} />);
    expect(screen.queryByTestId('experience-radar')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    unmount();
    const { container } = render(<ExperienceCard courses={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
