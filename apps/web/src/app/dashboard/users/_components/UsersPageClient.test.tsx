import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import UsersPageClient, { rangeSummary } from './UsersPageClient';

describe('rangeSummary (D-314)', () => {
  it('zakres strony z odmianą; pusta lista', () => {
    expect(rangeSummary(1, 20, 20, 57)).toBe('Wyświetlono 1–20 z 57 osób');
    expect(rangeSummary(3, 20, 17, 57)).toBe('Wyświetlono 41–57 z 57 osób');
    expect(rangeSummary(1, 20, 2, 2)).toBe('Wyświetlono 1–2 z 2 osób');
    expect(rangeSummary(1, 20, 1, 1)).toBe('Wyświetlono 1–1 z 1 osoby');
    expect(rangeSummary(1, 20, 0, 0)).toBe('Wyświetlono 0 z 0 osób');
  });
});

// Modal importu ma własne testy (ImportUsersModal.test). Z `importStub.on` zamiast niego atrapa, która woła `onChanged` jak po udanym
// imporcie; domyślnie prawdziwy modal.
const importStub = vi.hoisted(() => ({ on: false }));
vi.mock('./ImportUsersModal', async (importOriginal) => {
  const Real = ((await importOriginal()) as { default: (props: { onClose: () => void; onChanged: () => void }) => JSX.Element }).default;
  return {
    default: (props: { onClose: () => void; onChanged: () => void }) =>
      importStub.on ? (
        <div role="dialog" aria-label="Importuj z CSV">
          <button type="button" onClick={props.onChanged}>
            atrapa: zaimportowano
          </button>
        </div>
      ) : (
        <Real {...props} />
      ),
  };
});

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/users',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

/** Usunięcie przez menu „•••” wiersza i potwierdzenie pod wierszem. */
function deleteVia(name: string) {
  fireEvent.click(screen.getByRole('button', { name: `Akcje: ${name}` }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Usuń' }));
  fireEvent.click(screen.getByRole('button', { name: 'Usuń' }));
}

const apiCalls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/users?'));

const listResponse = {
  items: [
    {
      id: 'u1',
      email: 'jan@test.pl',
      firstName: 'Jan',
      lastName: 'Kowalski',
      role: 'EMPLOYEE',
      status: 'ACTIVE',
      department: null,
      createdAt: new Date().toISOString(),
    },
  ],
  total: 1,
  page: 1,
  pageSize: 20,
};

function mockFetch() {
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/api/users/departments')) {
      return Promise.resolve({ ok: true, json: async () => [{ id: 'd1', name: 'IT' }] });
    }
    if (url.startsWith('/api/users/')) {
      // PATCH/DELETE na konkretnym userze - domyślnie sukces, nadpisywane w
      // testach które tego potrzebują.
      return Promise.resolve({ ok: true, json: async () => listResponse.items[0] });
    }
    return Promise.resolve({ ok: true, json: async () => listResponse });
  });
}

