import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  isBoardPath: false,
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

  it('edytor: isBoardPath tylko przy zmianie - nowa ścieżka tylko z true, edycja bez zmiany pola bez isBoardPath, odznaczenie wysyła false', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'p1' }) });
    vi.stubGlobal('fetch', fetchMock);
    const save = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Zapisz ścieżkę' }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());
      const body = JSON.parse(fetchMock.mock.calls[0][1].body);
      fetchMock.mockClear();
      cleanup();
      return body;
    };

    render(<LearningPathEditor path={null} courses={courses} onClose={() => {}} onSaved={() => {}} />);
    fireEvent.change(screen.getByLabelText('Nazwa'), { target: { value: 'Zarząd' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Ścieżka NIS2 dla zarządu/ }));
    expect(await save()).toMatchObject({ isBoardPath: true });

    render(<LearningPathEditor path={{ ...path, isBoardPath: true }} courses={courses} onClose={() => {}} onSaved={() => {}} />);
    expect(await save()).not.toHaveProperty('isBoardPath');

    render(<LearningPathEditor path={path} courses={courses} onClose={() => {}} onSaved={() => {}} />);
    expect(await save()).not.toHaveProperty('isBoardPath');

    render(<LearningPathEditor path={{ ...path, isBoardPath: true }} courses={courses} onClose={() => {}} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Ścieżka NIS2 dla zarządu/ }));
    expect(await save()).toEqual(expect.objectContaining({ isBoardPath: false }));
  });

  it('edytor: ścieżka NIS2 dla zarządu (D-241) - pole z opisem, stan z danych ścieżki, wysyłane isBoardPath', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'p1' }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<LearningPathEditor path={path} courses={courses} onClose={() => {}} onSaved={() => {}} />);

    const checkbox = screen.getByRole('checkbox', { name: 'Ścieżka NIS2 dla zarządu (jedna w organizacji)' });
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toHaveAccessibleDescription(/oznaczenie przejdzie na tę/);
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz ścieżkę' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ isBoardPath: true });

    cleanup();
    render(<LearningPathEditor path={{ ...path, isBoardPath: true }} courses={courses} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByRole('checkbox', { name: /Ścieżka NIS2 dla zarządu/ })).toBeChecked();
  });

  it('sekcja: pigułka „NIS2 dla zarządu” tylko przy oznaczonej ścieżce', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => [{ ...path, id: 'p2', name: 'Zarząd', isBoardPath: true }, path] }),
    );
    render(<LearningPathsSection courses={courses} departments={[]} onAssigned={() => {}} />);
    expect(await screen.findByText('Zarząd')).toBeInTheDocument();
    const pills = screen.getAllByText('NIS2 dla zarządu');
    expect(pills).toHaveLength(1);
    expect(pills[0].parentElement).toHaveTextContent('Zarząd');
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
    // Makieta (D-303): opis ścieżki nie trafia na kartę (opis seeda demo to znacznik techniczny), Usuń pod „•••”.
    expect(screen.queryByText('Pierwsze dni')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Usuń/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Akcje: ścieżka Onboarding' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Usuń ścieżkę' }));
    expect(await screen.findByText('Nie masz jeszcze żadnej ścieżki')).toBeInTheDocument();
    expect(fetchMock.mock.calls[1]).toEqual(['/api/learning-paths/p1', { method: 'DELETE' }]);
  });

  it('„Nowa ścieżka” z nagłówka strony (licznik newPathRequest) otwiera edytor', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [path] }));
    const { rerender } = render(<LearningPathsSection courses={courses} departments={[]} onAssigned={() => {}} />);
    expect(await screen.findByText('Onboarding')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<LearningPathsSection courses={courses} departments={[]} onAssigned={() => {}} newPathRequest={1} />);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    // Zamknięcie i kolejne kliknięcie (licznik 2) otwiera edytor ponownie.
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Anuluj' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    rerender(<LearningPathsSection courses={courses} departments={[]} onAssigned={() => {}} newPathRequest={2} />);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('montaż sekcji przy liczniku > 0 nie otwiera edytora sam', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [path] }));
    render(<LearningPathsSection courses={courses} departments={[]} onAssigned={() => {}} newPathRequest={3} />);
    expect(await screen.findByText('Onboarding')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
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
