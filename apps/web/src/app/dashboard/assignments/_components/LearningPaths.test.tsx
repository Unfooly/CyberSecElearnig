import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import LearningPathEditor from './LearningPathEditor';
import AssignPathModal, { pathAssignSummary } from './AssignPathModal';
import LearningPathsSection from './LearningPathsSection';
import type { CourseAssignmentOverview, LearningPath } from '@/lib/assignment-types';

const course = (courseId: string, title: string): CourseAssignmentOverview => ({
  courseId,
  title,
  category: 'GENERAL_AWARENESS',
  durationMinutes: 10,
  thumbnail: null,
  assigned: 0,
  mandatory: 0,
  completed: 0,
  inProgress: 0,
  overdue: 0,
});
const courses = [course('c1', 'Poczta'), course('c2', 'Hasła'), course('c3', 'Łańcuszek')];
const path: LearningPath = {
  id: 'p1',
  name: 'Onboarding',
  description: 'Pierwsze dni',
  courses: [
    { courseId: 'c1', title: 'Poczta', durationMinutes: 10, dueInDays: 7 },
    { courseId: 'c2', title: 'Hasła', durationMinutes: 10, dueInDays: 14 },
  ],
  updatedAt: '2026-11-30T10:00:00.000Z',
};

describe('Ścieżki szkoleń (D-235)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('edytor: nowa ścieżka - dodanie kursu, zmiana kolejności i terminu, POST z kursami w kolejności', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'p9' }) });
    vi.stubGlobal('fetch', fetchMock);
    const onSaved = vi.fn();
    render(<LearningPathEditor path={null} courses={courses} onClose={() => {}} onSaved={onSaved} />);

    fireEvent.change(screen.getByLabelText('Nazwa'), { target: { value: 'Onboarding' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dodaj kurs' }));
    fireEvent.change(screen.getByLabelText('Termin kursu 2 w dniach'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Przesuń w górę: Hasła' }));
    // Wiersz jest teraz pierwszy - „w górę” nieaktywne, fokus na „w dół” tego samego kursu.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Przesuń w dół: Hasła' })).toHaveFocus());
    expect(screen.getByLabelText('Kurs 1')).toHaveValue('c2');
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz ścieżkę' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/learning-paths');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({
      name: 'Onboarding',
      courses: [
        { courseId: 'c2', dueInDays: 21 },
        { courseId: 'c1', dueInDays: 7 },
      ],
    });
  });

  it('edytor: brak nazwy i błąd API - komunikaty po polsku', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: ['courses.0.dueInDays must not be greater than 365'] }) }));
    render(<LearningPathEditor path={null} courses={courses} onClose={() => {}} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz ścieżkę' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Podaj nazwę ścieżki');

    fireEvent.change(screen.getByLabelText('Nazwa'), { target: { value: 'Onboarding' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz ścieżkę' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Nie udało się zapisać ścieżki - sprawdź kursy i terminy.'));
  });

  it('edytor: powtórzony kurs - komunikat bez żądania; edycja istniejącej idzie PUT', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'p1' }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<LearningPathEditor path={path} courses={courses} onClose={() => {}} onSaved={() => {}} />);

    fireEvent.change(screen.getByLabelText('Kurs 2'), { target: { value: 'c1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz ścieżkę' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kurs może być w ścieżce tylko raz.');
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Kurs 2'), { target: { value: 'c3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz ścieżkę' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe('/api/learning-paths/p1');
    expect(fetchMock.mock.calls[0][1].method).toBe('PUT');
  });

  it('przypisanie ścieżki: pokazuje kursy z terminami i wysyła odbiorców', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ courses: 2, people: 3, created: 5, updated: 1, skippedCompleted: 0 }) });
    vi.stubGlobal('fetch', fetchMock);
    const onAssigned = vi.fn();
    render(<AssignPathModal path={path} departments={[{ id: 'd1', name: 'IT' }]} onClose={() => {}} onAssigned={onAssigned} />);

    expect(screen.getByText('Hasła - termin za 14 dni')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Wybranym działom'));
    fireEvent.click(screen.getByLabelText('IT'));
    fireEvent.click(screen.getByRole('button', { name: 'Przypisz ścieżkę' }));

    await waitFor(() => expect(onAssigned).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe('/api/learning-paths/p1/assign');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ audience: 'DEPARTMENTS', departmentIds: ['d1'] });
    expect(pathAssignSummary({ courses: 2, people: 3, created: 5, updated: 1, skippedCompleted: 0, invalidatedCertificates: 0 })).toBe(
      'Ścieżka przypisana 3 osobom (2 kursy); nowych przypisań: 5; już rozpoczęte lub przypisane: 1.',
    );
    expect(pathAssignSummary({ courses: 2, people: 1, created: 1, updated: 0, skippedCompleted: 1, invalidatedCertificates: 1 })).toBe(
      'Ścieżka przypisana 1 osobie (2 kursy); nowych przypisań: 1; ukończone wcześniej: 1; certyfikaty, które straciły ważność: 1.',
    );
  });

  it('sekcja: lista ścieżek, usunięcie po potwierdzeniu', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [path] })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'p1' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => [] });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<LearningPathsSection courses={courses} departments={[]} onAssigned={() => {}} />);

    expect(await screen.findByText('Onboarding')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Usuń ścieżkę: Onboarding' }));
    expect(await screen.findByText('Nie masz jeszcze żadnej ścieżki.')).toBeInTheDocument();
    expect(fetchMock.mock.calls[1]).toEqual(['/api/learning-paths/p1', { method: 'DELETE' }]);
  });

  it('osoby i certyfikaty (D-236): komplet - przycisk certyfikatu, w toku - postęp; zwinięte domyślnie', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [path] })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          { enrollmentId: 'e1', name: 'Anna Nowak', email: 'anna@firma.pl', completed: 2, total: 2, certificateReady: true },
          { enrollmentId: 'e2', name: '', email: 'jan@firma.pl', completed: 1, total: 2, certificateReady: false },
        ],
      });
    vi.stubGlobal('fetch', fetchMock);
    render(<LearningPathsSection courses={courses} departments={[]} onAssigned={() => {}} />);

    const toggle = await screen.findByRole('button', { name: 'Osoby i certyfikaty: Onboarding' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    expect(await screen.findByRole('button', { name: 'Pobierz certyfikat: Anna Nowak' })).toBeInTheDocument();
    expect(screen.getByText('Ukończone 1 z 2')).toBeInTheDocument();
    expect(screen.getByText('jan@firma.pl')).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toBe('/api/learning-paths/p1/people');
  });
});
