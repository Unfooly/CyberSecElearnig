import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CourseAssignmentOverview } from '@/lib/assignment-types';
import AssignmentsPageClient from './AssignmentsPageClient';
import { reminderSummary } from './RemindModal';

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
const second: CourseAssignmentOverview = { ...course, courseId: 'c2', title: 'Hasła', category: 'IT_HYGIENE', assigned: 1, completed: 0, inProgress: 0, overdue: 0 };
const onboarding = {
  id: 'p1',
  name: 'Onboarding',
  description: null,
  isBoardPath: false,
  updatedAt: '2026-12-01T10:00:00Z',
  courses: [{ courseId: 'c1', title: 'Zabawa w phishing', durationMinutes: 12, dueInDays: 7 }],
};

function stubApi(
  courses: CourseAssignmentOverview[] | 'error',
  { paths = [], reminder = { ok: true, body: { recipients: 3, alreadyToday: 0, unreachable: 0 } as unknown } } = {} as {
    paths?: unknown[];
    reminder?: { ok: boolean; body: unknown };
  },
) {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url === '/api/course-assignments/courses') {
      return courses === 'error' ? { ok: false, json: async () => ({ message: 'Błąd' }) } : { ok: true, json: async () => courses };
    }
    if (url === '/api/course-assignments/reminders') return { ok: reminder.ok, json: async () => reminder.body };
    if (url.startsWith('/api/learning-paths')) return { ok: true, json: async () => paths };
    return { ok: true, json: async () => [] };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const reminderBodies = (fetchMock: ReturnType<typeof stubApi>) =>
  fetchMock.mock.calls.filter(([url]) => url === '/api/course-assignments/reminders').map(([, init]) => JSON.parse(String(init?.body)));
