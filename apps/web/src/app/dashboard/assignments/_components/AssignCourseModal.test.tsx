import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AssignCourseModal, { assignSummary } from './AssignCourseModal';
import type { CourseAssignmentOverview } from '@/lib/assignment-types';

const course: CourseAssignmentOverview = {
  courseId: 'c1',
  title: 'Łańcuszek',
  category: 'GENERAL_AWARENESS',
  durationMinutes: 12,
  thumbnail: null,
  assigned: 0,
  mandatory: 0,
  completed: 0,
  inProgress: 0,
  overdue: 0,
};

describe('AssignCourseModal (D-232)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('bez kursu z listy (D-352): kurs wybiera się w oknie, bez wyboru nic nie wysyła', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ created: 1, updated: 0, skippedCompleted: 0 }) });
    vi.stubGlobal('fetch', fetchMock);
    const onAssigned = vi.fn();
    render(<AssignCourseModal course={null} courses={[course]} departments={[]} onClose={() => {}} onAssigned={onAssigned} />);
    fireEvent.click(screen.getByRole('button', { name: 'Przypisz' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Wybierz kurs.');
    expect(screen.getByRole('combobox', { name: 'Kurs do przypisania' })).toHaveAccessibleDescription('Wybierz kurs.');
    expect(screen.getByRole('combobox', { name: 'Kurs do przypisania' })).toBeInvalid();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('combobox', { name: 'Kurs do przypisania' }), { target: { value: 'c1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Przypisz' }));
    await waitFor(() => expect(onAssigned).toHaveBeenCalledWith({ created: 1, updated: 0, skippedCompleted: 0 }, 'c1'));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).courseId).toBe('c1');
  });

  it('przypisuje całej organizacji z terminem na koniec wybranego dnia i obowiązkiem', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ created: 3, updated: 1, skippedCompleted: 0 }) });
    vi.stubGlobal('fetch', fetchMock);
    const onAssigned = vi.fn();
    render(<AssignCourseModal course={course} departments={[]} onClose={() => {}} onAssigned={onAssigned} />);

    fireEvent.change(screen.getByLabelText('Data terminu'), { target: { value: '2099-03-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Przypisz' }));

    await waitFor(() => expect(onAssigned).toHaveBeenCalledWith({ created: 3, updated: 1, skippedCompleted: 0 }, 'c1'));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/course-assignments');
    // Koniec dnia 10.03 w Europe/Warsaw (CET, UTC+1) = 22:59:59.999 UTC.
    expect(JSON.parse(init.body)).toEqual({ courseId: 'c1', audience: 'ALL', dueDate: '2099-03-10T22:59:59.999Z', mandatory: true });
  });

  it('działy bez zaznaczenia - komunikat zamiast żądania; bez terminu - pole dueDate pominięte', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ created: 1, updated: 0, skippedCompleted: 0 }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<AssignCourseModal course={course} departments={[{ id: 'd1', name: 'IT' }]} onClose={() => {}} onAssigned={() => {}} />);

    fireEvent.click(screen.getByLabelText('Wybranym działom'));
    fireEvent.click(screen.getByRole('button', { name: 'Przypisz' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Zaznacz co najmniej jeden dział.');
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('IT'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Termin ukończenia' }));
    fireEvent.click(screen.getByLabelText(/Obowiązkowy/));
    fireEvent.click(screen.getByRole('button', { name: 'Przypisz' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ courseId: 'c1', audience: 'DEPARTMENTS', departmentIds: ['d1'], mandatory: false });
  });

  it('wskazane osoby: wyszukiwanie (bez operatora platformy), dodanie i usunięcie, userIds w ciele', async () => {
    const user = (id: string, firstName: string, role = 'EMPLOYEE') => ({
      id,
      email: `${id}@firma.test`,
      firstName,
      lastName: 'Test',
      role,
      status: 'ACTIVE',
      department: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith('/api/users')
          ? { ok: true, json: async () => ({ items: [user('u1', 'Anna'), user('u2', 'Bartek'), user('op', 'Operator', 'SUPER_ADMIN')], total: 3 }) }
          : { ok: true, json: async () => ({ created: 1, updated: 0, skippedCompleted: 0 }) },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<AssignCourseModal course={course} departments={[]} onClose={() => {}} onAssigned={() => {}} />);

    fireEvent.click(screen.getByLabelText('Wskazanym osobom'));
    fireEvent.change(screen.getByLabelText('Szukaj pracownika'), { target: { value: 'te' } });
    expect(await screen.findByText('Wyniki: 2')).toBeInTheDocument();
    expect(screen.queryByText(/Operator/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Dodaj: Anna Test' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dodaj: Bartek Test' }));
    fireEvent.click(screen.getByRole('button', { name: 'Usuń Bartek Test' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Termin ukończenia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Przypisz' }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url === '/api/course-assignments')).toBe(true));
    const post = fetchMock.mock.calls.find(([url]) => url === '/api/course-assignments') as unknown as [string, RequestInit];
    expect(JSON.parse(post[1].body as string)).toEqual({ courseId: 'c1', audience: 'USERS', userIds: ['u1'], mandatory: true });
  });

  it('błąd API pokazuje komunikat z serwera', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'Nieprawidłowa lista odbiorców.' }) }));
    render(<AssignCourseModal course={course} departments={[]} onClose={() => {}} onAssigned={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Przypisz' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nieprawidłowa lista odbiorców.');
  });

  it('assignSummary odmienia liczebniki', () => {
    expect(assignSummary({ created: 1, updated: 0, skippedCompleted: 0 })).toBe('Przypisano 1 osobie.');
    expect(assignSummary({ created: 5, updated: 2, skippedCompleted: 1 })).toBe(
      'Przypisano 5 osobom; 2 osoby miały już ten kurs (postęp bez zmian); 1 osoba ukończyła go wcześniej.',
    );
  });
});
