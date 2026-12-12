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

describe('Przypisania - zakładki i styl (D-314)', () => {
  function stubWithPaths() {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/course-assignments/courses') return { ok: true, json: async () => [course] };
        if (url.startsWith('/api/learning-paths')) {
          return {
            ok: true,
            json: async () => [
              { id: 'p1', name: 'Onboarding', description: null, isBoardPath: false, courses: [{ courseId: 'c1', title: 'Zabawa w phishing', dueInDays: 7 }] },
            ],
          };
        }
        return { ok: true, json: async () => [] };
      }),
    );
  }

  it('zakładki „Ścieżki (N)” i „Kursy (N)”, na starcie kursy; przełączenie pokazuje ścieżki', async () => {
    stubWithPaths();
    render(<AssignmentsPageClient />);
    const courses = await screen.findByRole('button', { name: /^Kursy\s*\(1\)$/ });
    expect(courses).toHaveAttribute('aria-pressed', 'true');
    const paths = await screen.findByRole('button', { name: /^Ścieżki\s*\(1\)$/ });
    expect(paths).toHaveAttribute('aria-pressed', 'false');
    // Nieaktywna zakładka ukryta (hidden) - karta ścieżki niedostępna, lista kursów widoczna.
    expect(screen.queryByRole('button', { name: 'Przypisz ścieżkę: Onboarding' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Przypisz: Zabawa w phishing' })).toBeInTheDocument();
    fireEvent.click(paths);
    expect(screen.getByRole('button', { name: 'Przypisz ścieżkę: Onboarding' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Przypisz: Zabawa w phishing' })).toBeNull();
  });

  it('„Nowa ścieżka” z zakładki „Kursy” przełącza na ścieżki i otwiera edytor', async () => {
    stubWithPaths();
    render(<AssignmentsPageClient />);
    await screen.findByRole('button', { name: /^Ścieżki\s*\(1\)$/ });
    fireEvent.click(screen.getByRole('button', { name: 'Nowa ścieżka' }));
    expect(screen.getByRole('button', { name: /^Ścieżki\s*\(1\)$/ })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('jedno fioletowe CTA: „Przypisz” w wierszu kursu i na karcie ścieżki neutralne; stopka z liczbą kursów', async () => {
    stubWithPaths();
    render(<AssignmentsPageClient />);
    expect(await screen.findByRole('button', { name: 'Przypisz: Zabawa w phishing' })).not.toHaveClass('bg-accent-solid');
    expect(screen.getByText('1 kurs')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /^Ścieżki\s*\(1\)$/ }));
    expect(screen.getByRole('button', { name: 'Przypisz ścieżkę: Onboarding' })).not.toHaveClass('bg-accent-solid');
    expect(screen.getByRole('button', { name: 'Nowa ścieżka' })).toHaveClass('bg-accent-solid');
  });
});
