import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { CourseAssignmentOverview } from '@/lib/assignment-types';
import AssignmentsPageClient from './AssignmentsPageClient';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/dashboard/assignments',
  useSearchParams: () => new URLSearchParams(),
}));

const course: CourseAssignmentOverview = {
  courseId: 'c1',
  title: 'Zabawa w phishing',
  category: 'EMAIL_SECURITY',
  durationMinutes: 12,
  thumbnail: null,
  assigned: 4,
  mandatory: 4,
  completed: 2,
  inProgress: 2,
  overdue: 1,
};

function stubApi(courses: CourseAssignmentOverview[] | 'error') {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/course-assignments/courses') {
        return courses === 'error' ? { ok: false, json: async () => ({ message: 'Błąd' }) } : { ok: true, json: async () => courses };
      }
      return { ok: true, json: async () => [] };
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Przypisania - strona (D-303)', () => {
  it('nagłówek „Przypisania”, bez kafli z sumami; „Nowa ścieżka” otwiera edytor ścieżki', async () => {
    stubApi([course]);
    render(<AssignmentsPageClient />);
    expect(screen.getByRole('heading', { level: 1, name: 'Przypisania' })).toBeInTheDocument();
    expect(await screen.findByText('Zabawa w phishing')).toBeInTheDocument();
    expect(screen.queryByTestId('assignments-summary')).toBeNull();
    const button = screen.getByRole('button', { name: 'Nowa ścieżka' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('bez kursów (błąd albo pusta lista) „Nowa ścieżka” jest wyłączona', async () => {
    stubApi('error');
    render(<AssignmentsPageClient />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Błąd');
    expect(screen.getByRole('button', { name: 'Nowa ścieżka' })).toBeDisabled();
    cleanup();
    stubApi([]);
    render(<AssignmentsPageClient />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nowa ścieżka' })).toBeDisabled());
  });
});
