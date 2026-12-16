import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import UsersComplianceTable, { type DepartmentFilterOption } from './UsersComplianceTable';

const row = (over: Record<string, unknown>) => ({
  id: 'u1',
  firstName: 'Jan',
  lastName: 'Kowalski',
  email: 'jan@firma.pl',
  departmentId: 'd1',
  departmentName: 'IT',
  completedMandatoryCoursesCount: 2,
  totalMandatoryCoursesCount: 2,
  completionPercentage: 100,
  complianceStatus: 'COMPLIANT',
  lastActivityAt: null,
  ...over,
});

function stubFetch(items: unknown[], total = items.length) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ items, total, page: 1, pageSize: 10 }),
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const lastUrl = (fetchMock: ReturnType<typeof vi.fn>) => new URL(String(fetchMock.mock.calls.at(-1)?.[0]), 'http://x');

/** Tabela pobiera dane dopiero po „Pokaż osoby” (D-279). */
function renderOpened(departments: DepartmentFilterOption[] = []) {
  const result = render(<UsersComplianceTable departments={departments} />);
  fireEvent.click(screen.getByRole('button', { name: 'Pokaż osoby' }));
  return result;
}

describe('UsersComplianceTable', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('D-279: bez kliknięcia „Pokaż osoby” nic nie pobiera (każde otwarcie w dzienniku) i mówi, czego wymaga', () => {
    const fetchMock = stubFetch([row({})]);
    render(<UsersComplianceTable departments={[]} />);
    expect(fetchMock).not.toHaveBeenCalled();
    const section = screen.getByRole('region', { name: 'Status pracowników' });
    expect(section).toHaveAttribute('aria-labelledby', 'users-status-heading');
    expect(screen.getByRole('heading', { level: 2, name: 'Status pracowników' })).toHaveAttribute('id', 'users-status-heading');
    // Zasada (wyniki osobowe, dziennik) w dymku „i” - widoczna dopiero po otwarciu.
    expect(screen.queryByText(/każde otwarcie zapisuje się w dzienniku/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Status pracowników: zasady' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent(/wymaga włączonych wyników osobowych, każde otwarcie zapisuje się w dzienniku/i);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Jan Kowalski')).not.toBeInTheDocument();
  });

  it('D-350: zbiorczy pasek postępu bez „Pokaż osoby” i bez pobierania listy; „bez obowiązkowych” tylko, gdy ktoś taki jest', () => {
    const fetchMock = stubFetch([row({})]);
    const { container, rerender } = render(<UsersComplianceTable departments={[]} progress={{ completed: 6, inProgress: 32, notStarted: 0, withoutMandatory: 0 }} />);
    const items = () => within(screen.getByRole('list', { name: 'Postęp szkoleń obowiązkowych: liczba osób' })).getAllByRole('listitem').map((item) => item.textContent);
    expect(items()).toEqual(['6 ukończyło', '32 w trakcie', '0 nie rozpoczęło']);
    const segments = [...container.querySelectorAll<HTMLElement>('[data-segment]')];
    expect(segments.map((segment) => [segment.dataset.segment, segment.style.flexGrow])).toEqual([
      ['completed', '6'],
      ['inProgress', '32'],
    ]);
    expect(segments[0].parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(fetchMock).not.toHaveBeenCalled();

    rerender(<UsersComplianceTable departments={[]} progress={{ completed: 1, inProgress: 0, notStarted: 2, withoutMandatory: 4 }} />);
    expect(items()).toEqual(['1 ukończyło', '0 w trakcie', '2 nie rozpoczęło', '4 bez obowiązkowych szkoleń']);
    // Brak danych (starsze API, błąd) albo nikogo w zakresie - karta bez paska.
    for (const progress of [undefined, { completed: 0, inProgress: 0, notStarted: 0, withoutMandatory: 0 }]) {
      rerender(<UsersComplianceTable departments={[]} progress={progress} />);
      expect(container.querySelector('[data-segment]')).toBeNull();
      expect(screen.getByRole('button', { name: 'Pokaż osoby' })).toBeInTheDocument();
    }
  });

  it('identyfikator nagłówka nie dubluje się z kartą zgodności (compliance-heading)', () => {
    stubFetch([]);
    render(<UsersComplianceTable departments={[]} />);
    expect(document.getElementById('compliance-heading')).toBeNull();
  });

  it('D-279: wyłączone wyniki osobowe (403 PERSONAL_RESULTS_DISABLED) - komunikat z linkiem do ustawień, bez tabeli', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ code: 'PERSONAL_RESULTS_DISABLED' }) }));
    renderOpened();
    expect(await screen.findByRole('link', { name: 'Włącz je w ustawieniach' })).toHaveAttribute('href', '/dashboard/settings?sekcja=prywatnosc');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pokaż osoby' })).not.toBeInTheDocument();
    // Komunikat w stałym regionie aria-live (ogłaszany po kliknięciu).
    const live = document.querySelector('[aria-live="polite"]');
    expect(live).toHaveTextContent(/wyniki osobowe są wyłączone/i);
  });

  it('D-279: po „Pokaż osoby” fokus na nagłówku sekcji (przycisk znika), bez mignięcia pustego stanu', () => {
    stubFetch([row({})]);
    renderOpened();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Status pracowników' }));
    expect(screen.queryByRole('heading', { name: 'Nie ma jeszcze kogo raportować' })).not.toBeInTheDocument();
  });

  it('renderuje pracownika z procentem i badge "Zgodny" oraz "Zaległości"', async () => {
    stubFetch([
      row({}),
      row({ id: 'u2', firstName: null, lastName: null, email: 'ola@firma.pl', completionPercentage: 0, complianceStatus: 'OVERDUE' }),
    ]);
    renderOpened();

    expect(await screen.findByText('Jan Kowalski')).toBeInTheDocument();
    expect(screen.getByText('jan@firma.pl')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('Zgodny')).toBeInTheDocument();
    expect(screen.getByText('ola@firma.pl')).toBeInTheDocument();
    expect(screen.getByText('Zaległości')).toBeInTheDocument();
  });

  it('pasek stronicowania zawija się (mobile: liczba stron + przyciski nie wychodzą poza ekran)', async () => {
    stubFetch([row({})]);
    renderOpened();
    await screen.findByText('Jan Kowalski');

    const nextButton = screen.getByRole('button', { name: 'Następna' });
    expect((nextButton.closest('div.justify-between') as HTMLElement).className).toMatch(/flex-wrap/);
  });

  it('pokazuje pusty stan i błąd ładowania', async () => {
    stubFetch([]);
    const { unmount } = renderOpened();
    expect(await screen.findByRole('heading', { name: 'Nie ma jeszcze kogo raportować' })).toBeInTheDocument();
    unmount();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
    renderOpened();
    expect(await screen.findByRole('alert')).toHaveTextContent(/nie udało się załadować/i);
    // Bez wiecznego „Ładowanie…” pod błędem (B-190).
    expect(screen.queryByText('Ładowanie…')).not.toBeInTheDocument();
  });

  it('„Spróbuj ponownie” po błędzie ładuje tabelę (B-190)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
      .mockResolvedValue({ ok: true, json: async () => ({ items: [row({})], total: 1, page: 1, pageSize: 10 }) });
    vi.stubGlobal('fetch', fetchMock);
    renderOpened();

    fireEvent.click(await screen.findByRole('button', { name: 'Spróbuj ponownie' }));
    expect(await screen.findByText('Jan Kowalski')).toBeInTheDocument();
  });

  it('filtr działu wysyła departmentId i wraca na stronę 1', async () => {
    const fetchMock = stubFetch([row({})]);
    renderOpened([{ id: 'd1', name: 'IT' }]);
    await screen.findByText('Jan Kowalski');

    fireEvent.change(screen.getByLabelText('Filtruj po dziale'), { target: { value: 'd1' } });

    await waitFor(() => expect(lastUrl(fetchMock).searchParams.get('departmentId')).toBe('d1'));
    expect(lastUrl(fetchMock).searchParams.get('page')).toBe('1');
  });

  it('wyszukiwanie jest debounce\'owane i wysyła search; pole nie traci fokusu przy przeładowaniu', async () => {
    const fetchMock = stubFetch([row({})]);
    renderOpened();
    await screen.findByText('Jan Kowalski');

    const input = screen.getByLabelText('Szukaj pracownika');
    input.focus();
    fireEvent.change(input, { target: { value: 'kowal' } });

    await waitFor(() => expect(lastUrl(fetchMock).searchParams.get('search')).toBe('kowal'));
    expect(document.activeElement).toBe(screen.getByLabelText('Szukaj pracownika'));
  });

  it('klik w nagłówek zmienia sortowanie, drugi klik odwraca kierunek', async () => {
    const fetchMock = stubFetch([row({})]);
    renderOpened();
    await screen.findByText('Jan Kowalski');

    fireEvent.click(screen.getByRole('button', { name: 'Postęp' }));
    await waitFor(() => expect(lastUrl(fetchMock).searchParams.get('sortBy')).toBe('completion'));
    expect(lastUrl(fetchMock).searchParams.get('sortDir')).toBe('desc');

    fireEvent.click(screen.getByRole('button', { name: /Postęp/ }));
    await waitFor(() => expect(lastUrl(fetchMock).searchParams.get('sortDir')).toBe('asc'));
  });

  it('paginacja: "Następna" prosi o stronę 2, gdy jest więcej niż jedna strona', async () => {
    const fetchMock = stubFetch([row({})], 25);
    renderOpened();
    await screen.findByText('Jan Kowalski');
    expect(screen.getByText(/Strona 1 z 3/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Następna' }));

    await waitFor(() => expect(lastUrl(fetchMock).searchParams.get('page')).toBe('2'));
  });
});
