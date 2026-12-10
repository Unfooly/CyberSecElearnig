import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import CampaignsList from './CampaignsList';
import type { Campaign, CampaignListResult } from '@/lib/phishing-types';

// Jak w AdminInbox.test: stan w adresie, ponowny render po pushState przychodzi asynchronicznie (mikrozadanie), jak w Next 14.2.
let rerenderApp: () => void = () => undefined;
const originalPush = window.history.pushState.bind(window.history);
const originalReplace = window.history.replaceState.bind(window.history);
vi.mock('next/navigation', () => ({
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
  campaign({ id: 'c3', name: 'Paczka - styczeń', status: 'SCHEDULED', windowStart: '2027-01-12T08:00:00.000Z', windowEnd: '2027-01-12T09:00:00.000Z', counts: { total: 20, pending: 20, sent: 0, failed: 0, uncertain: 0 }, results: results({ insufficientData: true, delivered: null, clicked: null, submitted: null, reported: null, clickRate: null, reportRate: null }) }),
  campaign({ id: 'c4', name: 'testowa', windowStart: '2026-12-09T12:32:00.000Z', windowEnd: '2026-12-09T12:47:00.000Z', counts: { total: 2, pending: 0, sent: 0, failed: 2, uncertain: 0 }, results: results({ insufficientData: true, delivered: null, clicked: null, submitted: null, reported: null, clickRate: null, reportRate: null }) }),
];

function renderList(campaigns: Campaign[] = list, url = '/dashboard/phishing/campaigns') {
  originalReplace(null, '', url);
  const view = render(<CampaignsList campaigns={campaigns} timezone="Europe/Warsaw" />);
  rerenderApp = () => view.rerender(<CampaignsList campaigns={campaigns} timezone="Europe/Warsaw" />);
  return view;
}

beforeEach(() => {
  window.history.pushState = vi.fn((data: unknown, unused: string, url?: string | URL | null) => {
    originalPush(data, unused, url);
    void Promise.resolve().then(() => act(() => rerenderApp()));
  });
});
afterEach(() => {
  window.history.pushState = originalPush;
});

const table = () => screen.getByRole('table', { name: 'Kampanie phishingowe' });
const rowNames = () => within(table()).getAllByTestId('campaign-row').map((row) => within(row).getAllByRole('link')[0].textContent);
/** Kafelek-filtr: nazwa dostępna to „liczba etykieta” (chip „Usuń filtr Status: …” ma inną). */
const tile = (label: RegExp) => screen.getByRole('button', { name: new RegExp(`^\\S+ ${label.source}$`) });

describe('Lista kampanii (D-293)', () => {
  it('kafelki z liczbą kampanii w statusie; klik = filtr (aria-pressed, adres, chip), drugi klik zdejmuje filtr', async () => {
    renderList();
    expect(tile(/Trwające/)).toHaveTextContent('1');
    expect(tile(/Zaplanowane/)).toHaveTextContent('1');
    expect(tile(/Zakończone/)).toHaveTextContent('2');
    expect(rowNames()).toHaveLength(4);

    fireEvent.click(tile(/Zakończone/));
    await flush();
    expect(window.location.search).toBe('?status=zakonczone');
    expect(tile(/Zakończone/)).toHaveAttribute('aria-pressed', 'true');
    expect(rowNames()).toEqual(['Reset hasła do poczty – test jesienny', 'testowa']);
    expect(screen.getByRole('button', { name: 'Usuń filtr Status: Zakończone' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('2 z 4 kampanie');

    fireEvent.click(tile(/Zakończone/));
    await flush();
    expect(window.location.search).toBe('');
    expect(rowNames()).toHaveLength(4);
  });

  it('stan z adresu (link, odświeżenie); „Wyczyść filtry” wraca do wszystkich', async () => {
    renderList(list, '/dashboard/phishing/campaigns?status=trwajace');
    expect(tile(/Trwające/)).toHaveAttribute('aria-pressed', 'true');
    expect(rowNames()).toEqual(['Faktura - zimowa']);

    fireEvent.click(screen.getByRole('button', { name: 'Wyczyść filtry' }));
    await flush();
    expect(rowNames()).toHaveLength(4);
  });

  it('wynik zakończonej: pasek z liczbami słownie (kliknęło, podało dane, zgłosiło); wiersz prowadzi do szczegółów', () => {
    renderList();
    const row = within(table()).getAllByTestId('campaign-row')[0];
    expect(row).toHaveTextContent('7 kliknęło');
    expect(row).toHaveTextContent('3 podało dane');
    expect(row).toHaveTextContent('13 zgłosiło');
    expect(within(row).getByRole('link', { name: 'Reset hasła do poczty – test jesienny' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/c1');
    expect(row).toHaveTextContent('16–19 lis 2026');
    // Bez kolumn „Wysłano” i „Niepewne” (zostały w szczegółach kampanii).
    expect(within(table()).queryByRole('columnheader', { name: 'Wysłano' })).toBeNull();
    expect(within(table()).queryByRole('columnheader', { name: 'Niepewne' })).toBeNull();
  });

  it('zakończona z 0 wysłanych: ostrzeżenie zamiast paska; trwająca: „Wysłano X z Y” + wynik; zaplanowana: „Start: data”', () => {
    renderList();
    const rows = within(table()).getAllByTestId('campaign-row');
    const byName = (name: string) => rows.find((row) => row.textContent?.includes(name)) as HTMLElement;
    expect(byName('testowa')).toHaveTextContent('Nie wysłano żadnej wiadomości');
    expect(byName('testowa')).not.toHaveTextContent('kliknęło');
    expect(byName('testowa')).toHaveTextContent('9 gru 2026, 13:32–13:47');
    expect(byName('Faktura - zimowa')).toHaveTextContent('Wysłano 12 z 30');
    expect(byName('Faktura - zimowa')).toHaveTextContent('2 kliknęło');
    expect(byName('Paczka - styczeń')).toHaveTextContent('Start: 12 sty 2027, 09:00');
  });

  it('wynik poniżej progu: bez liczb, z powodem (mało odbiorców, mało dostarczonych, migawka sprzed godziny)', () => {
    const hidden = results({ insufficientData: true, delivered: null, clicked: null, submitted: null, reported: null, clickRate: null, reportRate: null });
    renderList([
      campaign({ id: 'a', name: 'Dwie osoby', counts: { total: 2, pending: 0, sent: 2, failed: 0, uncertain: 0 }, results: hidden }),
      campaign({ id: 'b', name: 'Dwie dostarczone', counts: { total: 10, pending: 0, sent: 2, failed: 8, uncertain: 0 }, results: hidden }),
      campaign({ id: 'c', name: 'Świeża', counts: { total: 10, pending: 0, sent: 10, failed: 0, uncertain: 0 }, results: hidden }),
    ]);
    const rows = within(table()).getAllByTestId('campaign-row');
    expect(rows[0]).toHaveTextContent('Wynik ukryty: mniej niż 3 odbiorców');
    expect(rows[1]).toHaveTextContent('Wynik ukryty: dostarczono mniej niż 3 wiadomości');
    expect(rows[2]).toHaveTextContent('Wynik pojawi się w ciągu godziny');
    for (const row of rows) expect(row).not.toHaveTextContent('kliknęło');
  });

  it('anulowana: z wysyłką - pasek, bez wysyłki - ostrzeżenie; trwająca bez wysyłki - kiedy pojawi się wynik', () => {
    const hidden = results({ insufficientData: true, delivered: null, clicked: null, submitted: null, reported: null, clickRate: null, reportRate: null });
    renderList([
      campaign({ id: 'a', name: 'Anulowana z wysyłką', status: 'CANCELLED', counts: { total: 12, pending: 0, sent: 5, failed: 0, uncertain: 0 }, results: results({ delivered: 5, clicked: 1, submitted: 0, reported: 2 }) }),
      campaign({ id: 'b', name: 'Anulowana od razu', status: 'CANCELLED', counts: { total: 12, pending: 0, sent: 0, failed: 0, uncertain: 0 }, results: hidden }),
      campaign({ id: 'c', name: 'Dopiero ruszyła', status: 'RUNNING', counts: { total: 12, pending: 12, sent: 0, failed: 0, uncertain: 0 }, results: hidden }),
    ]);
    const rows = within(table()).getAllByTestId('campaign-row');
    expect(rows[0]).toHaveTextContent('1 kliknęło');
    expect(rows[0]).toHaveTextContent('2 zgłosiło');
    expect(rows[1]).toHaveTextContent('Nie wysłano żadnej wiadomości');
    expect(rows[2]).toHaveTextContent('Wysłano 0 z 12');
    expect(rows[2]).toHaveTextContent('Wynik pojawi się, gdy wiadomość dostaną co najmniej 3 osoby');
  });

  it('strona spoza zakresu w adresie: ostatnia strona (aria-current), „Poprzednia” prowadzi do przedostatniej', async () => {
    const many = Array.from({ length: 30 }, (_, index) => campaign({ id: `k${index}`, name: `Kampania ${index + 1}` }));
    renderList(many, '/dashboard/phishing/campaigns?strona=99');
    expect(rowNames()).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Strona 2' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('button', { name: /Poprzednia/ }));
    await flush();
    expect(window.location.search).toBe('');
    expect(rowNames()).toHaveLength(25);
  });

  it('kafelek „Ostatnia kampania”: najpóźniej zakończona, % kliknęło i zgłosiło, odbiorcy; bez zakończonych - „Jeszcze nie było kampanii”', () => {
    // „testowa” skończyła się najpóźniej, ale nic nie wysłała - kafelek mówi to wprost zamiast procentów.
    const first = renderList();
    expect(screen.getByTestId('last-campaign')).toHaveTextContent('testowa');
    expect(screen.getByTestId('last-campaign')).toHaveTextContent('Nie wysłano żadnej wiadomości');
    first.unmount();

    const { unmount } = renderList([list[0], list[1], list[2]]);
    const last = screen.getByTestId('last-campaign');
    expect(last).toHaveTextContent('Reset hasła do poczty – test jesienny');
    // Lista opisów: etykieta (dt) przed wartością (dd) w DOM, wizualnie liczba nad etykietą.
    expect(last).toHaveTextContent('kliknęło18%');
    expect(last).toHaveTextContent('zgłosiło33%');
    expect(last).toHaveTextContent('odbiorców40');
    unmount();

    renderList([list[1], list[2]]);
    expect(screen.getByTestId('last-campaign')).toHaveTextContent('Jeszcze nie było kampanii');
  });

  it('stronicowanie po stronie klienta: 25 na stronę, strona w adresie, zmiana liczby na stronę wraca na 1', async () => {
    const many = Array.from({ length: 30 }, (_, index) => campaign({ id: `k${index}`, name: `Kampania ${index + 1}` }));
    renderList(many);
    expect(rowNames()).toHaveLength(25);
    fireEvent.click(screen.getByRole('button', { name: 'Strona 2' }));
    await flush();
    expect(window.location.search).toBe('?strona=2');
    expect(rowNames()).toEqual(['Kampania 26', 'Kampania 27', 'Kampania 28', 'Kampania 29', 'Kampania 30']);

    fireEvent.change(screen.getByRole('combobox', { name: 'Na stronę' }), { target: { value: '50' } });
    await flush();
    expect(window.location.search).toBe('?ile=50');
    expect(rowNames()).toHaveLength(30);
  });

  it('filtr bez wyników: komunikat i „Pokaż wszystkie”; pusta lista: zachęta do pierwszej kampanii', async () => {
    const { unmount } = renderList([list[0]], '/dashboard/phishing/campaigns?status=zaplanowane');
    expect(screen.getByText('Brak kampanii o tym statusie')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż wszystkie' }));
    await flush();
    expect(rowNames()).toHaveLength(1);
    unmount();

    renderList([]);
    expect(screen.getByText(/Nie masz jeszcze żadnej kampanii/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nowa kampania' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/new');
  });

  it('nazwy kampanii i szablonów jako tekst: bez znaków sterujących i wymuszeń kierunku, HTML nie jest interpretowany', () => {
    renderList([campaign({ name: 'Zła‮nazwa <img src=x onerror=alert(1)>', templateName: 'Szablon\u0007 <b>x</b>' })]);
    const row = within(table()).getAllByTestId('campaign-row')[0];
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('b')).toBeNull();
    expect(row.textContent).not.toMatch(/[\u0007‮]/);
    expect(row).toHaveTextContent('Zła nazwa <img src=x onerror=alert(1)>');
  });
});
