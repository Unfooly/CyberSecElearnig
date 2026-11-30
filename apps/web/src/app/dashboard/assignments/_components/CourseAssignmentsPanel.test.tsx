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
  ...overrides,
});

describe('CourseAssignmentsPanel (D-232)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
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
