import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import CourseAssignmentsPanel from './CourseAssignmentsPanel';
import type { CourseAssignmentRow } from '@/lib/assignment-types';

const row = (overrides: Partial<CourseAssignmentRow>): CourseAssignmentRow => ({
  assignmentId: 'a1',
  userId: 'u1',
  firstName: 'Anna',
  lastName: 'Nowak',
  email: 'anna@firma.test',
  departmentName: 'Księgowość',
  status: 'NOT_STARTED',
  mandatory: true,
  dueDate: '2099-01-10T22:59:00.000Z',
  completedAt: null,
  source: 'ADMIN',
  ...overrides,
});

describe('CourseAssignmentsPanel (D-232)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('źródło przypisania (D-247): kolumna z etykietą, filtr tylko z obecnymi wartościami i licznikami', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          row({ source: 'ADMIN' }),
          row({ assignmentId: 'a2', firstName: 'Jan', lastName: 'Kot', source: 'AUTOMATIC' }),
          row({ assignmentId: 'a3', firstName: 'Ewa', lastName: 'Lis', source: null }),
          row({ assignmentId: 'a4', firstName: 'Olga', lastName: 'Sam', source: 'ADMIN' }),
        ],
      }),
    );
    render(<CourseAssignmentsPanel courseId="c1" onChanged={() => {}} />);

    expect(await screen.findByText('Anna Nowak')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Źródło' })).toBeInTheDocument();
    const filter = screen.getByRole('combobox', { name: 'Źródło' });
    expect([...(filter as HTMLSelectElement).options].map((option) => option.textContent)).toEqual([
      'Wszystkie (4)',
      'Administrator (2)',
      'Automatycznie (1)',
      'Brak danych (1)',
    ]);

    expect(screen.getByText('Pokazano 4 z 4')).toHaveAttribute('aria-live', 'polite');
    fireEvent.change(filter, { target: { value: 'AUTOMATIC' } });
    expect(screen.getByText('Pokazano 1 z 4')).toBeInTheDocument();
    expect(screen.getByText('Jan Kot')).toBeInTheDocument();
    expect(screen.queryByText('Anna Nowak')).toBeNull();
    expect(screen.getByRole('cell', { name: 'Automatycznie' })).toBeInTheDocument();

    fireEvent.change(filter, { target: { value: 'ALL' } });
    expect(screen.getAllByRole('cell', { name: 'Administrator' })).toHaveLength(2);
    expect(screen.getByRole('cell', { name: 'Brak danych' })).toBeInTheDocument();
  });

  it('jedno źródło na liście: bez filtra', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [row({ source: 'PATH' })] }));
    render(<CourseAssignmentsPanel courseId="c1" onChanged={() => {}} />);
    expect(await screen.findByRole('cell', { name: 'Ścieżka' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Źródło' })).toBeNull();
  });

  it('pokazuje status, po terminie z daty i ukończone bez akcji', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          row({}),
          row({ assignmentId: 'a2', firstName: 'Jan', lastName: 'Kot', status: 'IN_PROGRESS', dueDate: '2020-01-01T00:00:00.000Z' }),
          row({ assignmentId: 'a3', firstName: 'Ewa', lastName: 'Lis', status: 'COMPLETED', completedAt: '2026-11-02T10:00:00.000Z' }),
          row({ assignmentId: 'a4', firstName: 'Olga', lastName: 'Sam', mandatory: false, dueDate: null }),
        ],
      }),
    );
    render(<CourseAssignmentsPanel courseId="c1" onChanged={() => {}} />);

    expect(await screen.findByText('Anna Nowak')).toBeInTheDocument();
    expect(screen.getAllByText('Nierozpoczęty')).toHaveLength(2);
    expect(screen.getByText('Po terminie')).toBeInTheDocument();
    expect(screen.getByText(/ukończony/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cofnij przypisanie: Ewa Lis' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cofnij przypisanie: Jan Kot' })).toBeInTheDocument();
    // Kurs wybrany samodzielnie: można nadać termin, ale nie ma czego cofać.
    expect(screen.queryByRole('button', { name: 'Cofnij przypisanie: Olga Sam' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zmień termin: Olga Sam' })).toBeInTheDocument();
  });

  it('cofnięcie po potwierdzeniu woła DELETE i odświeża', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [row({})] })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ result: 'deleted' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => [] });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onChanged = vi.fn();
    render(<CourseAssignmentsPanel courseId="c1" onChanged={onChanged} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Cofnij przypisanie: Anna Nowak' }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/course-assignments/a1', { method: 'DELETE' });
    expect(await screen.findByText('Nikt nie ma jeszcze tego kursu.')).toBeInTheDocument();
  });

  it('zmiana terminu wysyła PATCH z końcem dnia; pusty termin usuwa termin', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [row({})] })
      .mockResolvedValue({ ok: true, json: async () => ({ assignmentId: 'a1' }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<CourseAssignmentsPanel courseId="c1" onChanged={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Zmień termin: Anna Nowak' }));
    fireEvent.change(screen.getByLabelText('Nowy termin: Anna Nowak'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[1]).toEqual([
      '/api/course-assignments/a1',
      { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dueDate: null }) },
    ]);
  });
});
