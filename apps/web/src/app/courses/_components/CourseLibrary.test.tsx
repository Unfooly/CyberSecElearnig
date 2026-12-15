import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CourseLibrary from './CourseLibrary';
import type { CourseAssignmentSummary } from '@/lib/courses-types';

function course(overrides: Partial<CourseAssignmentSummary>): CourseAssignmentSummary {
  return {
    assignmentId: overrides.title ?? 'a',
    courseId: overrides.title ?? 'c',
    title: 'Kurs',
    category: 'GENERAL_AWARENESS',
    durationMinutes: 5,
    mandatory: false,
    status: 'NOT_STARTED',
    score: null,
    dueDate: null,
    completedAt: null,
    currentBlockIndex: 0,
    totalBlocks: 3,
    ...overrides,
  };
}

// Tytuły celowo różne od etykiet statusu na karcie ("Zaległy" itp.), żeby nie
// kolidowały w zapytaniach getByText.
const courses = [
  course({ assignmentId: 'a1', title: 'Kurs A (obowiązkowy)', mandatory: true }),
  course({ assignmentId: 'a2', title: 'Kurs B (opcjonalny, w toku)', mandatory: false, status: 'IN_PROGRESS' }),
  course({ assignmentId: 'a3', title: 'Kurs C (obowiązkowy, zaległy)', mandatory: true, status: 'OVERDUE' }),
];

describe('CourseLibrary - filtrowanie klienckie po zakładkach', () => {
  it('zakładka "Wszystkie" pokazuje wszystkie kursy z jednego przekazanego zestawu danych', () => {
    render(<CourseLibrary courses={courses} contentBase="/content" />);

    expect(screen.getByText('Kurs A (obowiązkowy)')).toBeInTheDocument();
    expect(screen.getByText('Kurs B (opcjonalny, w toku)')).toBeInTheDocument();
    expect(screen.getByText('Kurs C (obowiązkowy, zaległy)')).toBeInTheDocument();
  });

  it('zakładka "Obowiązkowe" pokazuje tylko mandatory=true', () => {
    render(<CourseLibrary courses={courses} contentBase="/content" />);

    fireEvent.click(screen.getByRole('button', { name: /Obowiązkowe/ }));

    expect(screen.getByText('Kurs A (obowiązkowy)')).toBeInTheDocument();
    expect(screen.getByText('Kurs C (obowiązkowy, zaległy)')).toBeInTheDocument();
    expect(screen.queryByText('Kurs B (opcjonalny, w toku)')).not.toBeInTheDocument();
  });

  it('zakładka "Zaległe" pokazuje tylko status=OVERDUE', () => {
    render(<CourseLibrary courses={courses} contentBase="/content" />);

    fireEvent.click(screen.getByRole('button', { name: /Zaległe/ }));

    expect(screen.getByText('Kurs C (obowiązkowy, zaległy)')).toBeInTheDocument();
    expect(screen.queryByText('Kurs A (obowiązkowy)')).not.toBeInTheDocument();
    expect(screen.queryByText('Kurs B (opcjonalny, w toku)')).not.toBeInTheDocument();
  });

  it('nie woła żadnego dodatkowego zapytania przy przełączaniu zakładek (filtrowanie czysto klienckie)', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    render(<CourseLibrary courses={courses} contentBase="/content" />);
    fireEvent.click(screen.getByRole('button', { name: /Obowiązkowe/ }));
    fireEvent.click(screen.getByRole('button', { name: /Zaległe/ }));
    fireEvent.click(screen.getByRole('button', { name: /Wszystkie/ }));

    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('pusta zakładka „Zaległe” to dobra wiadomość; pusty filtr „Obowiązkowe” - zwykły brak wyników (B-190)', () => {
    render(<CourseLibrary courses={[course({ mandatory: false, status: 'NOT_STARTED' })]} contentBase="/content" />);

    fireEvent.click(screen.getByRole('button', { name: /Zaległe/ }));
    expect(screen.getByRole('heading', { name: 'Brak zaległych modułów' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Zaległe/ })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: /Obowiązkowe/ }));
    expect(screen.getByRole('heading', { name: 'Brak modułów w tym widoku' })).toBeInTheDocument();
  });

  it('filtr segmentowy z licznikami (D-306): Wszystkie / Obowiązkowe / Zaległe; klik w aktywny zdejmuje filtr', () => {
    render(<CourseLibrary courses={courses} contentBase="/content" />);

    expect(screen.getByRole('group', { name: 'Pokaż moduły' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wszystkie (3)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Obowiązkowe (2)' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zaległe (1)' }));
    expect(screen.getByRole('button', { name: 'Zaległe (1)' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Zaległe (1)' }));
    expect(screen.getByRole('button', { name: 'Wszystkie (3)' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('selektor kategorii filtruje TEN SAM zestaw danych (bez dodatkowego zapytania)', () => {
    const mixedCategoryCourses = [
      course({ assignmentId: 'e1', title: 'Kurs e-mail', category: 'EMAIL_SECURITY' }),
      course({ assignmentId: 'p1', title: 'Kurs phishing', category: 'PHISHING_SOCIAL_ENGINEERING' }),
    ];
    render(<CourseLibrary courses={mixedCategoryCourses} contentBase="/content" />);

    fireEvent.change(screen.getByLabelText('Kategoria'), { target: { value: 'EMAIL_SECURITY' } });

    expect(screen.getByText('Kurs e-mail')).toBeInTheDocument();
    expect(screen.queryByText('Kurs phishing')).not.toBeInTheDocument();
  });

  it('selektor kategorii działa razem z zakładkami (oba filtry naraz)', () => {
    const mixedCourses = [
      course({ assignmentId: 'e1', title: 'E-mail obowiązkowy', category: 'EMAIL_SECURITY', mandatory: true }),
      course({ assignmentId: 'e2', title: 'E-mail opcjonalny', category: 'EMAIL_SECURITY', mandatory: false }),
    ];
    render(<CourseLibrary courses={mixedCourses} contentBase="/content" />);

    fireEvent.click(screen.getByRole('button', { name: /Obowiązkowe/ }));
    fireEvent.change(screen.getByLabelText('Kategoria'), { target: { value: 'EMAIL_SECURITY' } });

    expect(screen.getByText('E-mail obowiązkowy')).toBeInTheDocument();
    expect(screen.queryByText('E-mail opcjonalny')).not.toBeInTheDocument();
  });
});
