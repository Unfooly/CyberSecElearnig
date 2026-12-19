import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import CampaignsList, { inFilter } from './CampaignsList';
import { campaignsSearch, draftHref, MAX_CAMPAIGN_QUERY_LENGTH, parseCampaignsState } from './campaigns-url';
import type { Campaign, CampaignDraftListItem, CampaignListResult } from '@/lib/phishing-types';

// Jak w AdminInbox.test: stan w adresie, ponowny render po pushState przychodzi asynchronicznie (mikrozadanie), jak w Next 14.2.
let rerenderApp: () => void = () => undefined;
const originalPush = window.history.pushState.bind(window.history);
const originalReplace = window.history.replaceState.bind(window.history);
const routerPush = vi.fn();
const routerRefresh = vi.fn();
const downloadCsv = vi.fn();
vi.mock('@/lib/csv', async (original) => ({ ...(await original<typeof import('@/lib/csv')>()), downloadCsv: (...args: unknown[]) => downloadCsv(...args) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
  usePathname: () => '/dashboard/phishing/campaigns',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
const flush = () => act(async () => undefined);

const results = (over: Partial<CampaignListResult> = {}): CampaignListResult => ({
  minGroupSize: 3,
  dataAsOf: '2026-12-10T12:00:00.000Z',
  insufficientData: false,
  delivered: 40,
  clicked: 7,
  submitted: 3,
  reported: 13,
  clickRate: 17.5,
  reportRate: 32.5,
  ...over,
});
const hidden = () => results({ insufficientData: true, delivered: null, clicked: null, submitted: null, reported: null, clickRate: null, reportRate: null });

const campaign = (over: Partial<Campaign> = {}): Campaign => ({
  id: 'c1',
  name: 'Reset hasła do poczty – test jesienny',
  status: 'COMPLETED',
  audienceType: 'ALL',
  templateName: 'Reset hasła do poczty firmowej',
  subject: 'Twoje hasło wygasa',
  senderName: 'Dział IT',
  senderAddress: 'it@symulacje.example.test',
  windowStart: '2026-11-16T08:00:00.000Z',
  windowEnd: '2026-11-19T16:00:00.000Z',
  createdAt: '2026-11-15T08:00:00.000Z',
  cancelledAt: null,
  completedAt: '2026-11-19T16:00:00.000Z',
  createdByEmail: 'admin@firma.pl',
  counts: { total: 40, pending: 0, sent: 40, failed: 0, uncertain: 0 },
  failures: [],
  results: results(),
  ...over,
});

const list = [
  campaign(),
  campaign({ id: 'c2', name: 'Faktura - zimowa', status: 'RUNNING', counts: { total: 30, pending: 18, sent: 12, failed: 0, uncertain: 0 }, results: results({ delivered: 12, clicked: 2, submitted: 0, reported: 1 }) }),
  campaign({ id: 'c3', name: 'Paczka - styczeń', status: 'SCHEDULED', windowStart: '2027-01-12T08:00:00.000Z', windowEnd: '2027-01-12T09:00:00.000Z', counts: { total: 20, pending: 20, sent: 0, failed: 0, uncertain: 0 }, results: hidden() }),
  campaign({ id: 'c4', name: 'testowa', windowStart: '2026-12-09T12:32:00.000Z', windowEnd: '2026-12-09T12:47:00.000Z', counts: { total: 2, pending: 0, sent: 0, failed: 2, uncertain: 0 }, results: hidden() }),
];

function renderList(campaigns: Campaign[] = list, url = '/dashboard/phishing/campaigns') {
  originalReplace(null, '', url);
  const view = render(<CampaignsList campaigns={campaigns} timezone="Europe/Warsaw" />);
  rerenderApp = () => view.rerender(<CampaignsList campaigns={campaigns} timezone="Europe/Warsaw" />);
  return view;
}

beforeEach(() => {
  routerPush.mockReset();
  routerRefresh.mockReset();
  downloadCsv.mockReset();
  window.history.pushState = vi.fn((data: unknown, unused: string, url?: string | URL | null) => {
    originalPush(data, unused, url);
    void Promise.resolve().then(() => act(() => rerenderApp()));
  });
});
afterEach(() => {
  window.history.pushState = originalPush;
});

const table = () => screen.getByRole('table', { name: 'Kampanie phishingowe' });
const rows = () => within(table()).getAllByTestId('campaign-row');
const rowNames = () => rows().map((row) => within(row).getAllByRole('link')[0].textContent);
const byName = (name: string) => rows().find((row) => within(row).getAllByRole('link')[0].textContent === name) as HTMLElement;
/** Komórki wiersza: Kampania, Odbiorcy, Okno, Kliknęło, Podało dane, Zgłosiło, Status, akcje. */
const cells = (row: HTMLElement) => within(row).getAllByRole('cell').slice(1); // bez pola wyboru (D-353)
const headers = () => within(table()).getAllByRole('columnheader').slice(1);
/** Zakładka statusu w pasku nad listą (D-333; dawniej przełącznik w nagłówku). */
const segment = (label: RegExp) => within(screen.getByRole('navigation', { name: 'Status kampanii' })).getByRole('button', { name: label });

describe('Lista kampanii (D-293, wygląd D-302, układ D-333)', () => {
  it('nagłówek: tytuł, podtytuł (bez ścieżki nawigacji, D-353) i jedyne „Nowa kampania”; zakładki statusu z licznikami w ramce listy; kolumny jak w makiecie', () => {
    renderList();
    expect(screen.getByRole('heading', { level: 1, name: 'Kampanie' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Ścieżka nawigacji' })).toBeNull();
    expect(screen.getByText('Planowanie symulacji phishingu, analiza kliknięć i zgłaszalności zagrożeń')).toBeInTheDocument();
    expect(segment(/^Wszystkie\s*\(4\)$/)).toHaveAttribute('aria-pressed', 'true');
    expect(segment(/^Trwające\s*\(1\)$/)).toHaveAttribute('aria-pressed', 'false');
    expect(segment(/^Zaplanowane\s*\(1\)$/)).toBeInTheDocument();
    // „testowa” (zakończona, nic nie wysłano) liczy się tylko w „Nie wysłano”, nie w „Zakończonych” (D-333).
    expect(segment(/^Zakończone\s*\(1\)$/)).toBeInTheDocument();
    expect(segment(/^Nie wysłano\s*\(1\)$/)).toBeInTheDocument();
    // Zakładki w ramce listy, nad tabelą.
    const frame = table().parentElement as HTMLElement;
    expect(frame).toContainElement(screen.getByRole('navigation', { name: 'Status kampanii' }));
    // „Szablony” są w menu bocznym - bez drugiego odnośnika w nagłówku (D-313).
    expect(screen.queryByRole('link', { name: 'Szablony' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nowa kampania' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/new');
    expect(headers().map((header) => header.textContent)).toEqual([
      'Kampania',
      'Odbiorcy',
      'Okno wysyłki',
      'Kliknęło',
      'Podało dane',
      'Zgłosiło',
      'Status',
      'Akcje',
    ]);
    // Bez kafelków i bez paska wyniku (makieta „kampanie”).
    expect(screen.queryByTestId('last-campaign')).toBeNull();
  });

  it('zakładka statusu filtruje (aria-pressed, adres), „Wszystkie” zdejmuje filtr; stan z adresu', async () => {
    const { unmount } = renderList();
    fireEvent.click(segment(/Zakończone/));
    await flush();
    expect(window.location.search).toBe('?status=zakonczone');
    expect(segment(/Zakończone/)).toHaveAttribute('aria-pressed', 'true');
    expect(rowNames()).toEqual(['Reset hasła do poczty – test jesienny']);
    fireEvent.click(segment(/Nie wysłano/));
    await flush();
    expect(window.location.search).toBe('?status=nie-wyslano');
    expect(rowNames()).toEqual(['testowa']);
    fireEvent.click(segment(/Wszystkie/));
    await flush();
    expect(window.location.search).toBe('');
    expect(rowNames()).toHaveLength(4);
    unmount();

    renderList(list, '/dashboard/phishing/campaigns?status=trwajace');
    expect(rowNames()).toEqual(['Faktura - zimowa']);
  });

  it('?status=nie-wyslano z adresu: tylko zakończone bez wysyłki; zapis i odczyt stanu', () => {
    renderList(list, '/dashboard/phishing/campaigns?status=nie-wyslano');
    expect(rowNames()).toEqual(['testowa']);
    expect(segment(/Nie wysłano/)).toHaveAttribute('aria-pressed', 'true');
    const state = parseCampaignsState(new URLSearchParams('status=nie-wyslano'));
    expect(state.status).toBe('NOT_SENT');
    expect(campaignsSearch(state)).toBe('?status=nie-wyslano');
  });

  it('inFilter: niepewne wysyłki to nie „Nie wysłano”; anulowana bez wysyłki ma własną pigułkę, nie „Nie wysłano”', () => {
    const uncertain = campaign({ counts: { total: 10, pending: 0, sent: 0, failed: 0, uncertain: 2 } });
    expect(inFilter(uncertain, 'NOT_SENT')).toBe(false);
    expect(inFilter(uncertain, 'COMPLETED')).toBe(true);
    const cancelled = campaign({ status: 'CANCELLED', counts: { total: 10, pending: 0, sent: 0, failed: 0, uncertain: 0 } });
    expect(inFilter(cancelled, 'NOT_SENT')).toBe(false);
    expect(inFilter(cancelled, 'COMPLETED')).toBe(false);
  });

  it('liczby nad listą (D-333): liczba kampanii, wskaźniki z sum pokazanych wyników, pigułki tylko przy wartości > 0', () => {
    renderList();
    // Pokazane wyniki: Reset (40 dostarczonych: 7/3/13) i Faktura (12: 2/0/1) - ukryte progiem nie liczą się.
    expect(screen.getByRole('group', { name: 'Kampanie' })).toHaveTextContent('41 trwająca · 1 zaplanowana · 1 zakończona · 1 inna');
    expect(screen.getByRole('group', { name: 'Wskaźnik kliknięć' })).toHaveTextContent('17%9 kliknięć9 z 52 dostarczonych');
    expect(screen.getByRole('group', { name: 'Podanie danych' })).toHaveTextContent('6%3 podaniaRyzyko przejęcia kont');
    expect(screen.getByRole('group', { name: 'Wskaźnik zgłoszeń' })).toHaveTextContent('27%14 zgłoszeńZgłoszone symulacje');
  });

  it('karty bez pokazanych wyników: kreska „brak danych” zamiast procentu, bez pigułek', () => {
    renderList([list[2], list[3]]);
    for (const name of ['Wskaźnik kliknięć', 'Podanie danych', 'Wskaźnik zgłoszeń']) {
      expect(screen.getByRole('group', { name })).toHaveTextContent('brak danychBrak wyników do policzenia');
    }
    expect(screen.queryByText(/^\d+ (poda|zgłosze|klikni)/)).toBeNull();
  });

  it('wynik zakończonej: sumy z procentem dostarczonych, odbiorcy, okno; wiersz prowadzi do szczegółów; status Zakończona', () => {
    renderList();
    const row = byName('Reset hasła do poczty – test jesienny');
    expect(cells(row).slice(1, 7).map((cell) => cell.textContent)).toEqual(['40', '16–19 lis 2026', '7 (18%)', '3 (8%)', '13 (33%)', 'Zakończona']);
    // Wartości > 0 w kolorze stanu (D-353): kliknęło pomarańcz, podało dane czerwień, zgłosiło zieleń.
    expect(cells(row)[3].firstElementChild).toHaveClass('text-warning-ink');
    expect(cells(row)[4].firstElementChild).toHaveClass('text-danger-ink');
    expect(cells(row)[5].firstElementChild).toHaveClass('text-success-ink');
    // Zero podanych danych - bez czerwieni.
    expect(cells(byName('Faktura - zimowa'))[4].firstElementChild).toHaveClass('text-muted');
    expect(within(row).getByRole('link', { name: 'Reset hasła do poczty – test jesienny' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/c1');
    expect(row).toHaveTextContent('Reset hasła do poczty firmowej');
  });

  it('zakończona z 0 wysłanych: „Nie wysłano” i „–” z powodem; trwająca: liczby; zaplanowana: „–” (jeszcze się nie zaczęła)', () => {
    renderList();
    const unsent = byName('testowa');
    expect(within(unsent).getByText('Nie wysłano')).toBeInTheDocument();
    const dash = cells(unsent)[3];
    expect(dash).toHaveTextContent('Nie wysłano żadnej wiadomości'); // sr-only dla czytnika
    expect(within(dash).getByTitle('Nie wysłano żadnej wiadomości')).toBeInTheDocument();
    expect(cells(byName('Faktura - zimowa'))[3]).toHaveTextContent('2');
    expect(cells(byName('Faktura - zimowa'))[6]).toHaveTextContent('W trakcie');
    expect(within(cells(byName('Paczka - styczeń'))[3]).getByTitle('Kampania jeszcze się nie zaczęła')).toBeInTheDocument();
  });

  it('wynik poniżej progu: „–” z powodem (mało odbiorców, mało dostarczonych, migawka sprzed godziny, trwająca bez wysyłki)', () => {
    renderList([
      campaign({ id: 'a', name: 'Dwie osoby', counts: { total: 2, pending: 0, sent: 2, failed: 0, uncertain: 0 }, results: hidden() }),
      campaign({ id: 'b', name: 'Dwie dostarczone', counts: { total: 10, pending: 0, sent: 2, failed: 8, uncertain: 0 }, results: hidden() }),
      campaign({ id: 'c', name: 'Świeża', counts: { total: 10, pending: 0, sent: 10, failed: 0, uncertain: 0 }, results: hidden() }),
      campaign({ id: 'd', name: 'Dopiero ruszyła', status: 'RUNNING', counts: { total: 12, pending: 12, sent: 0, failed: 0, uncertain: 0 }, results: hidden() }),
      campaign({ id: 'e', name: 'Anulowana od razu', status: 'CANCELLED', counts: { total: 12, pending: 0, sent: 0, failed: 0, uncertain: 0 }, results: hidden() }),
    ]);
    const reason = (name: string) => within(cells(byName(name))[4]).getByTitle(/./).getAttribute('title');
    expect(reason('Dwie osoby')).toBe('Wynik ukryty: mniej niż 3 odbiorców');
    expect(reason('Dwie dostarczone')).toBe('Wynik ukryty: dostarczono mniej niż 3 wiadomości');
    expect(reason('Świeża')).toBe('Wynik pojawi się w ciągu godziny');
    expect(reason('Dopiero ruszyła')).toBe('Wynik pojawi się, gdy wiadomość dostaną co najmniej 3 osoby');
    expect(reason('Anulowana od razu')).toBe('Nie wysłano żadnej wiadomości');
    // Anulowana zostaje „Anulowana” - „Nie wysłano” tylko dla zakończonych.
    expect(within(byName('Anulowana od razu')).getByText('Anulowana')).toBeInTheDocument();
  });

  it('sortowanie z nagłówków (adres, aria-sort): liczby malejąco z ukrytymi na końcu, nazwa, status', async () => {
    renderList();
    fireEvent.click(within(table()).getByRole('button', { name: 'Kliknęło' }));
    await flush();
    expect(window.location.search).toBe('?sort=clicked');
    fireEvent.click(within(table()).getByRole('button', { name: 'Kliknęło' }));
    await flush();
    expect(window.location.search).toBe('?sort=-clicked');
    expect(headers()[3]).toHaveAttribute('aria-sort', 'descending');
    expect(rowNames()).toEqual(['Reset hasła do poczty – test jesienny', 'Faktura - zimowa', 'Paczka - styczeń', 'testowa']);

    fireEvent.click(within(table()).getByRole('button', { name: 'Kampania' }));
    await flush();
    expect(rowNames()).toEqual(['Faktura - zimowa', 'Paczka - styczeń', 'Reset hasła do poczty – test jesienny', 'testowa']);

    fireEvent.click(within(table()).getByRole('button', { name: 'Status' }));
    await flush();
    expect(rowNames()[0]).toBe('Faktura - zimowa'); // trwające pierwsze
  });

  it('sortowanie rosnące po liczbie: ukryte wyniki na początku (wszystkie z tym samym kluczem - kolejność z API)', () => {
    renderList(list, '/dashboard/phishing/campaigns?sort=reported');
    expect(rowNames()).toEqual(['Paczka - styczeń', 'testowa', 'Faktura - zimowa', 'Reset hasła do poczty – test jesienny']);
  });

  it('telefon: podpis z wynikiem tylko, gdy wynik jest pokazany - przy ukrytym sam powód, bez liczb', () => {
    renderList();
    expect(within(byName('Reset hasła do poczty – test jesienny')).getByTestId('phone-result')).toHaveTextContent('7 kliknęło · 13 zgłosiło');
    for (const name of ['testowa', 'Paczka - styczeń']) {
      const line = within(byName(name)).getByTestId('phone-result');
      expect(line).not.toHaveTextContent(/kliknęło|zgłosiło|\d/);
    }
    expect(within(byName('testowa')).getByTestId('phone-result')).toHaveTextContent('Nic nie wysłano');
    expect(within(byName('Paczka - styczeń')).getByTestId('phone-result')).toHaveTextContent('Jeszcze się nie zaczęła');
  });

  it('wiadomości niepewne (timeout dostawcy): nie „Nie wysłano”, tylko zwykły powód ukrycia', () => {
    renderList([campaign({ id: 'u', name: 'Niepewna', counts: { total: 10, pending: 0, sent: 0, failed: 0, uncertain: 10 }, results: hidden() })]);
    expect(within(byName('Niepewna')).queryByText('Nie wysłano')).toBeNull();
    expect(cells(byName('Niepewna'))[6]).toHaveTextContent('Zakończona');
    expect(within(cells(byName('Niepewna'))[3]).getByTitle(/./).getAttribute('title')).toBe('Wynik ukryty: dostarczono mniej niż 3 wiadomości');
  });

  it('liczba wyników ogłaszana czytnikowi ekranu po filtrze; ?ile=50 z adresu dalej działa', async () => {
    renderList();
    fireEvent.click(segment(/Zakończone/));
    await flush();
    expect(screen.getByRole('status')).toHaveTextContent('1 z 4 kampanii');
    const many = Array.from({ length: 30 }, (_, index) => campaign({ id: `k${index}`, name: `Kampania ${index + 1}` }));
    renderList(many, '/dashboard/phishing/campaigns?ile=50');
    expect(within(screen.getAllByRole('table', { name: 'Kampanie phishingowe' }).at(-1) as HTMLElement).getAllByTestId('campaign-row')).toHaveLength(30);
  });

  it('nieznany klucz sortowania w adresie: kolejność z API, bez aria-sort', () => {
    renderList(list, '/dashboard/phishing/campaigns?sort=haslo');
    expect(rowNames()).toEqual(list.map((item) => item.name));
    for (const header of within(table()).getAllByRole('columnheader')) expect(header.getAttribute('aria-sort') ?? 'none').toBe('none');
  });

  it('menu „•••”: Otwórz kampanię nawiguje routerem', () => {
    renderList();
    fireEvent.click(within(byName('testowa')).getByRole('button', { name: 'Akcje: testowa' }));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Otwórz kampanię' }));
    expect(routerPush).toHaveBeenCalledWith('/dashboard/phishing/campaigns/c4');
  });

  it('„Test” = mniej odbiorców niż próg; „Ukryj testowe” chowa je, zmienia liczniki zakładek i adres (D-353)', async () => {
    renderList();
    expect(within(byName('testowa')).getByText('Test')).toBeInTheDocument();
    expect(within(byName('Paczka - styczeń')).queryByText('Test')).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ukryj testowe' }));
    await flush();
    expect(window.location.search).toBe('?testowe=ukryj');
    expect(rowNames()).not.toContain('testowa');
    expect(segment(/^Wszystkie\s*\(3\)$/)).toBeInTheDocument();
    expect(segment(/^Nie wysłano\s*\(0\)$/)).toBeInTheDocument();
    // Karty liczą dalej wszystkie kampanie organizacji.
    expect(screen.getByRole('group', { name: 'Kampanie' })).toHaveTextContent(/4/);

    // Pusta zakładka z ukrytymi testowymi: „Pokaż wszystkie” zdejmuje oba filtry.
    fireEvent.click(segment(/Nie wysłano/));
    await flush();
    expect(screen.getByRole('heading', { level: 2, name: 'Brak kampanii pasujących do filtrów' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż wszystkie' }));
    await flush();
    expect(window.location.search).toBe('');
    expect(rowNames()).toHaveLength(4);
  });

  it('zaznaczone kampanie: pasek, CSV z tym, co widać (ukryty wynik pusty), zmiana filtra czyści zaznaczenie', async () => {
    renderList();
    expect(screen.queryByRole('group', { name: 'Zaznaczone kampanie' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Zaznacz: testowa' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Zaznacz: Reset hasła do poczty – test jesienny' }));
    const bar = screen.getByRole('group', { name: 'Zaznaczone kampanie' });
    expect(bar).toHaveTextContent('Zaznaczono: 2 kampanie');
    fireEvent.click(within(bar).getByRole('button', { name: 'Pobierz CSV' }));
    const [filename, csv] = downloadCsv.mock.calls[0] as [string, string];
    expect(filename).toMatch(/^kampanie-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatch(/Zakończona,40,7,3,13$/);
    expect(lines[2]).toMatch(/^testowa,.*,2,.*Nie wysłano,,,,$/);

    fireEvent.click(segment(/Zakończone/));
    await flush();
    expect(screen.queryByRole('group', { name: 'Zaznaczone kampanie' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Zaznacz: Reset hasła do poczty – test jesienny' })).not.toBeChecked();
  });

  it('CSV: wynik ukryty progiem zostaje pusty, nawet gdyby API przysłało liczby', () => {
    renderList([campaign({ name: 'Mała', counts: { total: 2, pending: 0, sent: 2, failed: 0, uncertain: 0 }, results: results({ insufficientData: true, delivered: 2, clicked: 1, submitted: 1, reported: 1 }) })]);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Zaznacz: Mała' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pobierz CSV' }));
    const csv = downloadCsv.mock.calls[0][1] as string;
    expect(csv.trim().split('\r\n')[1]).toMatch(/Zakończona,,,,$/);
  });

  it('akcja wiersza: „Raport” przy wynikach, „Szczegóły” przy zaplanowanej i niewysłanej', () => {
    renderList();
    expect(within(byName('Faktura - zimowa')).getByRole('link', { name: 'Raport: Faktura - zimowa' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/c2');
    expect(within(byName('Paczka - styczeń')).getByRole('link', { name: 'Szczegóły: Paczka - styczeń' })).toBeInTheDocument();
    expect(within(byName('testowa')).getByRole('link', { name: 'Szczegóły: testowa' })).toBeInTheDocument();
  });

  it('anulowanie z menu tylko dla aktywnej, po potwierdzeniu; błąd API w oknie, sukces odświeża listę', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Kampania jest już zakończona lub anulowana.' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
    try {
      renderList();
      fireEvent.click(screen.getByRole('button', { name: 'Akcje: testowa' }));
      expect(screen.queryByRole('menuitem', { name: 'Anuluj kampanię' })).toBeNull();
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

      fireEvent.click(screen.getByRole('button', { name: 'Akcje: Paczka - styczeń' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Anuluj kampanię' }));
      const dialog = screen.getByRole('dialog', { name: 'Anulować kampanię?' });
      expect(dialog).toHaveTextContent('Paczka - styczeń');
      expect(fetchMock).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Tak, anuluj kampanię' }));
      expect(await within(dialog).findByRole('alert')).toHaveTextContent('Kampania jest już zakończona lub anulowana.');
      expect(routerRefresh).not.toHaveBeenCalled();

      fireEvent.click(within(dialog).getByRole('button', { name: 'Tak, anuluj kampanię' }));
      expect(await screen.findByText('Kampania anulowana.')).toHaveAttribute('role', 'status');
      expect(fetchMock).toHaveBeenLastCalledWith('/api/phishing/campaigns/c3/cancel', expect.objectContaining({ method: 'POST' }));
      expect(routerRefresh).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog')).toBeNull();
      // Fokus wraca na „•••” wiersza, nie na początek strony.
      expect(screen.getByRole('button', { name: 'Akcje: Paczka - styczeń' })).toHaveFocus();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('stronicowanie po stronie klienta: 25 na stronę, strona w adresie; strona spoza zakresu - ostatnia', async () => {
    const many = Array.from({ length: 30 }, (_, index) => campaign({ id: `k${index}`, name: `Kampania ${index + 1}` }));
    const { unmount } = renderList(many);
    expect(rowNames()).toHaveLength(25);
    fireEvent.click(screen.getByRole('button', { name: 'Strona 2' }));
    await flush();
    expect(window.location.search).toBe('?strona=2');
    expect(rowNames()).toEqual(['Kampania 26', 'Kampania 27', 'Kampania 28', 'Kampania 29', 'Kampania 30']);
    unmount();

    renderList(many, '/dashboard/phishing/campaigns?strona=99');
    expect(screen.getByRole('button', { name: 'Strona 2' })).toHaveAttribute('aria-current', 'page');
  });

  it('bez stronicowania przy jednej stronie', () => {
    renderList();
    expect(screen.queryByRole('navigation', { name: 'Strony listy kampanii' })).toBeNull();
  });

  it('D-314: szukanie i stronicowanie w ramce listy; stopka z licznikiem „Wyświetlono a–b z N kampanii”', async () => {
    const many = Array.from({ length: 30 }, (_, index) => campaign({ id: `k${index}`, name: `Kampania ${index + 1}` }));
    renderList(many);
    const frame = screen.getByRole('table', { name: 'Kampanie phishingowe' }).parentElement as HTMLElement;
    expect(within(frame).getByRole('searchbox', { name: 'Szukaj kampanii po nazwie albo szablonie' })).toBeInTheDocument();
    expect(within(frame).getByRole('navigation', { name: 'Strony listy kampanii' })).toBeInTheDocument();
    expect(within(frame).getByText('Wyświetlono 1–25 z 30 kampanii')).toBeInTheDocument();
    // Jedyny pełny fiolet: „Nowa kampania”.
    const solid = [...document.querySelectorAll('a, button')].filter((element) => /(^|\s)bg-accent-solid(\s|$)/.test(element.className));
    expect(solid.map((element) => element.textContent)).toEqual(['Nowa kampania']);
  });

  it('pole szukania nie traci fokusu, gdy wynik robi się pusty i wraca; spacja na końcu frazy zostaje', async () => {
    renderList();
    const search = screen.getByRole('searchbox');
    search.focus();
    fireEvent.change(search, { target: { value: 'nieistniejąca' } });
    await flush();
    expect(screen.getByRole('heading', { level: 2, name: 'Brak kampanii pasujących do filtrów' })).toBeInTheDocument();
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: 'faktura ' } });
    await flush();
    expect(rowNames()).toEqual(['Faktura - zimowa']);
    expect(document.activeElement).toBe(search);
    expect(search).toHaveValue('faktura ');
  });

  it('wstecz/dalej w przeglądarce: pole szukania idzie za adresem', async () => {
    renderList(list, '/dashboard/phishing/campaigns?q=zimowa');
    expect(screen.getByRole('searchbox')).toHaveValue('zimowa');
    originalReplace(null, '', '/dashboard/phishing/campaigns');
    act(() => rerenderApp());
    await flush();
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(rowNames()).toHaveLength(list.length);
  });

  it('stan w adresie: q przycięte przy zapisie, ucięte do 100 znaków przy odczycie, stała kolejność parametrów', () => {
    expect(parseCampaignsState(new URLSearchParams(`q=${'a'.repeat(150)}`)).query).toHaveLength(MAX_CAMPAIGN_QUERY_LENGTH);
    const state = parseCampaignsState(new URLSearchParams('strona=2&sort=name&q=x&status=trwajace'));
    expect(campaignsSearch(state)).toBe('?status=trwajace&q=x&sort=name&strona=2');
    expect(campaignsSearch({ ...state, query: '  faktura  ', page: 1 })).toBe('?status=trwajace&q=faktura&sort=name');
    expect(campaignsSearch({ ...state, status: null, sort: null, query: '   ', page: 1 })).toBe('');
  });

  it('szukanie w nazwie kampanii i szablonu (bez ogonków i wielkości liter), fraza w adresie, wynik od strony 1', async () => {
    renderList(list, '/dashboard/phishing/campaigns?strona=2');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ZIMOWA' } });
    await flush();
    expect(window.location.search).toBe('?q=ZIMOWA');
    expect(rowNames()).toEqual(['Faktura - zimowa']);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'poczty firmowej' } });
    await flush();
    expect(rowNames()).toHaveLength(list.length);
    expect(screen.getByText(`Wyświetlono 1–${list.length} z ${list.length} kampanii`)).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nieistniejąca' } });
    await flush();
    expect(screen.getByRole('heading', { level: 2, name: 'Brak kampanii pasujących do filtrów' })).toBeInTheDocument();
    // Pole szukania zostaje nad pustym wynikiem; „Pokaż wszystkie” czyści frazę.
    expect(screen.getByRole('searchbox')).toHaveValue('nieistniejąca');
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż wszystkie' }));
    await flush();
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(rowNames()).toHaveLength(list.length);
  });

  it('filtr bez wyników: komunikat i „Pokaż wszystkie”; pusta lista: zachęta do pierwszej kampanii', async () => {
    const { unmount } = renderList([list[0]], '/dashboard/phishing/campaigns?status=zaplanowane');
    expect(screen.getByRole('heading', { level: 2, name: 'Brak kampanii o tym statusie' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż wszystkie' }));
    await flush();
    expect(rowNames()).toHaveLength(1);
    unmount();

    renderList([]);
    expect(screen.getByRole('heading', { level: 2, name: /Nie masz jeszcze żadnej kampanii/ })).toBeInTheDocument();
    // Karty zostają (zera), wskaźniki z zachętą zamiast procentu.
    expect(screen.getByRole('group', { name: 'Kampanie' })).toHaveTextContent('0Brak kampanii');
    expect(screen.getByRole('group', { name: 'Wskaźnik kliknięć' })).toHaveTextContent('Wyniki pojawią się po pierwszej kampanii');
  });

  it('nazwy kampanii i szablonów jako tekst: bez znaków sterujących i wymuszeń kierunku, HTML nie jest interpretowany', () => {
    renderList([campaign({ name: 'Zła‮nazwa <img src=x onerror=alert(1)>', templateName: 'Szablon\u0007 <b>x</b>' })]);
    const row = rows()[0];
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('b')).toBeNull();
    expect(row.textContent).not.toMatch(/[\u0007‮]/);
    expect(row).toHaveTextContent('Zła nazwa <img src=x onerror=alert(1)>');
  });
});

describe('Zakładka „Szkice” (D-357)', () => {
  const draft = (over: Partial<CampaignDraftListItem> = {}): CampaignDraftListItem => ({
    id: 's1',
    name: 'Kampania wiosenna',
    templateId: 't1',
    templateName: 'Przesyłka kurierska',
    audienceType: 'DEPARTMENTS',
    departmentCount: 2,
    userCount: 0,
    windowStart: '2027-03-01T08:00:00.000Z',
    windowEnd: '2027-03-01T16:00:00.000Z',
    updatedAt: '2027-02-01T10:00:00.000Z',
    ...over,
  });
  const drafts = [draft(), draft({ id: 's2', name: '', templateId: null, templateName: null, audienceType: 'USERS', departmentCount: 0, userCount: 0, windowStart: null, windowEnd: null })];
  const fetchMock = vi.fn();

  function renderDrafts(items: CampaignDraftListItem[] = drafts, url = '/dashboard/phishing/campaigns?status=szkice', campaigns: Campaign[] = list) {
    originalReplace(null, '', url);
    const view = render(<CampaignsList campaigns={campaigns} drafts={items} timezone="Europe/Warsaw" />);
    rerenderApp = () => view.rerender(<CampaignsList campaigns={campaigns} drafts={items} timezone="Europe/Warsaw" />);
    return view;
  }
  const draftRows = () => within(screen.getByRole('table', { name: 'Szkice kampanii' })).getAllByTestId('draft-row');

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('adres: ?status=szkice ↔ stan; bez „testowych” i sortowania kampanii w adresie szkiców', () => {
    const state = parseCampaignsState(new URLSearchParams('status=szkice&testowe=ukryj&sort=name&q=wio'));
    expect([state.drafts, state.status]).toEqual([true, null]);
    expect(campaignsSearch(state)).toBe('?status=szkice&q=wio');
    expect(parseCampaignsState(new URLSearchParams('status=trwajace')).drafts).toBe(false);
    expect(draftHref('s 1')).toBe('/dashboard/phishing/campaigns/new?szkic=s%201');
  });

  it('zakładka z licznikiem obok statusów; szkice nie liczą się we „Wszystkich”; przejście zmienia adres i listę', async () => {
    renderDrafts(drafts, '/dashboard/phishing/campaigns');
    expect(segment(/^Wszystkie\s*\(4\)$/)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(segment(/^Szkice\s*\(2\)$/));
    await flush();
    expect(window.location.search).toBe('?status=szkice');
    expect(segment(/^Szkice\s*\(2\)$/)).toHaveAttribute('aria-pressed', 'true');
    expect(draftRows()).toHaveLength(2);
    expect(screen.queryByRole('table', { name: 'Kampanie phishingowe' })).toBeNull();
    // „Ukryj testowe” dotyczy kampanii.
    expect(screen.queryByRole('checkbox', { name: 'Ukryj testowe' })).toBeNull();
  });

  it('wiersz: nazwa i „Edytuj” prowadzą do kreatora ze szkicem; wybory jako liczby, bez osób; pusty szkic ma opisy zastępcze', () => {
    renderDrafts();
    const [full, empty] = draftRows();
    expect(within(full).getByRole('link', { name: 'Kampania wiosenna' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/new?szkic=s1');
    expect(within(full).getByRole('link', { name: 'Edytuj szkic: Kampania wiosenna' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/new?szkic=s1');
    expect(full).toHaveTextContent('Przesyłka kurierska');
    expect(full).toHaveTextContent('2 działy');
    expect(full).toHaveTextContent('Szkic');
    expect(within(empty).getByRole('link', { name: 'Bez nazwy' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/new?szkic=s2');
    expect(empty).toHaveTextContent('Szablon do wybrania');
    expect(empty).toHaveTextContent('Osoby do wskazania');
    expect(empty).toHaveTextContent('Okno do ustalenia');
  });

  it('szukanie filtruje szkice po nazwie i szablonie; pusty wynik z „Pokaż wszystkie szkice”', async () => {
    renderDrafts(drafts, '/dashboard/phishing/campaigns?status=szkice&q=kurier');
    expect(draftRows()).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Szukaj szkicu po nazwie albo szablonie'), { target: { value: 'nic takiego' } });
    await flush();
    expect(screen.getByRole('heading', { level: 2, name: 'Brak szkiców pasujących do frazy' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż wszystkie szkice' }));
    await flush();
    expect(draftRows()).toHaveLength(2);
  });

  it('bez szkiców: zachęta z linkiem do kreatora; same szkice bez kampanii - zakładki zostają', async () => {
    const { unmount } = renderDrafts([]);
    expect(screen.getByRole('heading', { level: 2, name: 'Nie masz żadnych szkiców' })).toBeInTheDocument();
    unmount();
    renderDrafts([draft()], '/dashboard/phishing/campaigns', []);
    // „Wszystkie” bez kampanii, ale ze szkicami: zakładki zostają, a pusty stan odsyła do szkiców (nie do „pokaż wszystkie”).
    expect(segment(/^Szkice\s*\(1\)$/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Nie masz jeszcze żadnej kampanii' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pokaż wszystkie' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż szkice' }));
    await flush();
    expect(window.location.search).toBe('?status=szkice');
    expect(draftRows()).toHaveLength(1);
  });

  it('„Usuń szkic”: okno potwierdzenia, DELETE, komunikat i odświeżenie; „Nie, zostaw” niczego nie wysyła', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204, json: async () => null });
    renderDrafts();
    const openMenu = () => {
      fireEvent.click(within(draftRows()[0]).getByRole('button', { name: /Kampania wiosenna/ }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Usuń szkic' }));
    };
    openMenu();
    const dialog = screen.getByRole('dialog', { name: 'Usunąć szkic kampanii?' });
    expect(dialog).toHaveTextContent('Kampania wiosenna');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Nie, zostaw' }));
    expect(fetchMock).not.toHaveBeenCalled();

    openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Tak, usuń szkic' }));
    await flush();
    expect(fetchMock).toHaveBeenCalledWith('/api/phishing/campaign-drafts/s1', { method: 'DELETE' });
    expect(screen.getByText('Szkic „Kampania wiosenna” usunięty.')).toHaveAttribute('role', 'status');
    expect(routerRefresh).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    // Wiersz zniknie po odświeżeniu - fokus idzie na pole szukania.
    await waitFor(() => expect(screen.getByLabelText('Szukaj szkicu po nazwie albo szablonie')).toHaveFocus());
  });

  it('błąd usuwania: komunikat w oknie, lista bez zmian', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429, json: async () => ({ message: 'Błąd serwera' }) });
    renderDrafts();
    fireEvent.click(within(draftRows()[0]).getByRole('button', { name: /Kampania wiosenna/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Usuń szkic' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tak, usuń szkic' }));
    await flush();
    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Błąd serwera');
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it('nazwa szkicu jako tekst (bez interpretacji HTML i znaków sterujących)', () => {
    renderDrafts([draft({ name: 'Zła‮nazwa <img src=x onerror=alert(1)>' })]);
    const row = draftRows()[0];
    expect(row.querySelector('img')).toBeNull();
    expect(row.textContent).not.toMatch(/‮/);
  });
});