describe('UsersPageClient', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/dashboard/users');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ładuje i renderuje listę pracowników z /api/users', async () => {
    vi.stubGlobal('fetch', mockFetch());
    render(<UsersPageClient />);

    expect(await screen.findByRole('cell', { name: 'jan@test.pl' })).toBeInTheDocument();
  });

  it('stronicowanie tylko przy więcej niż jednej stronie; stan listy z adresu trafia do API i zostaje w adresie', async () => {
    window.history.replaceState(null, '', '/dashboard/users?q=jan&dzial=d1&sort=-email&strona=2');
    const base = mockFetch();
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (String(input).startsWith('/api/users?')) return Promise.resolve({ ok: true, json: async () => ({ ...listResponse, total: 45, page: 2 }) });
      return base(input);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);

    await screen.findByRole('cell', { name: 'jan@test.pl' });
    const query = new URLSearchParams(apiCalls(fetchMock)[0].split('?')[1]);
    expect(Object.fromEntries(query)).toEqual({ page: '2', pageSize: '20', search: 'jan', departmentId: 'd1', sort: '-email' });
    expect(screen.getByRole('navigation', { name: 'Strony listy pracowników' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Strona 2' })).toHaveAttribute('aria-current', 'page');
    // D-314: stronicowanie w stopce ramki listy, obok licznika zakresu.
    const footer = screen.getByText('Wyświetlono 21–21 z 45 osób').parentElement;
    expect(footer).toContainElement(screen.getByRole('navigation', { name: 'Strony listy pracowników' }));

    fireEvent.click(screen.getByRole('button', { name: 'Strona 3' }));
    await waitFor(() => expect(window.location.search).toBe('?q=jan&dzial=d1&sort=-email&strona=3'));
  });

  it('nagłówek wg makiety (D-329): ścieżka, podtytuł; karty z liczbami całej organizacji z `summary` i działów', async () => {
    const base = mockFetch();
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        String(input).startsWith('/api/users?')
          ? Promise.resolve({ ok: true, json: async () => ({ ...listResponse, summary: { total: 44, active: 41, invited: 3 } }) })
          : base(input),
      ),
    );
    render(<UsersPageClient />);

    expect(screen.getByRole('navigation', { name: 'Ścieżka nawigacji' })).toHaveTextContent('Organizacja/Zespół');
    expect(screen.getByText('Zarządzanie pracownikami, działami, rolami i dostępem do platformy')).toBeInTheDocument();
    expect(await screen.findByRole('group', { name: 'Wszyscy pracownicy' })).toHaveTextContent('44');
    await waitFor(() => expect(screen.getByRole('group', { name: 'Aktywni' })).toHaveTextContent('41'));
    expect(screen.getByRole('group', { name: 'Aktywni' })).toHaveTextContent('93,2%');
    expect(screen.getByRole('group', { name: 'Oczekujące zaproszenia' })).toHaveTextContent('3');
    await waitFor(() => expect(screen.getByRole('group', { name: 'Działy' })).toHaveTextContent(/1\s*IT/));
  });

  it('filtry roli i statusu (D-329): z adresu do API, zmiana wraca na stronę 1 i zapisuje się w adresie', async () => {
    window.history.replaceState(null, '', '/dashboard/users?rola=DEPARTMENT_MANAGER&status=INVITED&strona=2');
    const base = mockFetch();
    const fetchMock = vi.fn((input: RequestInfo | URL) =>
      String(input).startsWith('/api/users?') ? Promise.resolve({ ok: true, json: async () => ({ ...listResponse, total: 45, page: 2 }) }) : base(input),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);

    await screen.findByRole('cell', { name: 'jan@test.pl' });
    expect(Object.fromEntries(new URLSearchParams(apiCalls(fetchMock)[0].split('?')[1]))).toEqual({
      page: '2',
      pageSize: '20',
      role: 'DEPARTMENT_MANAGER',
      status: 'INVITED',
    });
    expect(screen.getByRole('combobox', { name: 'Filtruj po roli' })).toHaveValue('DEPARTMENT_MANAGER');

    fireEvent.change(screen.getByRole('combobox', { name: 'Filtruj po statusie' }), { target: { value: 'ACTIVE' } });
    await waitFor(() => expect(window.location.search).toBe('?rola=DEPARTMENT_MANAGER&status=ACTIVE'));
    await waitFor(() => expect(apiCalls(fetchMock).at(-1)).toContain('status=ACTIVE'));
    expect(apiCalls(fetchMock).at(-1)).toContain('page=1');
  });

  it('nieznana rola/status w adresie = brak filtra (bez 400 z API)', async () => {
    window.history.replaceState(null, '', '/dashboard/users?rola=SUPER_ADMIN&status=DELETED');
    const fetchMock = mockFetch();
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);
    await screen.findByRole('cell', { name: 'jan@test.pl' });
    expect(apiCalls(fetchMock)[0]).not.toMatch(/role=|status=/);
  });

  it('pusty wynik filtra: komunikat pod paskiem, pole szukania zostaje tym samym elementem; „Wyczyść filtry” zeruje filtry', async () => {
    const base = mockFetch();
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (!url.startsWith('/api/users?')) return base(input);
      return Promise.resolve({ ok: true, json: async () => (url.includes('status=') ? { ...listResponse, items: [], total: 0 } : listResponse) });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);
    await screen.findByRole('cell', { name: 'jan@test.pl' });
    const searchBox = screen.getByRole('searchbox', { name: 'Szukaj pracowników po imieniu, nazwisku lub e-mailu' });

    fireEvent.change(screen.getByRole('combobox', { name: 'Filtruj po statusie' }), { target: { value: 'INVITED' } });
    expect(await screen.findByRole('heading', { name: 'Brak pasujących pracowników' })).toBeInTheDocument();
    // Ta sama instancja pola (nie zamontowane od nowa) - fokus i wpisany tekst nie giną przy pustym wyniku.
    expect(screen.getByRole('searchbox', { name: 'Szukaj pracowników po imieniu, nazwisku lub e-mailu' })).toBe(searchBox);

    fireEvent.click(screen.getByRole('button', { name: 'Wyczyść filtry' }));
    // Przycisk znika z pustym stanem - fokus na polu szukania, nie na `body`.
    expect(searchBox).toHaveFocus();
    expect(await screen.findByRole('cell', { name: 'jan@test.pl' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Filtruj po statusie' })).toHaveValue('');
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('błąd ładowania pod paskiem (D-329): pole szukania i filtry zostają tym samym elementem i dalej działają', async () => {
    const base = mockFetch();
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (!url.startsWith('/api/users?')) return base(input);
      return url.includes('search=') ? Promise.resolve({ ok: false, status: 500, json: async () => ({}) }) : base(input);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);
    await screen.findByRole('cell', { name: 'jan@test.pl' });
    const searchBox = screen.getByRole('searchbox', { name: 'Szukaj pracowników po imieniu, nazwisku lub e-mailu' });
    searchBox.focus();

    fireEvent.change(searchBox, { target: { value: 'kow' } });
    expect(await screen.findByText('Nie udało się załadować listy pracowników.')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Szukaj pracowników po imieniu, nazwisku lub e-mailu' })).toBe(searchBox);
    expect(searchBox).toHaveFocus();
    expect(screen.getByRole('combobox', { name: 'Filtruj po statusie' })).toBeEnabled();

    // Poprawienie frazy (pusta) wraca do listy bez klikania „Spróbuj ponownie”.
    fireEvent.change(searchBox, { target: { value: '' } });
    expect(await screen.findByRole('cell', { name: 'jan@test.pl' })).toBeInTheDocument();
  });

  it('import CSV odświeża listę działów (karta „Działy” i filtr) - import zakłada brakujące działy', async () => {
    let departments = [{ id: 'd1', name: 'IT' }];
    const base = mockFetch();
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/users/departments')) return Promise.resolve({ ok: true, json: async () => departments });
      return base(input);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);
    await waitFor(() => expect(screen.getByRole('group', { name: 'Działy' })).toHaveTextContent(/1\s*IT/));

    departments = [...departments, { id: 'd2', name: 'HR' }];
    importStub.on = true;
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Importuj CSV' }));
      // Atrapa modala (vi.mock wyżej) woła onChanged jak po udanym imporcie.
      fireEvent.click(screen.getByRole('button', { name: 'atrapa: zaimportowano' }));
      await waitFor(() => expect(screen.getByRole('group', { name: 'Działy' })).toHaveTextContent(/2\s*IT, HR/));
      expect(screen.getByRole('option', { name: 'HR' })).toBeInTheDocument();
    } finally {
      importStub.on = false;
    }
  });

  it('stopka: zakres ze strony wczytanych danych - w trakcie ładowania następnej bez „41–60 z 45” (review D-314)', async () => {
    window.history.replaceState(null, '', '/dashboard/users');
    const base = mockFetch();
    let releasePage2: (() => void) | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (!url.startsWith('/api/users?')) return base(input);
        const body = { ...listResponse, total: 45, page: url.includes('page=2') ? 2 : 1 };
        if (!url.includes('page=2')) return Promise.resolve({ ok: true, json: async () => body });
        return new Promise((resolve) => {
          releasePage2 = () => resolve({ ok: true, json: async () => body });
        });
      }),
    );
    render(<UsersPageClient />);
    expect(await screen.findByText('Wyświetlono 1–1 z 45 osób')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Strona 2' }));
    // Odpowiedź dla strony 2 jeszcze nie przyszła - licznik dalej opisuje wyświetlane wiersze.
    expect(screen.getByText('Wyświetlono 1–1 z 45 osób')).toBeInTheDocument();
    await waitFor(() => expect(releasePage2).not.toBeNull());
    releasePage2!();
    expect(await screen.findByText('Wyświetlono 21–21 z 45 osób')).toBeInTheDocument();
  });

  it('jedna strona: bez stronicowania; klik w nagłówek sortuje w API i zapisuje sortowanie w adresie', async () => {
    const fetchMock = mockFetch();
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);

    await screen.findByRole('cell', { name: 'jan@test.pl' });
    expect(screen.queryByRole('navigation', { name: 'Strony listy pracowników' })).not.toBeInTheDocument();
    // Licznik zostaje także przy jednej stronie.
    expect(screen.getByText('Wyświetlono 1–1 z 1 osoby')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pracownik' }));
    await waitFor(() => expect(apiCalls(fetchMock).at(-1)).toContain('sort=name'));
    expect(window.location.search).toBe('?sort=name');
  });

  it('pokazuje komunikat błędu, gdy /api/users odpowiada błędem', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }),
    );
    render(<UsersPageClient />);

    expect(await screen.findByText('Nie udało się załadować listy pracowników.')).toBeInTheDocument();
  });

  it('przy błędzie ładowania nie mówi „zespół jest pusty” ani „0 pracowników”; „Spróbuj ponownie” ładuje listę (B-190)', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(mockFetch())
      .mockImplementationOnce(() => Promise.resolve({ ok: false, status: 500, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);

    await screen.findByText('Nie udało się załadować listy pracowników.');
    expect(screen.queryByText('Twój zespół jest jeszcze pusty')).not.toBeInTheDocument();
    expect(screen.queryByText(/0 pracowników/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }));
    expect(await screen.findByRole('cell', { name: 'jan@test.pl' })).toBeInTheDocument();
  });

  it('403 z kodem organizacji PENDING przenosi na /onboarding (bez komunikatu o błędzie)', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { assign });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ code: 'ORGANIZATION_PENDING_DOMAIN_VERIFICATION' }),
      }),
    );
    render(<UsersPageClient />);

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/onboarding'));
    expect(screen.queryByText('Nie udało się załadować listy pracowników.')).not.toBeInTheDocument();
  });

  it('403 z innego powodu pokazuje zwykły komunikat błędu (bez przekierowania)', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { assign });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ code: 'X' }) }));
    render(<UsersPageClient />);

    expect(await screen.findByText('Nie udało się załadować listy pracowników.')).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it('otwiera modal zapraszania po kliknięciu "Zaproś pracownika"', async () => {
    vi.stubGlobal('fetch', mockFetch());
    render(<UsersPageClient />);

    await screen.findByRole('cell', { name: 'jan@test.pl' });
    fireEvent.click(screen.getByRole('button', { name: 'Zaproś pracownika' }));

    expect(screen.getByRole('dialog', { name: /zaproś pracownika/i })).toBeInTheDocument();
  });

  it('otwiera modal importu CSV po kliknięciu "Importuj CSV"', async () => {
    vi.stubGlobal('fetch', mockFetch());
    render(<UsersPageClient />);

    await screen.findByRole('cell', { name: 'jan@test.pl' });
    fireEvent.click(screen.getByRole('button', { name: 'Importuj CSV' }));

    expect(screen.getByRole('dialog', { name: /importuj z csv/i })).toBeInTheDocument();
    // Kreator najpierw pyta o trwający import; czekamy na wybór pliku, żeby aktualizacja stanu była w act.
    expect(await screen.findByRole('button', { name: 'Wybierz plik' })).toBeInTheDocument();
  });

  it('pokazuje komunikat, gdy usunięcie się nie powiodło (np. ostatni administrator)', async () => {
    const base = mockFetch();
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'DELETE') {
          return Promise.resolve({
            ok: false,
            json: async () => ({ message: 'Organizacja musi mieć co najmniej jednego administratora.' }),
          });
        }
        return base(input);
      }),
    );
    render(<UsersPageClient />);

    await screen.findByRole('cell', { name: 'jan@test.pl' });
    deleteVia('Jan Kowalski');

    expect(await screen.findByText(/co najmniej jednego administratora/)).toBeInTheDocument();
  });

  it('strona spoza zakresu (stary link, usunięty ostatni element) - wraca na ostatnią istniejącą', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/users/departments')) {
        return Promise.resolve({ ok: true, json: async () => [] });
      }
      const page = new URL(url, 'http://localhost').searchParams.get('page');
      // Backend: total=20 (1 strona po 20), a klient prosi jeszcze o stronę 2.
      return Promise.resolve({
        ok: true,
        json: async () => ({ ...listResponse, total: 20, items: page === '1' ? listResponse.items : [] }),
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState(null, '', '/dashboard/users?strona=2');
    render(<UsersPageClient />);

    await screen.findByRole('cell', { name: 'jan@test.pl' });
    expect(apiCalls(fetchMock).at(-1)).toContain('page=1');
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('ostrzega, gdy e-mail z zaproszeniem nie został wysłany (inviteEmailSent=false)', async () => {
    const base = mockFetch();
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST' && String(input) === '/api/users') {
          return Promise.resolve({
            ok: true,
            json: async () => ({ ...listResponse.items[0], id: 'u2', email: 'zly@test.pl', inviteEmailSent: false }),
          });
        }
        return base(input);
      }),
    );
    render(<UsersPageClient />);

    await screen.findByRole('cell', { name: 'jan@test.pl' });
    fireEvent.click(screen.getByRole('button', { name: 'Zaproś pracownika' }));
    fireEvent.change(screen.getByLabelText('Imię'), { target: { value: 'Jan' } });
    fireEvent.change(screen.getByLabelText('Nazwisko'), { target: { value: 'K' } });
    fireEvent.change(screen.getByLabelText('Adres e-mail'), { target: { value: 'zly@test.pl' } });
    fireEvent.click(screen.getByRole('button', { name: 'Wyślij zaproszenie' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/NIE została wysłana/);
  });

  it('przycisk ponownego zaproszenia jest tylko dla kont INVITED i woła resend-invite', async () => {
    const invited = { ...listResponse.items[0], id: 'u9', email: 'czeka@test.pl', status: 'INVITED' };
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/resend-invite')) {
        return Promise.resolve({ ok: true, json: async () => ({ inviteEmailSent: true }) });
      }
      if (url.includes('/api/users/departments')) {
        return Promise.resolve({ ok: true, json: async () => [] });
      }
      void init;
      return Promise.resolve({
        ok: true,
        json: async () => ({ ...listResponse, total: 2, items: [listResponse.items[0], invited] }),
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);

    await screen.findByRole('cell', { name: 'czeka@test.pl' });
    // Oba wiersze mają to samo imię (kopia danych) - pierwszy aktywny, drugi zaproszony.
    const [activeMenu, invitedMenu] = screen.getAllByRole('button', { name: 'Akcje: Jan Kowalski' });
    fireEvent.click(activeMenu);
    expect(screen.queryByRole('menuitem', { name: 'Wyślij zaproszenie ponownie' })).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    fireEvent.click(invitedMenu);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Wyślij zaproszenie ponownie' }));

    expect(await screen.findByText(/Wysłano zaproszenie ponownie na adres czeka@test.pl/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/users/u9/resend-invite', expect.objectContaining({ method: 'POST' }));
  });

  it('podwójne kliknięcie „Wyślij zaproszenie ponownie” wysyła jedno żądanie (limit dzienny zaproszeń, B-190)', async () => {
    const invited = { ...listResponse.items[0], id: 'u9', email: 'czeka@test.pl', status: 'INVITED' };
    let resolveResend: (value: unknown) => void = () => {};
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/resend-invite')) return new Promise((resolve) => (resolveResend = resolve));
      if (url.includes('/api/users/departments')) return Promise.resolve({ ok: true, json: async () => [] });
      return Promise.resolve({ ok: true, json: async () => ({ ...listResponse, total: 1, items: [invited] }) });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);

    const trigger = await screen.findByRole('button', { name: 'Akcje: Jan Kowalski' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Wyślij zaproszenie ponownie' }));
    // Drugie podejście w trakcie wysyłki: pozycja menu nieaktywna („Wysyłanie…”).
    fireEvent.click(trigger);
    const pending = await screen.findByRole('menuitem', { name: 'Wysyłanie…' });
    expect(pending).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(pending);
    resolveResend({ ok: true, json: async () => ({ inviteEmailSent: true }) });

    await screen.findByText(/Wysłano zaproszenie ponownie/);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/resend-invite'))).toHaveLength(1);
  });

  it('usunięcie użytkownika woła DELETE i odświeża listę', async () => {
    const fetchMock = mockFetch();
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);

    await screen.findByRole('cell', { name: 'jan@test.pl' });
    deleteVia('Jan Kowalski');

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/users/u1', expect.objectContaining({ method: 'DELETE' })),
    );
    // Potwierdzenie, że się udało (wcześniej po usunięciu nic się nie pojawiało, B-190); fokus na komunikacie (wiersz zniknął).
    const notice = await screen.findByText('Usunięto konto jan@test.pl.');
    expect(notice).toHaveAttribute('role', 'status');
    await waitFor(() => expect(notice).toHaveFocus());
  });

  it('szukanie z opóźnieniem: jedno żądanie po przerwie w pisaniu, powrót na stronę 1, fraza w adresie', async () => {
    window.history.replaceState(null, '', '/dashboard/users?strona=2');
    const base = mockFetch();
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (String(input).startsWith('/api/users?')) return Promise.resolve({ ok: true, json: async () => ({ ...listResponse, total: 45 }) });
      return base(input);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);
    await screen.findByRole('cell', { name: 'jan@test.pl' });
    const before = apiCalls(fetchMock).length;

    const input = screen.getByRole('searchbox', { name: /Szukaj pracowników/ });
    fireEvent.change(input, { target: { value: 'ja' } });
    fireEvent.change(input, { target: { value: 'jan' } });
    await waitFor(() => expect(window.location.search).toBe('?q=jan'));
    const after = apiCalls(fetchMock).slice(before);
    expect(after).toHaveLength(1);
    expect(after[0]).toContain('page=1');
    expect(after[0]).toContain('search=jan');
  });

  it('nieznane sortowanie i za duża strona z adresu: pominięte/przycięte (bez 400 z API)', async () => {
    window.history.replaceState(null, '', '/dashboard/users?sort=passwordHash&strona=9999999');
    const fetchMock = mockFetch();
    vi.stubGlobal('fetch', fetchMock);
    render(<UsersPageClient />);
    await screen.findByRole('cell', { name: 'jan@test.pl' });
    expect(apiCalls(fetchMock)[0]).not.toContain('sort=');
    expect(apiCalls(fetchMock)[0]).toContain('page=100000');
  });

  it('adres zmieniony z zewnątrz (klik „Zespół” w menu) - lista idzie za adresem', async () => {
    window.history.replaceState(null, '', '/dashboard/users?dzial=d1');
    const fetchMock = mockFetch();
    vi.stubGlobal('fetch', fetchMock);
    const view = render(<UsersPageClient />);
    await screen.findByRole('cell', { name: 'jan@test.pl' });
    expect(apiCalls(fetchMock).at(-1)).toContain('departmentId=d1');

    window.history.replaceState(null, '', '/dashboard/users');
    view.rerender(<UsersPageClient />);
    await waitFor(() => expect(apiCalls(fetchMock).at(-1)).not.toContain('departmentId'));
  });

  it('„Usuń” z menu przenosi fokus na „Anuluj”, a „Anuluj” z powrotem na „•••” wiersza (fokus nie spada na stronę, B-190)', async () => {
    vi.stubGlobal('fetch', mockFetch());
    render(<UsersPageClient />);

    await screen.findByRole('cell', { name: 'jan@test.pl' });
    fireEvent.click(screen.getByRole('button', { name: 'Akcje: Jan Kowalski' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Usuń' }));
    expect(screen.getByRole('button', { name: 'Anuluj' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect(screen.getByRole('button', { name: 'Akcje: Jan Kowalski' })).toHaveFocus();
  });
});
