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
  it('nowy moduł: tytuł, „N min” bez liczby bloków, pasek z procentem i jeden przycisk „Rozpocznij naukę”; bez powtórzeń', () => {
    render(<NextCaseHero courses={[course('1', 'COMPLETED'), course('2', 'NOT_STARTED', { mandatory: true }), course('3', 'NOT_STARTED')]} contentBase="/content" />);

    expect(screen.getByRole('heading', { level: 2, name: 'Sprawa 2' })).toBeInTheDocument();
    // D-344: nad paskiem sam czas (bez „Y z Z bloków”), procent po prawej paska.
    expect(screen.getByText('8 min')).toBeInTheDocument();
    expect(screen.queryByText(/blok/)).not.toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Postęp: Sprawa 2' })).toHaveAttribute('aria-valuenow', '0');
    // Bez XP z API - pigułka bez „+X XP”.
    expect(screen.getByText('Aktualny moduł')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rozpocznij naukę' })).toHaveAttribute('href', '/courses/2');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    // Usunięte powtórzenia (sekcja 5.1 specyfikacji).
    expect(screen.queryByText(/Następny moduł/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ukończone:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/około/)).not.toBeInTheDocument();
  });

  it('D-340: opis modułu i „+X XP” z API w pigułce; bez opisu - bez linii', () => {
    const { unmount } = render(
      <NextCaseHero courses={[course('2', 'NOT_STARTED', { subtitle: 'Odbierz podejrzany telefon.', completionXp: 100 })]} contentBase="/content" />,
    );
    expect(screen.getByText('Odbierz podejrzany telefon.')).toBeInTheDocument();
    expect(screen.getByText('Aktualny moduł · +100 XP')).toBeInTheDocument();
    unmount();

    render(<NextCaseHero courses={[course('2', 'NOT_STARTED', { subtitle: '   ' })]} contentBase="/content" />);
    expect(screen.queryByText('Odbierz podejrzany telefon.')).not.toBeInTheDocument();
  });

  it('D-348: Vishing ma dużą ilustrację z makiety; moduł bez niej - swoją miniaturę', () => {
    const { container, unmount } = render(
      <NextCaseHero courses={[course('2', 'NOT_STARTED', { thumbnail: 'assets/glos-z-helpdesku/images/miniatura.1a2b3c4d.webp' })]} contentBase="/content" />,
    );
    expect(container.querySelector('img')).toHaveAttribute('src', '/modules/glos-z-helpdesku-baner.webp');
    unmount();

    const { container: other } = render(
      <NextCaseHero courses={[course('3', 'NOT_STARTED', { thumbnail: 'assets/na-skroty/images/miniatura.1a2b3c4d.webp' })]} contentBase="/content" />,
    );
    expect(other.querySelector('img')?.getAttribute('src')).toMatch(/^\/content\//);
  });

  it('rozpoczęty zaległy: „Kontynuuj naukę”, pigułka „Zaległy” i pasek z blokami', () => {
    render(<NextCaseHero courses={[course('9', 'OVERDUE')]} contentBase="/content" />);

    expect(screen.getByText('Zaległy')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kontynuuj naukę' })).toHaveAttribute('href', '/courses/9');
    expect(screen.getByRole('progressbar', { name: 'Postęp: Sprawa 9' })).toHaveAttribute('aria-valuenow', '30');
    // D-343: wypełnienie w kolorze akcentu ciemnego motywu (#8B5CF6), jednolite - bez gradientu i bez palety „purple”.
    const fill = screen.getByRole('progressbar', { name: 'Postęp: Sprawa 9' }).querySelector('[data-progress-fill]')!;
    expect(fill).toHaveClass('bg-[#8B5CF6]');
    expect(fill.className).not.toMatch(/gradient|purple/);
    expect(screen.queryByText(/blok/)).not.toBeInTheDocument();
    expect(screen.getByText('30%')).toBeInTheDocument();
  });

  it('zaległy nieotwarty: pigułka „Zaległy”, ale „Rozpocznij naukę”', () => {
    render(<NextCaseHero courses={[course('9', 'OVERDUE', { currentBlockIndex: 0 })]} contentBase="/content" />);
    expect(screen.getByText('Zaległy')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rozpocznij naukę' })).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
  });

  it('moduł z jednym blokiem (pasek 100%) i moduł bez bloków (bez paska)', () => {
    const { unmount } = render(<NextCaseHero courses={[course('1', 'IN_PROGRESS', { currentBlockIndex: 1, totalBlocks: 1 })]} contentBase="/content" />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    unmount();
    render(<NextCaseHero courses={[course('1', 'NOT_STARTED', { totalBlocks: 0 })]} contentBase="/content" />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText('8 min')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rozpocznij naukę' })).toBeInTheDocument();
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
