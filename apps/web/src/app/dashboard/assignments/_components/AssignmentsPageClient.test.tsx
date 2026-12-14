import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

describe('Szkolenia - strona (D-303, D-332)', () => {
  it('nagłówek „Szkolenia” ze ścieżką i podtytułem; „Nowa ścieżka” otwiera edytor ścieżki', async () => {
    stubApi([course]);
    render(<AssignmentsPageClient />);
    expect(screen.getByRole('heading', { level: 1, name: 'Szkolenia' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Ścieżka nawigacji' })).toHaveTextContent('Organizacja/Szkolenia');
    expect(screen.getByText('Zarządzanie ścieżkami edukacyjnymi, przypisywaniem kursów i terminowością zespołu')).toBeInTheDocument();
    expect(await screen.findByText('Zabawa w phishing')).toBeInTheDocument();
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

describe('Szkolenia - karty z sumami (D-332)', () => {
  const second: CourseAssignmentOverview = { ...course, courseId: 'c2', title: 'Hasła', category: 'PASSWORDS', assigned: 1, completed: 0, inProgress: 0, overdue: 0 };

  it('sumy z liczników kursów: kursy, przypisania, ukończenie ważone liczbą przypisań, po terminie z „Wymagają uwagi”', async () => {
    stubApi([course, second]);
    render(<AssignmentsPageClient />);
    await screen.findByText('Hasła');
    expect(screen.getByRole('group', { name: 'Kursy i ścieżki' })).toHaveTextContent('2');
    expect(screen.getByRole('group', { name: 'Aktywne przypisania' })).toHaveTextContent('5Przypisane kursy w zespole');
    // 2 ukończone z 5 przypisań = 40% (średnia procentów kursów dałaby 25%).
    const completion = screen.getByRole('group', { name: 'Średnie ukończenie' });
    expect(completion).toHaveTextContent('40%');
    expect(within(completion).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
    const overdue = screen.getByRole('group', { name: 'Po terminie' });
    expect(overdue).toHaveTextContent('1Wymagają uwagiPrzekroczone terminy');
  });

  it('zero po terminie: bez czerwonej pigułki, „Wszystko w terminie”; bez przypisań - bez procentu', async () => {
    stubApi([{ ...second, assigned: 0 }]);
    render(<AssignmentsPageClient />);
    await screen.findByText('Hasła');
    expect(screen.getByRole('group', { name: 'Po terminie' })).toHaveTextContent('0Wszystko w terminie');
    expect(screen.queryByText('Wymagają uwagi')).toBeNull();
    expect(screen.getByRole('group', { name: 'Średnie ukończenie' })).toHaveTextContent('brak danych');
  });
});

describe('Szkolenia - szukanie, filtr i stopka listy kursów (D-332)', () => {
  const many = Array.from({ length: 23 }, (_, index) => ({ ...course, courseId: `k${index}`, title: `Kurs ${index + 1}`, overdue: index % 2 }));

  it('stopka „Wyświetlono a–b z N kursów” i stronicowanie po 20; szukanie i filtr „Po terminie” wracają na stronę 1', async () => {
    stubApi(many);
    render(<AssignmentsPageClient />);
    expect(await screen.findByText('Wyświetlono 1–20 z 23 kursów')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Strona 2' }));
    expect(screen.getByText('Wyświetlono 21–23 z 23 kursów')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Filtruj kursy po statusie' }), { target: { value: 'po-terminie' } });
    expect(screen.getByText('Wyświetlono 1–11 z 11 kursów')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Strony listy kursów' })).toBeNull();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Szukaj kursu po tytule' }), { target: { value: 'kurs 2' } });
    // „Kurs 2”, „Kurs 20”…„Kurs 23” po terminie (nieparzyste indeksy): 2, 20, 22.
    expect(screen.getByText('Wyświetlono 1–3 z 3 kursów')).toBeInTheDocument();
  });

  it('na stronie 2 zmiana frazy z ponad 20 wynikami wraca na stronę 1', async () => {
    const more = Array.from({ length: 45 }, (_, index) => ({ ...course, courseId: `m${index}`, title: index < 22 ? `Alfa ${index}` : `Beta ${index}` }));
    stubApi(more);
    render(<AssignmentsPageClient />);
    await screen.findByText('Wyświetlono 1–20 z 45 kursów');
    fireEvent.click(screen.getByRole('button', { name: 'Strona 2' }));
    expect(screen.getByText('Wyświetlono 21–40 z 45 kursów')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Szukaj kursu po tytule' }), { target: { value: 'alfa' } });
    expect(screen.getByText('Wyświetlono 1–20 z 22 kursów')).toBeInTheDocument();
  });

  it('szukanie tylko po tytule - ukryty kod kategorii nie daje wyniku', async () => {
    stubApi([course]);
    render(<AssignmentsPageClient />);
    await screen.findByText('Zabawa w phishing');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Szukaj kursu po tytule' }), { target: { value: 'security' } });
    expect(screen.getByRole('heading', { name: 'Brak kursów pasujących do filtrów' })).toBeInTheDocument();
  });

  it('zmiana frazy zwija otwarty panel osób (nie otwiera się sam po powrocie)', async () => {
    stubApi([course]);
    render(<AssignmentsPageClient />);
    const toggle = await screen.findByRole('button', { name: 'Osoby: Zabawa w phishing' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const search = screen.getByRole('searchbox', { name: 'Szukaj kursu po tytule' });
    fireEvent.change(search, { target: { value: 'x' } });
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Osoby: Zabawa w phishing' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('pusty wynik: komunikat w ramce i „Pokaż wszystkie” czyści frazę i filtr', async () => {
    stubApi([course]);
    render(<AssignmentsPageClient />);
    await screen.findByText('Zabawa w phishing');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Szukaj kursu po tytule' }), { target: { value: 'nie ma takiego' } });
    expect(screen.getByRole('heading', { name: 'Brak kursów pasujących do filtrów' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż wszystkie' }));
    expect(screen.getByText('Zabawa w phishing')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Szukaj kursu po tytule' })).toHaveValue('');
    // Przycisk zniknął razem z pustym stanem - fokus na polu szukania.
    expect(screen.getByRole('searchbox', { name: 'Szukaj kursu po tytule' })).toHaveFocus();
  });
});

describe('Szkolenia - zakładki i styl (D-314, D-332)', () => {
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
    // Pasek wspólny: w zakładce ścieżek szukanie ścieżki, bez filtra statusu kursów.
    expect(screen.getByRole('searchbox', { name: 'Szukaj ścieżki po nazwie albo kursie' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Filtruj kursy po statusie' })).toBeNull();
  });

  it('szukanie ścieżki po nazwie; brak wyników - komunikat z frazą', async () => {
    stubWithPaths();
    render(<AssignmentsPageClient />);
    fireEvent.click(await screen.findByRole('button', { name: /^Ścieżki\s*\(1\)$/ }));
    await screen.findByRole('button', { name: 'Przypisz ścieżkę: Onboarding' });
    const search = screen.getByRole('searchbox', { name: 'Szukaj ścieżki po nazwie albo kursie' });
    fireEvent.change(search, { target: { value: 'onboard' } });
    expect(screen.getByRole('button', { name: 'Przypisz ścieżkę: Onboarding' })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'zarząd' } });
    expect(screen.queryByRole('button', { name: 'Przypisz ścieżkę: Onboarding' })).toBeNull();
    expect(screen.getByText('Brak ścieżek pasujących do „zarząd”.')).toBeInTheDocument();
    // Licznik zakładki to wszystkie ścieżki, nie wynik szukania.
    expect(screen.getByRole('button', { name: /^Ścieżki\s*\(1\)$/ })).toBeInTheDocument();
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
    expect(screen.getByText('Wyświetlono 1–1 z 1 kursu')).toBeInTheDocument();
    // D-332: „Osoby” też w neutralnym obrysie (secondary), jak „Przypisz”.
    expect(screen.getByRole('button', { name: 'Osoby: Zabawa w phishing' })).not.toHaveClass('bg-accent-solid');
    fireEvent.click(await screen.findByRole('button', { name: /^Ścieżki\s*\(1\)$/ }));
    expect(screen.getByRole('button', { name: 'Przypisz ścieżkę: Onboarding' })).not.toHaveClass('bg-accent-solid');
    expect(screen.getByRole('button', { name: 'Nowa ścieżka' })).toHaveClass('bg-accent-solid');
  });
});
