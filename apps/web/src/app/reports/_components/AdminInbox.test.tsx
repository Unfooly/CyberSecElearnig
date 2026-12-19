import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AdminInbox from './AdminInbox';
import type { AdminInbox as AdminInboxData, AdminInboxItem } from '@/lib/threat-report-types';

// Next 14.2 synchronizuje useSearchParams z natywnym pushState/replaceState. Tu: adres w jsdom, a ponowny render przychodzi
// ASYNCHRONICZNIE (mikrozadanie) - jak w aplikacji, gdzie stan z adresu dociera w kolejnym renderze, nie w handlerze kliknięcia.
let rerenderApp: () => void = () => undefined;
const originalPush = window.history.pushState.bind(window.history);
const originalReplace = window.history.replaceState.bind(window.history);
const pushMock = vi.fn();
const replaceMock = vi.fn();
const later = () => void Promise.resolve().then(() => act(() => rerenderApp()));
const routerPush = vi.fn();
const downloadCsv = vi.fn();
vi.mock('@/lib/csv', async (original) => ({ ...(await original<typeof import('@/lib/csv')>()), downloadCsv: (...args: unknown[]) => downloadCsv(...args) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush }),
  usePathname: () => '/reports',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
/** Czeka na render z nowym adresem (kolejne kliknięcie użytkownika przychodzi już po nim). */
const flush = () => act(async () => undefined);
/** Wstecz/dalej: adres zmienia się bez udziału komponentu. */
function browserNavigatesTo(url: string) {
  originalReplace(null, '', url);
  act(() => rerenderApp());
}

const item = (over: Partial<AdminInboxItem> = {}): AdminInboxItem => ({
  id: 'r1',
  createdAt: '2027-01-01T10:00:00.000Z',
  status: 'NEW',
  subject: 'Podejrzana faktura',
  senderText: 'ksiegowosc@obcadomena.example',
  senderDomain: 'obcadomena.example',
  hasContent: true,
  source: 'OUTLOOK_ADDIN',
  ...over,
});

function inbox(items: AdminInboxItem[], over: Partial<AdminInboxData> = {}): AdminInboxData {
  return { items, total: items.length, page: 1, pageSize: 25, counts: { NEW: 2, IN_REVIEW: 1, THREAT: 2, SAFE: 2 }, hasAny: true, ...over };
}

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
let fetchMock: ReturnType<typeof vi.fn>;
const lastApiCall = () => String(fetchMock.mock.calls.at(-1)?.[0]);
const apiParams = () => new URLSearchParams(lastApiCall().split('?')[1]);

function renderInbox(url = '/reports') {
  originalReplace(null, '', url);
  const view = render(<AdminInbox timezone="Europe/Warsaw" />);
  rerenderApp = () => view.rerender(<AdminInbox timezone="Europe/Warsaw" />);
  return view;
}

beforeEach(() => {
  pushMock.mockReset().mockImplementation((data: unknown, unused: string, url: string) => {
    originalPush(data, unused, url);
    later();
  });
  replaceMock.mockReset().mockImplementation((data: unknown, unused: string, url: string) => {
    originalReplace(data, unused, url);
    later();
  });
  window.history.pushState = pushMock;
  window.history.replaceState = replaceMock;
  fetchMock = vi.fn().mockResolvedValue(ok(inbox([item(), item({ id: 'r2', status: 'THREAT', subject: 'Druga', source: 'WEB' })])));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  window.history.pushState = originalPush;
  window.history.replaceState = originalReplace;
  downloadCsv.mockReset();
  vi.unstubAllGlobals();
});

describe('AdminInbox v2 (zgłoszenia, D-292)', () => {
  it('domyślnie: okres 90 dni, do weryfikacji na górze; kafelki z liczbami; tabela bez kolumny zgłaszającego', async () => {
    renderInbox();
    await screen.findAllByTestId('report-row');
    expect(apiParams().get('period')).toBe('90');
    expect(apiParams().get('sort')).toBe('triage');
    expect(apiParams().get('page')).toBe('1');
    expect(apiParams().get('pageSize')).toBe('25');

    const tiles = screen.getByRole('navigation', { name: 'Filtr statusu' });
    expect(within(tiles).getByRole('button', { name: /Nowe\s*\(2\)/ })).toHaveAttribute('aria-pressed', 'false');
    expect(within(tiles).getByRole('button', { name: /Wszystkie\s*\(7\)/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { level: 1, name: 'Zgłoszenia' })).toBeInTheDocument();
    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
    // Pierwsza kolumna to pole „Zaznacz wszystkie”; kolumny „Zgłaszający” z makiety nie ma (tożsamość tylko w audytowanych szczegółach).
    expect(headers).toEqual(['', 'Wiadomość', 'Źródło', 'Zgłoszono', 'Status', 'Akcje']);
    // Domyślna kolejność to dwie grupy, nie sortowanie po dacie - czytnik nie dostaje „malejąco”.
    expect(screen.getAllByRole('columnheader')[3]).toHaveAttribute('aria-sort', 'none');
    const row = screen.getAllByTestId('report-row')[0];
    expect(within(row).getByRole('link', { name: 'Podejrzana faktura' })).toHaveAttribute('href', '/reports/r1');
    expect(row).toHaveTextContent('Przycisk w Outlooku');
    expect(row).toHaveTextContent('1 sty 2027, 11:00');
    expect(screen.getAllByTestId('report-row')[1]).toHaveTextContent('Formularz w panelu');
  });

  it('przełącznik statusu filtruje (aria-pressed, adres ?status=, strona 1); drugi klik i „Wszystkie” zdejmują filtr', async () => {
    renderInbox('/reports?strona=3');
    await screen.findAllByTestId('report-row');
    const tile = within(screen.getByRole('navigation', { name: 'Filtr statusu' })).getByRole('button', { name: /Nowe/ });

    fireEvent.click(tile);
    expect(window.location.search).toBe('?status=nowe');
    await waitFor(() => expect(apiParams().get('status')).toBe('NEW'));
    expect(apiParams().get('page')).toBe('1');
    expect(tile).toHaveAttribute('aria-pressed', 'true');
    expect(pushMock).toHaveBeenCalledTimes(1); // wpis w historii - Wstecz wraca do poprzedniego filtra

    fireEvent.click(tile);
    expect(window.location.search).toBe('');
    await flush();
    fireEvent.click(tile);
    await flush();
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Filtr statusu' })).getByRole('button', { name: /Wszystkie/ }));
    expect(window.location.search).toBe('');
  });

  it('stan z adresu: status, szukanie, źródło, okres, sortowanie, strona i rozmiar trafiają do API; nieznane wartości → domyślne', async () => {
    renderInbox('/reports?status=zagrozenie&q=faktura&zrodlo=outlook&okres=wszystko&sort=status&strona=2&ile=50');
    await screen.findAllByTestId('report-row');
    expect(Object.fromEntries(apiParams())).toEqual({ page: '2', pageSize: '50', period: 'all', sort: 'status', status: 'THREAT', q: 'faktura', source: 'OUTLOOK_ADDIN' });
    expect(screen.getByLabelText('Szukaj po temacie lub nadawcy')).toHaveValue('faktura');
    expect(screen.getAllByRole('columnheader')[4]).toHaveAttribute('aria-sort', 'ascending');

    fetchMock.mockClear();
    renderInbox('/reports?status=xyz&okres=7&sort=temat&strona=-1&ile=1000');
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(Object.fromEntries(apiParams())).toEqual({ page: '1', pageSize: '25', period: '90', sort: 'triage' });
    // Stary link z czystym sortowaniem po dacie działa dalej.
    fetchMock.mockClear();
    renderInbox('/reports?sort=-zgloszono');
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(apiParams().get('sort')).toBe('-createdAt');
  });

  it('D-355: zgłoszenia do weryfikacji wyróżnione, „Analizuj” fioletowe, rozstrzygnięte ze „Szczegóły”; źródło z ikoną; bez linku na cały wiersz', async () => {
    fetchMock.mockResolvedValue(ok(inbox([item({ status: 'IN_REVIEW' }), item({ id: 'r2', status: 'SAFE', subject: 'Druga', source: 'WEB' })])));
    renderInbox();
    const [open, closed] = await screen.findAllByTestId('report-row');
    expect(open.className).toContain('bg-warning-soft');
    expect(closed.className).not.toContain('bg-warning-soft');
    const analyze = within(open).getByRole('link', { name: 'Analizuj: Podejrzana faktura' });
    expect(analyze).toHaveAttribute('href', '/reports/r1');
    expect(analyze.className).toContain('bg-accent-solid');
    const details = within(closed).getByRole('link', { name: 'Szczegóły: Druga' });
    expect(details).toHaveAttribute('href', '/reports/r2');
    expect(details.className).not.toContain('bg-accent-solid');
    // Źródło dwa razy w drzewie: kolumna z ikoną (od 1360 px) i linia pod tematem (węziej) - widoczność przełącza CSS.
    expect(within(open).getAllByText('Przycisk w Outlooku').some((node) => node.querySelector('svg'))).toBe(true);
    expect(within(open).getByRole('link', { name: 'Podejrzana faktura' }).className).not.toContain('after:absolute');
  });

  it('D-355: zaznaczenie wierszy daje pasek z „Pobierz CSV” (bez zapytania do API); zmiana filtra czyści zaznaczenie', async () => {
    renderInbox();
    await screen.findAllByTestId('report-row');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Zaznacz: Druga' }));
    const bar = screen.getByRole('group', { name: 'Zaznaczone zgłoszenia' });
    expect(bar).toHaveTextContent('Zaznaczono: 1 zgłoszenie');
    fetchMock.mockClear();
    fireEvent.click(within(bar).getByRole('button', { name: 'Pobierz CSV' }));
    expect(fetchMock).not.toHaveBeenCalled();
    const [filename, csv] = downloadCsv.mock.calls[0] as [string, string];
    expect(filename).toMatch(/^zgloszenia-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = csv.trim().split('\r\n');
    expect(lines[0].replace(/^\uFEFF/, '')).toBe('Temat,Nadawca,Domena nadawcy,Źródło,Zgłoszono,Status');
    expect(lines.slice(1)).toEqual(['Druga,ksiegowosc@obcadomena.example,obcadomena.example,Formularz w panelu,"1 sty 2027, 11:00",Zagrożenie']);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Zaznacz wszystkie na tej stronie' }));
    expect(screen.getByRole('group', { name: 'Zaznaczone zgłoszenia' })).toHaveTextContent('Zaznaczono: 2 zgłoszenia');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Filtr statusu' })).getByRole('button', { name: /Zagrożenie/ }));
    await flush();
    expect(screen.queryByRole('group', { name: 'Zaznaczone zgłoszenia' })).toBeNull();
  });

  it('D-355: „Eksportuj raport” pobiera z API wszystkie zgłoszenia pasujące do filtrów (bez stronicowania) i zapisuje CSV', async () => {
    renderInbox('/reports?status=zagrozenie&q=faktura&strona=2&ile=50');
    await screen.findAllByTestId('report-row');
    const exported = [item({ id: 'e1', subject: '=HYPERLINK("http://x")', status: 'THREAT' }), item({ id: 'e2', subject: null, senderText: null, status: 'THREAT', source: undefined })];
    fetchMock.mockResolvedValueOnce(ok({ items: exported, total: 2, truncated: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Eksportuj raport' }));
    await waitFor(() => expect(downloadCsv).toHaveBeenCalled());
    const [url] = fetchMock.mock.calls.find(([called]) => String(called).includes('/inbox/export')) as [string];
    expect(Object.fromEntries(new URLSearchParams(url.split('?')[1]))).toEqual({ period: '90', sort: 'triage', status: 'THREAT', q: 'faktura' });
    const lines = (downloadCsv.mock.calls[0][1] as string).trim().split('\r\n');
    expect(lines).toHaveLength(3);
    // Temat z cudzego maila nie wykona się w arkuszu jako formuła; usunięta treść i brak nadawcy nie psują wiersza.
    expect(lines[1].startsWith(`"'=HYPERLINK(""http://x"")"`)).toBe(true);
    expect(lines[2]).toBe('(treść usunięta po 90 dniach),,obcadomena.example,Formularz w panelu,"1 sty 2027, 11:00",Zagrożenie');
    expect(await screen.findByText('Pobrano raport: 2 zgłoszenia.')).toBeInTheDocument();
  });

  it('D-355: eksport obcięty limitem mówi, ile pobrano; błąd API i pusta lista nie zapisują pliku', async () => {
    renderInbox();
    await screen.findAllByTestId('report-row');
    fetchMock.mockResolvedValueOnce(ok({ items: [item()], total: 6000, truncated: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Eksportuj raport' }));
    expect(await screen.findByText('Pobrano pierwsze 1 z 6000 zgłoszeń. Zawęź filtry, żeby pobrać pozostałe.')).toBeInTheDocument();
    downloadCsv.mockReset();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ message: 'Za dużo żądań.' }) });
    fireEvent.click(screen.getByRole('button', { name: 'Eksportuj raport' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Za dużo żądań.');
    expect(downloadCsv).not.toHaveBeenCalled();

    cleanup();
    fetchMock.mockResolvedValue(ok(inbox([], { total: 0 })));
    renderInbox();
    await screen.findByRole('heading', { name: 'Brak zgłoszeń w tym okresie' });
    expect(screen.getByRole('button', { name: 'Eksportuj raport' })).toBeDisabled();
  });

  it('szukanie z opóźnieniem ~300 ms: jedno żądanie po przerwie w pisaniu, strona wraca na 1', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderInbox('/reports?strona=2');
      await screen.findAllByTestId('report-row');
      fetchMock.mockClear();
      const input = screen.getByLabelText('Szukaj po temacie lub nadawcy');
      fireEvent.change(input, { target: { value: 'fak' } });
      fireEvent.change(input, { target: { value: 'faktura' } });
      act(() => vi.advanceTimersByTime(200));
      expect(replaceMock).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(150));
      expect(replaceMock).toHaveBeenCalledTimes(1);
      expect(window.location.search).toBe('?q=faktura');
      await waitFor(() => expect(apiParams().get('q')).toBe('faktura'));
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('„Wyczyść filtry” w trakcie pisania: oczekujące szukanie nie przywraca po 300 ms wyczyszczonych filtrów', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderInbox('/reports?status=nowe&q=abc&zrodlo=panel');
      await screen.findAllByTestId('report-row');
      const input = screen.getByLabelText('Szukaj po temacie lub nadawcy');
      fireEvent.change(input, { target: { value: 'abcd' } });
      fireEvent.click(screen.getByRole('button', { name: 'Wyczyść filtry' }));
      await flush();
      act(() => vi.advanceTimersByTime(400));
      await flush();
      expect(window.location.search).toBe('');
      expect(input).toHaveValue('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('kafelek kliknięty w trakcie pisania: filtr i wpisane szukanie idą razem, timer niczego nie cofa', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderInbox();
      await screen.findAllByTestId('report-row');
      fireEvent.change(screen.getByLabelText('Szukaj po temacie lub nadawcy'), { target: { value: 'faktura' } });
      fireEvent.click(within(screen.getByRole('navigation', { name: 'Filtr statusu' })).getByRole('button', { name: /Zagrożenie/ }));
      await flush();
      act(() => vi.advanceTimersByTime(400));
      await flush();
      expect(window.location.search).toBe('?status=zagrozenie&q=faktura');
    } finally {
      vi.useRealTimers();
    }
  });

  it('spacja na końcu wpisywanego słowa zostaje w polu (adres ma wartość przyciętą)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderInbox();
      await screen.findAllByTestId('report-row');
      const input = screen.getByLabelText('Szukaj po temacie lub nadawcy');
      fireEvent.change(input, { target: { value: 'faktura ' } });
      act(() => vi.advanceTimersByTime(350));
      await flush();
      expect(window.location.search).toBe('?q=faktura');
      expect(input).toHaveValue('faktura ');
    } finally {
      vi.useRealTimers();
    }
  });

  it('wstecz/dalej zmienia szukanie w adresie - pole idzie za adresem; usunięcie chipa szukania czyści pole', async () => {
    renderInbox('/reports?q=faktura');
    await screen.findAllByTestId('report-row');
    const input = screen.getByLabelText('Szukaj po temacie lub nadawcy');
    browserNavigatesTo('/reports?q=awizo');
    expect(input).toHaveValue('awizo');
    await waitFor(() => expect(apiParams().get('q')).toBe('awizo'));

    fireEvent.click(screen.getByRole('button', { name: 'Usuń filtr Szukaj: awizo' }));
    expect(window.location.search).toBe('');
    await flush();
    expect(input).toHaveValue('');
  });

  it('strona spoza zakresu (stary link): szkielet zamiast „nic nie pasuje”, potem ostatnia istniejąca strona', async () => {
    fetchMock.mockResolvedValueOnce(ok(inbox([], { total: 30, page: 9 }))).mockResolvedValue(ok(inbox([item()], { total: 30, page: 2 })));
    renderInbox('/reports?strona=9');
    await waitFor(() => expect(window.location.search).toBe('?strona=2'));
    expect(screen.queryByText('Nic nie pasuje do filtrów')).not.toBeInTheDocument();
    expect(await screen.findAllByTestId('report-row')).toHaveLength(1);
  });

  it('stronicowanie nie proponuje stron powyżej limitu API (500)', async () => {
    fetchMock.mockResolvedValue(ok(inbox([item()], { total: 20_000, pageSize: 25 })));
    renderInbox();
    await screen.findAllByTestId('report-row');
    expect(screen.getByRole('button', { name: 'Strona 500' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Strona 800' })).not.toBeInTheDocument();
  });

  it('błąd API pokazuje jego komunikat; błąd sieci - komunikat o połączeniu', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ message: 'Brak uprawnień do tego zasobu' }) });
    const { unmount } = renderInbox();
    expect(await screen.findByRole('alert')).toHaveTextContent('Brak uprawnień do tego zasobu');
    unmount();

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    renderInbox();
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się połączyć z serwerem');
  });

  it('źródło i okres z list: zmiana adresu i powrót na stronę 1; „Wyczyść filtry” przywraca domyślne', async () => {
    renderInbox('/reports?strona=4&sort=zgloszono');
    await screen.findAllByTestId('report-row');
    fireEvent.change(screen.getByLabelText('Źródło'), { target: { value: 'WEB' } });
    expect(window.location.search).toBe('?zrodlo=panel&sort=zgloszono');
    await flush();
    fireEvent.change(screen.getByLabelText('Okres'), { target: { value: '365' } });
    expect(window.location.search).toBe('?zrodlo=panel&okres=365&sort=zgloszono');
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'Wyczyść filtry' }));
    expect(window.location.search).toBe(''); // razem z filtrami wraca domyślna kolejność (D-355: do weryfikacji na górze)
  });

  it('sortowanie z nagłówków: Zgłoszono malejąco ↔ rosnąco, Status rosnąco ↔ malejąco', async () => {
    renderInbox();
    await screen.findAllByTestId('report-row');
    fireEvent.click(screen.getByRole('button', { name: 'Zgłoszono' }));
    expect(window.location.search).toBe('?sort=zgloszono');
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Status' }));
    expect(window.location.search).toBe('?sort=status');
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Status' }));
    expect(window.location.search).toBe('?sort=-status');
  });

  it('pusty wynik z filtrami: „Nic nie pasuje do filtrów” i „Wyczyść filtry”; liczba wyników w aria-live', async () => {
    fetchMock.mockResolvedValue(ok(inbox([], { total: 0 })));
    renderInbox('/reports?q=zzz');
    expect(await screen.findByText('Nic nie pasuje do filtrów')).toBeInTheDocument();
    expect(screen.getByText('0 z 7 zgłoszeń')).toHaveAttribute('aria-live', 'polite');
    const buttons = screen.getAllByRole('button', { name: 'Wyczyść filtry' });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(window.location.search).toBe('');
  });

  it('organizacja bez żadnego zgłoszenia: „Nikt jeszcze nie zgłosił…” z opisem, jak pracownicy zgłaszają', async () => {
    fetchMock.mockResolvedValue(ok(inbox([], { total: 0, hasAny: false, counts: { NEW: 0, IN_REVIEW: 0, THREAT: 0, SAFE: 0 } })));
    renderInbox();
    expect(await screen.findByText('Nikt jeszcze nie zgłosił podejrzanej wiadomości')).toBeInTheDocument();
    expect(screen.getByText(/„Zgłoś phishing” w Outlooku/)).toBeInTheDocument();
  });

  it('tylko domyślny okres bez wyników, a zgłoszenia są: „Pokaż cały okres”', async () => {
    fetchMock.mockResolvedValue(ok(inbox([], { total: 0, counts: { NEW: 0, IN_REVIEW: 0, THREAT: 0, SAFE: 0 } })));
    renderInbox();
    fireEvent.click(await screen.findByRole('button', { name: 'Pokaż cały okres' }));
    expect(window.location.search).toBe('?okres=wszystko');
  });

  it('błąd: komunikat i „Spróbuj ponownie” ładuje jeszcze raz', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    renderInbox();
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się pobrać zgłoszeń.');
    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }));
    expect(await screen.findAllByTestId('report-row')).toHaveLength(2);
  });

  it('ładowanie: szkielet wierszy, zakładki z „–” zamiast liczb (bez skoku układu) i karty z kreską (nie zero)', async () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    renderInbox();
    expect(screen.getByText('Wczytywanie zgłoszeń…')).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Filtr statusu' })).getAllByText('(–)')).toHaveLength(5);
    const cards = within(screen.getByRole('region', { name: 'Podsumowanie zgłoszeń' }));
    expect(cards.getAllByText('brak danych')).toHaveLength(4);
  });

  it('D-355: nagłówek bez ścieżki (podtytuł, fioletowe „Eksportuj raport”) i karty z liczników okresu', async () => {
    renderInbox();
    await screen.findAllByTestId('report-row');
    expect(screen.queryByRole('navigation', { name: 'Ścieżka nawigacji' })).toBeNull();
    expect(screen.getByText('Analiza podejrzanych wiadomości zgłoszonych przez pracowników')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Zgłoś podejrzany mail' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Eksportuj raport' }).className).toContain('bg-accent-solid');

    // Liczniki: NEW 2, IN_REVIEW 1, THREAT 2, SAFE 2 (7 w okresie).
    const all = screen.getByRole('group', { name: 'Wszystkie zgłoszenia' });
    expect(all).toHaveTextContent('7');
    expect(all).toHaveTextContent('Ostatnie 90 dni');
    const pending = screen.getByRole('group', { name: 'Do weryfikacji' });
    expect(pending).toHaveTextContent('3');
    expect(pending).toHaveTextContent('Wymaga uwagi');
    // Udział w okresie: 2 z 7 = 29%.
    expect(within(screen.getByRole('group', { name: 'Zagrożenie' })).getByText('29%')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Bezpieczne' })).getByText('29%')).toBeInTheDocument();
  });

  it('D-338: klik w aktywne „Wszystkie” nic nie robi (adres, strona i historia bez zmian)', async () => {
    renderInbox('/reports?strona=3');
    await screen.findAllByTestId('report-row');
    const calls = fetchMock.mock.calls.length;
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Filtr statusu' })).getByRole('button', { name: /Wszystkie/ }));
    await flush();
    expect(window.location.search).toBe('?strona=3');
    expect(pushMock).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls.length).toBe(calls);
  });

  it('D-338: karty bez pigułek przy zerach; inny okres zmienia podpis; błąd API = kreski', async () => {
    fetchMock.mockResolvedValue(ok(inbox([], { total: 0, counts: { NEW: 0, IN_REVIEW: 0, THREAT: 0, SAFE: 0 } })));
    renderInbox('/reports?okres=30');
    await screen.findByText('Nic nie pasuje do filtrów');
    expect(screen.getByRole('group', { name: 'Wszystkie zgłoszenia' })).toHaveTextContent('Ostatnie 30 dni');
    expect(screen.getByRole('group', { name: 'Do weryfikacji' })).not.toHaveTextContent('Wymaga uwagi');
    expect(screen.getByRole('group', { name: 'Zagrożenie' })).not.toHaveTextContent('%');

    cleanup();
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({ message: 'Błąd serwera.' }) });
    renderInbox();
    await screen.findByRole('alert');
    expect(within(screen.getByRole('region', { name: 'Podsumowanie zgłoszeń' })).getAllByText('brak danych')).toHaveLength(4);
  });

  it('menu „•••”: zmiana statusu tym samym API co szczegóły, potem lista od nowa; błąd API widać nad listą', async () => {
    renderInbox();
    const [row] = await screen.findAllByTestId('report-row');
    fireEvent.click(within(row).getByRole('button', { name: /^Akcje: / }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Otwórz zgłoszenie',
      'Oznacz: W analizie',
      'Oznacz: Zagrożenie',
      'Oznacz: Bezpieczne',
    ]);
    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(ok({ status: 'THREAT', events: [] })).mockResolvedValue(ok(inbox([item()])));
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Oznacz: Zagrożenie' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/threat-reports/inbox/r1/status');
    expect(init).toMatchObject({ method: 'POST', body: JSON.stringify({ status: 'THREAT' }) });
    expect(String(fetchMock.mock.calls[1][0])).toContain('/api/threat-reports/inbox?');
    const notice = await screen.findByText('Oznaczono: Zagrożenie');
    await waitFor(() => expect(notice).toHaveFocus()); // wiersz mógł zniknąć z listy - fokus nie spada na <body>

    fetchMock.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ message: 'Status zmienił się w międzyczasie' }) }).mockResolvedValue(ok(inbox([item()])));
    const [again] = await screen.findAllByTestId('report-row');
    fireEvent.click(within(again).getByRole('button', { name: /^Akcje: / }));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Oznacz: Bezpieczne' }));
    expect(await screen.findByText('Status zmienił się w międzyczasie')).toHaveAttribute('role', 'alert');
    expect(screen.queryByText('Oznaczono: Zagrożenie')).not.toBeInTheDocument();

    // Zmiana listy (filtr) zdejmuje komunikat, który dotyczył innego widoku.
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Filtr statusu' })).getByRole('button', { name: /Nowe/ }));
    expect(screen.queryByText('Status zmienił się w międzyczasie')).not.toBeInTheDocument();
  });

  it('menu „•••”: bez bieżącego statusu i bez „Nowe”; „Otwórz zgłoszenie” nawiguje routerem', async () => {
    renderInbox();
    const rows = await screen.findAllByTestId('report-row');
    fireEvent.click(within(rows[1]).getByRole('button', { name: /^Akcje: / })); // r2: THREAT
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Otwórz zgłoszenie', 'Oznacz: W analizie', 'Oznacz: Bezpieczne']);
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Otwórz zgłoszenie' }));
    expect(routerPush).toHaveBeenCalledWith('/reports/r2');
  });

  it('menu „•••” w trakcie zapisu: pozycje aria-disabled, drugi klik nie wysyła drugiego POST; błąd sieci w role=alert', async () => {
    renderInbox();
    const [row] = await screen.findAllByTestId('report-row');
    let finish: (value: unknown) => void = () => undefined;
    fetchMock.mockClear();
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    fireEvent.click(within(row).getByRole('button', { name: /^Akcje: / }));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Oznacz: W analizie' }));
    await flush();
    fireEvent.click(within(row).getByRole('button', { name: /^Akcje: / }));
    const busy = within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Oznacz: Bezpieczne' });
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(busy);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Klik w nieaktywną pozycję zostawia menu otwarte - zamykamy je Escape przed kolejnym otwarciem.
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await act(async () => finish(ok({ status: 'IN_REVIEW', events: [] })));

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const [again] = await screen.findAllByTestId('report-row');
    fireEvent.click(within(again).getByRole('button', { name: /^Akcje: / }));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Oznacz: Bezpieczne' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się połączyć z serwerem');
  });

  it('stronicowanie: numery stron, aktywna z aria-current, następna strona w adresie', async () => {
    fetchMock.mockResolvedValue(ok(inbox([item()], { total: 120, pageSize: 25 })));
    renderInbox();
    await screen.findAllByTestId('report-row');
    expect(screen.getByRole('button', { name: 'Strona 1' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Poprzednia strona' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Następna strona' }));
    expect(window.location.search).toBe('?strona=2');
  });

  it('treść z cudzych maili tylko jako tekst: bez znaków sterujących i wymuszeń kierunku, bez HTML, temat usunięty po 90 dniach', async () => {
    fetchMock.mockResolvedValue(
      ok(inbox([item({ subject: '<img src=x onerror=alert(1)>‮gnp.exe\u0007', senderText: 'zly‮@x.example' }), item({ id: 'r2', subject: null, senderText: null })])),
    );
    const { container } = renderInbox();
    const rows = await screen.findAllByTestId('report-row');
    expect(rows[0]).toHaveTextContent('<img src=x onerror=alert(1)> gnp.exe');
    expect(container.querySelector('img')).toBeNull();
    expect(rows[0].textContent).not.toMatch(/[‮\u0007]/);
    expect(within(rows[1]).getByRole('link', { name: '(treść usunięta po 90 dniach)' })).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent('domena: obcadomena.example');
  });

  it('D-314: jedna ramka - status, szukanie, źródło i okres w pasku nad tabelą, licznik w stopce; pigułki statusów w kolorach stanu', async () => {
    renderInbox();
    const table = await screen.findByRole('table', { name: 'Zgłoszenia podejrzanych wiadomości' });
    const frame = table.parentElement as HTMLElement;
    expect(within(frame).getByRole('navigation', { name: 'Filtr statusu' })).toBeInTheDocument();
    expect(within(frame).getByRole('searchbox', { name: 'Szukaj po temacie lub nadawcy' })).toBeInTheDocument();
    expect(within(frame).getByRole('combobox', { name: 'Źródło' })).toBeInTheDocument();
    expect(within(frame).getByRole('combobox', { name: 'Okres' })).toHaveValue('90');
    expect(within(frame).getByText('Wyświetlono 1–2 z 2 zgłoszeń')).toBeInTheDocument();
    const [first, second] = screen.getAllByTestId('report-row');
    expect(within(first).getByText('Nowe').className).toMatch(/accent/);
    expect(within(second).getByText('Zagrożenie').className).toMatch(/danger/);
  });

  it('błąd API: komunikat w ramce pod paskiem - filtry zostają, pole szukania nie traci fokusu; ponowienie wczytuje listę', async () => {
    renderInbox();
    await screen.findAllByTestId('report-row');
    const search = screen.getByRole('searchbox');
    search.focus();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ message: 'Błąd serwera.' }) });
    fireEvent.change(search, { target: { value: 'awaria' } });
    expect(await screen.findByRole('alert', {}, { timeout: 2000 })).toHaveTextContent('Błąd serwera.');
    expect(screen.getByRole('navigation', { name: 'Filtr statusu' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Źródło' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toBe(search);
    expect(document.activeElement).toBe(search);
    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }));
    expect(await screen.findAllByTestId('report-row')).toHaveLength(2);
  });

  it('pole szukania nie traci fokusu, gdy wynik robi się pusty (pusty stan pod tym samym paskiem)', async () => {
    renderInbox();
    await screen.findAllByTestId('report-row');
    const search = screen.getByRole('searchbox');
    search.focus();
    fetchMock.mockResolvedValue(ok(inbox([], { total: 0 })));
    fireEvent.change(search, { target: { value: 'brak' } });
    expect(await screen.findByRole('heading', { name: 'Nic nie pasuje do filtrów' }, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toBe(search);
    expect(document.activeElement).toBe(search);
  });
});