const searchBox = () => screen.getByRole('searchbox', { name: 'Szukaj kursu po tytule albo ścieżce' });
const select = (name: string, value: string) => fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Szkolenia - nagłówek (D-352)', () => {
  it('tytuł z podtytułem; „Nowa ścieżka” otwiera edytor, „Przypisz kurs” okno z wyborem kursu', async () => {
    stubApi([course]);
    render(<AssignmentsPageClient />);
    expect(screen.getByRole('heading', { level: 1, name: 'Szkolenia' })).toBeInTheDocument();
    expect(screen.getByText('Zarządzanie ścieżkami edukacyjnymi, przypisywaniem kursów i terminowością zespołu')).toBeInTheDocument();
    await screen.findByText('Zabawa w phishing');
    fireEvent.click(screen.getByRole('button', { name: 'Przypisz kurs' }));
    const dialog = await screen.findByRole('dialog', { name: 'Przypisz kurs' });
    expect(within(dialog).getByRole('combobox', { name: 'Kurs do przypisania' })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Anuluj' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nowa ścieżka' }));
    expect(await screen.findByRole('dialog', { name: 'Nowa ścieżka szkoleń' })).toBeInTheDocument();
  });

  it('bez kursów (błąd albo pusta lista) oba przyciski są wyłączone', async () => {
    stubApi('error');
    render(<AssignmentsPageClient />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Błąd');
    expect(screen.getByRole('button', { name: 'Nowa ścieżka' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Przypisz kurs' })).toBeDisabled();
    cleanup();
    stubApi([]);
    render(<AssignmentsPageClient />);
    await screen.findByRole('heading', { name: 'Brak kursów' });
    expect(screen.getByRole('button', { name: 'Nowa ścieżka' })).toBeDisabled();
  });
});

describe('Szkolenia - karty z sumami (D-332, D-352)', () => {
  it('sumy z liczników kursów: kursy i ścieżki, przypisania, ukończenie ważone liczbą przypisań, po terminie', async () => {
    stubApi([course, second], { paths: [onboarding] });
    render(<AssignmentsPageClient />);
    await screen.findByText('Hasła');
    await waitFor(() => expect(screen.getByRole('group', { name: 'Kursy i ścieżki' })).toHaveTextContent('2 kursy · 1 ścieżka'));
    expect(screen.getByRole('group', { name: 'Aktywne przypisania' })).toHaveTextContent('5Przypisane kursy w zespole');
    // 2 ukończone z 5 przypisań = 40% (średnia procentów kursów dałaby 25%).
    const completion = screen.getByRole('group', { name: 'Średnie ukończenie' });
    expect(completion).toHaveTextContent('40%');
    expect(within(completion).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
    const overdue = screen.getByRole('group', { name: 'Po terminie' });
    expect(overdue).toHaveTextContent('Wymagają uwagi');
    expect(overdue).toHaveTextContent('Przekroczone terminy');
  });

  it('zero po terminie: bez pigułki i przypomnienia, „Wszystko w terminie”; bez przypisań - bez procentu', async () => {
    stubApi([{ ...second, assigned: 0 }]);
    render(<AssignmentsPageClient />);
    await screen.findByText('Hasła');
    expect(screen.getByRole('group', { name: 'Po terminie' })).toHaveTextContent('0Wszystko w terminie');
    expect(screen.queryByText('Wymagają uwagi')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Wyślij przypomnienie' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Średnie ukończenie' })).toHaveTextContent('brak danych');
  });
});

describe('Szkolenia - przypomnienia (D-352)', () => {
  it('z karty: najpierw potwierdzenie, potem zlecenie dla wszystkich kursów i wynik nad listą', async () => {
    const fetchMock = stubApi([course, second], { reminder: { ok: true, body: { recipients: 3, alreadyToday: 1, unreachable: 2 } } });
    render(<AssignmentsPageClient />);
    fireEvent.click(await screen.findByRole('button', { name: 'Wyślij przypomnienie' }));
    const dialog = screen.getByRole('dialog', { name: 'Wyślij przypomnienie' });
    expect(reminderBodies(fetchMock)).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Wyślij' }));
    expect(await screen.findByText('Wysyłamy przypomnienie do 3 osób. 1 osoba dostała je już dziś. 2 osoby nie mogą dostać maila (konto nieaktywne albo niepotwierdzony e-mail).')).toHaveAttribute('role', 'status');
    expect(reminderBodies(fetchMock)).toEqual([{}]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('z wiersza: tylko ten kurs; błąd zostaje w oknie', async () => {
    const fetchMock = stubApi([course, second], { reminder: { ok: false, body: { message: 'Spróbuj ponownie za chwilę.' } } });
    render(<AssignmentsPageClient />);
    fireEvent.click(await screen.findByRole('button', { name: 'Przypomnij: Zabawa w phishing' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('„Zabawa w phishing”');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Wyślij' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Spróbuj ponownie za chwilę.');
    expect(reminderBodies(fetchMock)).toEqual([{ courseIds: ['c1'] }]);
  });

  it('podsumowanie, gdy nie ma do kogo wysłać', () => {
    expect(reminderSummary({ recipients: 0, alreadyToday: 5, unreachable: 0 })).toBe('Nie ma do kogo wysłać przypomnienia. 5 osób dostało je już dziś.');
    expect(reminderSummary({ recipients: 1, alreadyToday: 0, unreachable: 1 })).toBe('Wysyłamy przypomnienie do 1 osoby. 1 osoba nie może dostać maila (konto nieaktywne albo niepotwierdzony e-mail).');
  });
});

describe('Szkolenia - zaznaczanie kursów (D-352)', () => {
  it('przypomnienie dla zaznaczonych i nowa ścieżka z nich; zmiana filtra czyści zaznaczenie', async () => {
    const fetchMock = stubApi([course, second]);
    render(<AssignmentsPageClient />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Zaznacz: Hasła' }));
    const bar = screen.getByRole('group', { name: 'Zaznaczone kursy' });
    expect(bar).toHaveTextContent('Zaznaczono: 1 kurs');
    // Sam kurs bez zaległości - nie ma komu przypomnieć.
    expect(within(bar).getByRole('button', { name: 'Przypomnij osobom po terminie' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Zaznacz wszystkie na tej stronie' }));
    fireEvent.click(within(bar).getByRole('button', { name: 'Przypomnij osobom po terminie' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Wyślij' }));
    await waitFor(() => expect(reminderBodies(fetchMock)).toEqual([{ courseIds: ['c1', 'c2'] }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(within(bar).getByRole('button', { name: 'Utwórz ścieżkę' }));
    const editor = await screen.findByRole('dialog', { name: 'Nowa ścieżka szkoleń' });
    expect(within(editor).getByRole('combobox', { name: 'Kurs 1' })).toHaveValue('c1');
    expect(within(editor).getByRole('combobox', { name: 'Kurs 2' })).toHaveValue('c2');
    expect(within(editor).getByRole('spinbutton', { name: 'Termin kursu 2 w dniach' })).toHaveValue(14);
    fireEvent.click(within(editor).getByRole('button', { name: 'Anuluj' }));

    fireEvent.click(screen.getByRole('button', { name: /^Kursy\s*\(2\)$/ }));
    select('Filtruj kursy po kategorii', 'IT_HYGIENE');
    expect(screen.queryByRole('group', { name: 'Zaznaczone kursy' })).toBeNull();
  });
});

describe('Szkolenia - szukanie, filtry i stopka listy kursów', () => {
  it('stronicowanie po 8; szukanie i filtr wracają na stronę 1', async () => {
    stubApi(Array.from({ length: 23 }, (_, index) => ({ ...course, courseId: `k${index}`, title: `Kurs ${index + 1}`, overdue: index % 2 })));
    render(<AssignmentsPageClient />);
    expect(await screen.findByText('Wyświetlono 1–8 z 23 kursów')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Strona 2' }));
    expect(screen.getByText('Wyświetlono 9–16 z 23 kursów')).toBeInTheDocument();
    select('Filtruj kursy po statusie', 'po-terminie');
    expect(screen.getByText('Wyświetlono 1–8 z 11 kursów')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Strona 2' }));
    fireEvent.change(searchBox(), { target: { value: 'kurs 2' } });
    // „Kurs 2”, „Kurs 20”…„Kurs 23” po terminie (nieparzyste indeksy): 2, 20, 22.
    expect(screen.getByText('Wyświetlono 1–3 z 3 kursów')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Strony listy kursów' })).toBeNull();
  });

  it('filtr ścieżki i „Bez ścieżki”', async () => {
    stubApi([course, second], { paths: [onboarding] });
    render(<AssignmentsPageClient />);
    await screen.findByRole('option', { name: 'Onboarding' });
    select('Filtruj kursy po ścieżce', 'p1');
    expect(screen.getAllByTestId('course-row')).toHaveLength(1);
    expect(screen.getByTestId('course-row')).toHaveTextContent('Zabawa w phishing');
    select('Filtruj kursy po ścieżce', '-bez');
    expect(screen.getByTestId('course-row')).toHaveTextContent('Hasła');
  });

  it('zmiana frazy zwija otwarty panel osób (nie otwiera się sam po powrocie)', async () => {
    stubApi([course]);
    render(<AssignmentsPageClient />);
    fireEvent.click(await screen.findByRole('button', { name: 'Postęp osób: Zabawa w phishing' }));
    expect(screen.getByRole('button', { name: 'Ukryj osoby: Zabawa w phishing' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.change(searchBox(), { target: { value: 'x' } });
    fireEvent.change(searchBox(), { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Postęp osób: Zabawa w phishing' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('pusty wynik: komunikat w ramce i „Pokaż wszystkie” czyści frazę i filtry', async () => {
    stubApi([course]);
    render(<AssignmentsPageClient />);
    await screen.findByText('Zabawa w phishing');
    fireEvent.change(searchBox(), { target: { value: 'nie ma takiego' } });
    expect(screen.getByRole('heading', { name: 'Brak kursów pasujących do filtrów' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż wszystkie' }));
    expect(screen.getByText('Zabawa w phishing')).toBeInTheDocument();
    expect(searchBox()).toHaveValue('');
    // Przycisk zniknął razem z pustym stanem - fokus na polu szukania.
    expect(searchBox()).toHaveFocus();
  });
});

describe('Szkolenia - zakładki i styl', () => {
  const openPaths = async () => fireEvent.click(await screen.findByRole('button', { name: /^Ścieżki\s*\(1\)$/ }));

  it('na starcie kursy; przełączenie pokazuje ścieżki z ich szukaniem', async () => {
    stubApi([course], { paths: [onboarding] });
    render(<AssignmentsPageClient />);
    expect(await screen.findByRole('button', { name: /^Kursy\s*\(1\)$/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Przypisz ścieżkę: Onboarding' })).toBeNull();
    await openPaths();
    expect(screen.getByRole('button', { name: 'Przypisz ścieżkę: Onboarding' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Przypisz: Zabawa w phishing' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Filtruj kursy po statusie' })).toBeNull();
    const search = screen.getByRole('searchbox', { name: 'Szukaj ścieżki po nazwie albo kursie' });
    fireEvent.change(search, { target: { value: 'zarząd' } });
    expect(screen.getByText('Brak ścieżek pasujących do „zarząd”.')).toBeInTheDocument();
    // Licznik zakładki to wszystkie ścieżki, nie wynik szukania.
    expect(screen.getByRole('button', { name: /^Ścieżki\s*\(1\)$/ })).toBeInTheDocument();
  });

  it('jedno fioletowe CTA: akcje wierszy i kart ścieżek neutralne', async () => {
    stubApi([course], { paths: [onboarding] });
    render(<AssignmentsPageClient />);
    expect(await screen.findByRole('button', { name: 'Przypisz: Zabawa w phishing' })).not.toHaveClass('bg-accent-solid');
    expect(screen.getByRole('button', { name: 'Przypisz kurs' })).not.toHaveClass('bg-accent-solid');
    expect(screen.getByText('Wyświetlono 1–1 z 1 kursu')).toBeInTheDocument();
    await openPaths();
    expect(screen.getByRole('button', { name: 'Przypisz ścieżkę: Onboarding' })).not.toHaveClass('bg-accent-solid');
    expect(screen.getByRole('button', { name: 'Nowa ścieżka' })).toHaveClass('bg-accent-solid');
  });
});
