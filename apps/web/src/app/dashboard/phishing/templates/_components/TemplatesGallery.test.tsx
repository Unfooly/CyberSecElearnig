import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TemplatesGallery from './TemplatesGallery';
import { filterTemplates, normalizeForSearch, parseTemplatesState, templatesSearch } from './templates-url';
import type { PhishingTemplate, TemplateGeneratorStatus } from '@/lib/phishing-types';

// Stan w adresie jak w CampaignsList.test: ponowny render po pushState/replaceState asynchronicznie (mikrozadanie), jak w Next 14.2.
let rerenderApp: () => void = () => undefined;
const originalPush = window.history.pushState.bind(window.history);
const originalReplace = window.history.replaceState.bind(window.history);
const pushMock = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/phishing/templates',
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: pushMock }),
}));
const flush = () => act(async () => undefined);

const base: PhishingTemplate = {
  id: 'g1',
  scope: 'GLOBAL',
  key: 'kurier',
  name: 'Przesyłka kurierska – niedoręczona paczka',
  subject: 'Nie udało się doręczyć Twojej przesyłki',
  bodyHtml: '<p><img src="https://zly.example/x.png"><a href="{{trackingLink}}">ZNACZNIK-HTML</a></p>',
  bodyPreview: 'Kurier nie zastał nikogo pod wskazanym adresem.',
  lessonHtml: '<p>l</p>',
  senderName: 'Szybka Paczka',
  senderLocalPart: 'powiadomienia',
  senderAddress: 'powiadomienia@symulacje.example.test',
  sourceTemplateId: null,
  updatedAt: '2027-01-01T00:00:00.000Z',
  category: 'Logistyka / Kurier',
  difficulty: 'EASY',
  usedCount: 2,
  clickRate: 25,
};
const templates: PhishingTemplate[] = [
  base,
  { ...base, id: 'g2', key: 'faktura', name: 'Faktura do zapłaty', subject: 'Przeterminowana faktura FV/0412', senderName: 'Dział Rozliczeń', category: 'Finanse / Rozliczenia', difficulty: 'MEDIUM', usedCount: 1, clickRate: 32.6 },
  { ...base, id: 'o1', scope: 'ORGANIZATION', key: null, name: 'Żółta kartka – własny', subject: 'Zmiana regulaminu', senderName: 'Dział HR', category: null, difficulty: null, usedCount: 0, clickRate: null },
];
const downloadCsv = vi.fn();
vi.mock('@/lib/csv', async (original) => ({ ...(await original<typeof import('@/lib/csv')>()), downloadCsv: (...args: unknown[]) => downloadCsv(...args) }));
const generator: TemplateGeneratorStatus = { enabled: true, limit: 5, remaining: 3, resetsAt: null };

function renderGallery(url = '/dashboard/phishing/templates', gen: TemplateGeneratorStatus | null = generator, list = templates) {
  originalReplace(null, '', url);
  const view = render(<TemplatesGallery templates={list} generator={gen} />);
  rerenderApp = () => view.rerender(<TemplatesGallery templates={list} generator={gen} />);
  return view;
}

beforeEach(() => {
  const rerenderLater = () => void Promise.resolve().then(() => act(() => rerenderApp()));
  window.history.pushState = vi.fn((data: unknown, unused: string, url?: string | URL | null) => {
    originalPush(data, unused, url);
    rerenderLater();
  });
  window.history.replaceState = vi.fn((data: unknown, unused: string, url?: string | URL | null) => {
    originalReplace(data, unused, url);
    rerenderLater();
  });
});
afterEach(() => {
  window.history.pushState = originalPush;
  window.history.replaceState = originalReplace;
  pushMock.mockReset();
  downloadCsv.mockReset();
});

const rowNames = () => screen.getAllByTestId('template-name').map((name) => name.textContent);
/** Zakładka typu w pasku ramki listy (D-334; dawniej przełącznik w nagłówku). */
const filter = (label: string) =>
  within(screen.getByRole('navigation', { name: 'Rodzaj szablonu' })).getByRole('button', { name: new RegExp(`^${label}\\s*\\(\\d+\\)$`) });
const rowOf = (name: string) => screen.getAllByTestId('template-row').find((row) => within(row).queryByTestId('template-name')?.textContent === name) as HTMLElement;
const menuItems = (row: HTMLElement) => {
  fireEvent.click(within(row).getByRole('button', { name: /^Akcje:/ }));
  return within(row).getAllByRole('menuitem');
};

describe('Szablony symulacji - lista wspólnym wzorem (D-295, D-311)', () => {
  it('zakładki typu z liczbami w ramce listy (aria-pressed, adres ?typ=)', async () => {
    renderGallery();
    expect(screen.getByRole('heading', { level: 1, name: 'Szablony symulacji' })).toBeInTheDocument();
    expect(filter('Wszystkie')).toHaveAttribute('aria-pressed', 'true');
    expect(filter('Wszystkie')).toHaveTextContent('(3)');
    expect(filter('Globalne')).toHaveTextContent('(2)');
    expect(filter('Własne')).toHaveTextContent('(1)');
    // Zakładki w ramce listy, nad tabelą.
    const frame = screen.getByRole('table', { name: 'Szablony symulacji' }).parentElement as HTMLElement;
    expect(frame).toContainElement(screen.getByRole('navigation', { name: 'Rodzaj szablonu' }));
    expect(rowNames()).toEqual([base.name, 'Faktura do zapłaty', 'Żółta kartka – własny']);

    fireEvent.click(filter('Globalne'));
    await flush();
    expect(window.location.search).toBe('?typ=globalne');
    expect(filter('Globalne')).toHaveAttribute('aria-pressed', 'true');
    expect(rowNames()).toEqual([base.name, 'Faktura do zapłaty']);

    fireEvent.click(filter('Własne'));
    await flush();
    expect(window.location.search).toBe('?typ=wlasne');
    expect(rowNames()).toEqual(['Żółta kartka – własny']);
  });

  it('szukanie po nazwie i temacie bez wielkości liter i polskich znaków; stan ?q= z adresu; pusty wynik z „Wyczyść filtry”', async () => {
    renderGallery('/dashboard/phishing/templates?q=zolta');
    expect(screen.getByRole('searchbox', { name: /Szukaj szablonu/ })).toHaveValue('zolta');
    expect(rowNames()).toEqual(['Żółta kartka – własny']);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'FV/0412' } });
    await flush();
    expect(window.location.search).toBe('?q=FV%2F0412');
    expect(rowNames()).toEqual(['Faktura do zapłaty']);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nic takiego' } });
    await flush();
    expect(screen.getByText('Brak szablonów pasujących do filtrów')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Wyczyść filtry' }));
    await flush();
    expect(window.location.search).toBe('');
    expect(rowNames()).toHaveLength(3);
  });

  it('wiersz (D-354): kolumny Nazwa i kategoria, Typ, Trudność, Nadawca (nazwa i pełny adres), Temat, Użyto; HTML szablonu nigdy nie jest renderowany', () => {
    const { container } = renderGallery();
    expect(screen.getAllByRole('columnheader').slice(1).map((header) => header.textContent)).toEqual([
      'Nazwa i kategoria',
      'Typ',
      'Trudność',
      'Nadawca (symulowany)',
      'Temat wiadomości',
      'Użyto',
      'Akcje',
    ]);
    const row = rowOf(base.name);
    const [, nameCell, typeCell, difficultyCell, senderCell, subjectCell, usedCell] = within(row).getAllByRole('cell');
    expect(nameCell).toHaveTextContent('Kategoria: Logistyka / Kurier');
    expect(typeCell).toHaveTextContent(/^Globalny$/);
    expect(difficultyCell).toHaveTextContent(/^Łatwy$/);
    expect(senderCell).toHaveTextContent('Nazwa nadawcy: Szybka Paczka');
    expect(within(senderCell).getByTitle('powiadomienia@symulacje.example.test')).toHaveTextContent(/^Adres nadawcy: <powiadomienia@symulacje\.example\.test>$/);
    expect(subjectCell).toHaveTextContent(new RegExp(`^${base.subject}$`));
    expect(usedCell).toHaveTextContent(/^2 razy$/);
    // Poniżej `xl` typ, trudność i temat są w komórce głównej (kolumny schowane CSS-em).
    expect(within(nameCell).getByText('Globalny')).toBeInTheDocument();
    expect(within(nameCell).getByText('Łatwy')).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('ZNACZNIK-HTML');
    expect(container.innerHTML).not.toContain('@domena');
    expect(container.querySelector('img, iframe')).toBeNull();

    // Własny szablon bez źródła: „Bez kategorii”, trudność nieokreślona (kreska z opisem dla czytnika), „0 razy”.
    const own = within(rowOf('Żółta kartka – własny')).getAllByRole('cell');
    expect(own[1]).toHaveTextContent('Kategoria: Bez kategorii');
    expect(own[2]).toHaveTextContent(/^Własny$/);
    expect(own[3]).toHaveTextContent(/^–Trudność nieokreślona$/);
    expect(own[6]).toHaveTextContent(/^0 razy$/);
    expect(within(rowOf('Faktura do zapłaty')).getAllByRole('cell')[6]).toHaveTextContent(/^1 raz$/);
  });

  it('filtry kategorii i trudności (D-354): stan w adresie, łączą się z typem; nieznana kategoria z adresu nie chowa listy', async () => {
    renderGallery();
    const category = screen.getByRole('combobox', { name: 'Filtruj szablony po kategorii' });
    expect(within(category).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Kategoria: Wszystkie',
      'Finanse / Rozliczenia',
      'Logistyka / Kurier',
      'Bez kategorii',
    ]);
    fireEvent.change(category, { target: { value: 'Finanse / Rozliczenia' } });
    await flush();
    expect(window.location.search).toBe('?kategoria=Finanse+%2F+Rozliczenia');
    expect(rowNames()).toEqual(['Faktura do zapłaty']);

    fireEvent.change(category, { target: { value: 'brak' } });
    await flush();
    expect(window.location.search).toBe('?kategoria=brak');
    expect(rowNames()).toEqual(['Żółta kartka – własny']);

    fireEvent.change(category, { target: { value: '' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Filtruj szablony po trudności' }), { target: { value: 'EASY' } });
    await flush();
    expect(window.location.search).toBe('?trudnosc=latwy');
    expect(rowNames()).toEqual([base.name]);
    fireEvent.click(filter('Własne'));
    await flush();
    expect(window.location.search).toBe('?typ=wlasne&trudnosc=latwy');
    expect(screen.getByTestId('templates-empty')).toHaveTextContent('Zmień filtr albo frazę.');
    fireEvent.click(screen.getByRole('button', { name: 'Wyczyść filtry' }));
    await flush();
    expect(window.location.search).toBe('');
    expect(rowNames()).toHaveLength(3);
  });

  it('nieznana kategoria i trudność z adresu nie filtrują (stary albo ręcznie wpisany adres)', () => {
    renderGallery('/dashboard/phishing/templates?kategoria=Nie+ma+takiej&trudnosc=kosmiczny');
    expect(rowNames()).toHaveLength(3);
    expect(screen.getByRole('combobox', { name: 'Filtruj szablony po kategorii' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Filtruj szablony po trudności' })).toHaveValue('');
  });

  it('zaznaczone szablony (D-354): pasek, CSV bez treści maila, zmiana filtra czyści zaznaczenie', async () => {
    renderGallery();
    expect(screen.queryByRole('group', { name: 'Zaznaczone szablony' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: `Zaznacz: ${base.name}` }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Zaznacz: Żółta kartka – własny' }));
    const bar = screen.getByRole('group', { name: 'Zaznaczone szablony' });
    expect(bar).toHaveTextContent('Zaznaczono: 2 szablony');
    fireEvent.click(within(bar).getByRole('button', { name: 'Pobierz CSV' }));
    const [filename, csv] = downloadCsv.mock.calls[0] as [string, string];
    expect(filename).toMatch(/^szablony-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe(`${base.name},Logistyka / Kurier,Globalny,Łatwy,Szybka Paczka,powiadomienia@symulacje.example.test,${base.subject},2`);
    expect(lines[2]).toBe('Żółta kartka – własny,,Własny,,Dział HR,powiadomienia@symulacje.example.test,Zmiana regulaminu,0');
    expect(csv).not.toContain('ZNACZNIK-HTML');

    fireEvent.click(filter('Globalne'));
    await flush();
    expect(screen.queryByRole('group', { name: 'Zaznaczone szablony' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: `Zaznacz: ${base.name}` })).not.toBeChecked();
  });

  it('karta „Najwyższa skuteczność”: najwyższy współczynnik z nazwą szablonu; bez wyników - kreska i wyjaśnienie', () => {
    const { unmount } = renderGallery();
    expect(screen.getByRole('group', { name: 'Najwyższa skuteczność' })).toHaveTextContent('32,6%Faktura do zapłaty – współczynnik kliknięć');
    unmount();
    renderGallery('/dashboard/phishing/templates', generator, [{ ...base, clickRate: null }]);
    expect(screen.getByRole('group', { name: 'Najwyższa skuteczność' })).toHaveTextContent('brak danychBrak kampanii z widocznym wynikiem');
  });

  it('„Nowy szablon” w nagłówku prowadzi do pustego edytora; „Podgląd” w wierszu do podglądu szablonu', () => {
    renderGallery('/dashboard/phishing/templates', null);
    expect(screen.getByRole('link', { name: 'Nowy szablon' })).toHaveAttribute('href', '/dashboard/phishing/templates/new');
    expect(within(rowOf(base.name)).getByRole('link', { name: `Podgląd: ${base.name}` })).toHaveAttribute('href', '/dashboard/phishing/templates/g1#podglad');
  });

  it('akcje: „Użyj” prowadzi do kreatora z ?szablon=; pod „•••” globalny - Podgląd, Klonuj; własny - Podgląd, Edytuj', () => {
    renderGallery();
    const globalRow = rowOf(base.name);
    expect(within(globalRow).getByRole('link', { name: /^Użyj szablonu .* w nowej kampanii$/ })).toHaveAttribute('href', '/dashboard/phishing/campaigns/new?szablon=g1');
    expect(menuItems(globalRow).map((item) => item.textContent)).toEqual(['Podgląd', 'Klonuj']);
    fireEvent.click(within(globalRow).getByRole('menuitem', { name: 'Podgląd' }));
    expect(pushMock).toHaveBeenCalledWith('/dashboard/phishing/templates/g1#podglad');

    const ownRow = rowOf('Żółta kartka – własny');
    expect(menuItems(ownRow).map((item) => item.textContent)).toEqual(['Podgląd', 'Edytuj']);
    fireEvent.click(within(ownRow).getByRole('menuitem', { name: 'Edytuj' }));
    expect(pushMock).toHaveBeenCalledWith('/dashboard/phishing/templates/o1');
  });

  it('D-314: „Użyj” neutralne (ramka, bez fioletowego tła); szukanie i licznik w ramce listy', () => {
    renderGallery();
    for (const link of screen.getAllByRole('link', { name: /^Użyj szablonu/ })) {
      expect(link.className).not.toMatch(/bg-accent/);
      expect(link.className).toMatch(/border/);
    }
    const frame = screen.getByRole('table', { name: 'Szablony symulacji' }).parentElement as HTMLElement;
    expect(within(frame).getByRole('searchbox', { name: 'Szukaj szablonu po nazwie albo temacie' })).toBeInTheDocument();
    expect(within(frame).getByText('Wyświetlono 1–3 z 3 szablonów')).toBeInTheDocument();
    expect(within(frame).queryByRole('navigation', { name: 'Strony listy szablonów' })).toBeNull();
  });

  it('stronicowanie: 25 na stronę, strona w adresie; zmiana frazy wraca na stronę 1', async () => {
    const many = Array.from({ length: 30 }, (_, index) => ({ ...base, id: `t${index}`, name: `Szablon ${index + 1}` }));
    renderGallery('/dashboard/phishing/templates', generator, many);
    expect(screen.getAllByTestId('template-row')).toHaveLength(25);
    fireEvent.click(screen.getByRole('button', { name: 'Strona 2' }));
    await flush();
    expect(window.location.search).toBe('?strona=2');
    expect(screen.getAllByTestId('template-row')).toHaveLength(5);
    expect(screen.getByText('Wyświetlono 26–30 z 30 szablonów')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Szablon 1' } });
    await flush();
    expect(window.location.search).toBe('?q=Szablon+1');
  });

  it('strona spoza zakresu - ostatnia; zmiana rodzaju wraca na stronę 1', async () => {
    const many = Array.from({ length: 30 }, (_, index) => ({ ...base, id: `t${index}`, name: `Szablon ${index + 1}` }));
    renderGallery('/dashboard/phishing/templates?strona=9', generator, many);
    expect(screen.getAllByTestId('template-row')).toHaveLength(5);
    fireEvent.click(filter('Globalne'));
    await flush();
    expect(new URLSearchParams(window.location.search).get('strona')).toBeNull();
  });

  it('pole szukania nie traci fokusu, gdy wynik robi się pusty i wraca', async () => {
    renderGallery('/dashboard/phishing/templates', generator);
    const search = screen.getByRole('searchbox');
    search.focus();
    fireEvent.change(search, { target: { value: 'nieistniejący' } });
    await flush();
    expect(screen.getByTestId('templates-empty')).toBeInTheDocument();
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: '' } });
    await flush();
    expect(screen.getAllByTestId('template-row').length).toBeGreaterThan(0);
    expect(document.activeElement).toBe(search);
  });

  it('Klonuj: komunikat w trakcie, POST i przejście do edytora kopii; błąd (np. limit) w alercie', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const fetchMock = vi.fn().mockReturnValue(new Promise((resolve) => (finish = resolve)));
    vi.stubGlobal('fetch', fetchMock);
    renderGallery();
    menuItems(rowOf(base.name));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Klonuj' }));
    expect(screen.getByRole('status')).toHaveTextContent('Klonowanie szablonu…');
    finish({ ok: true, json: async () => ({ id: 'nowy' }) });
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/dashboard/phishing/templates/nowy'));
    expect(fetchMock).toHaveBeenCalledWith('/api/phishing/templates/g1/clone', expect.objectContaining({ method: 'POST' }));

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'Osiągnięto limit 100 własnych szablonów.' }) }));
    menuItems(rowOf(base.name));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Klonuj' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Osiągnięto limit 100 własnych szablonów.');
  });

  it('„Szablon ze zrzutu maila” jako przycisk w nagłówku; limit w dymku „i”; generator wyłączony - bez przycisku', () => {
    const { unmount } = renderGallery('/dashboard/phishing/templates', { ...generator, remaining: 0 });
    expect(screen.getByRole('link', { name: 'Szablon ze zrzutu maila (AI)' })).toHaveAttribute('href', '/dashboard/phishing/templates/generate');
    fireEvent.click(screen.getByRole('button', { name: 'O tej stronie' }));
    expect(document.body.textContent).toMatch(/limit 5 generowań w ciągu 24 godzin jest wykorzystany/);
    unmount();

    renderGallery('/dashboard/phishing/templates', null);
    expect(screen.queryByRole('link', { name: /Szablon ze zrzutu maila/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'O tej stronie' }));
    expect(document.body.textContent).not.toMatch(/generowań/);
  });

  it('stan pusty: brak szablonów i pusty filtr „Własne” podpowiadają klonowanie albo zrzut; błąd API - alert z ponowieniem', async () => {
    const { unmount } = renderGallery('/dashboard/phishing/templates', generator, []);
    expect(screen.getByTestId('templates-empty')).toHaveTextContent('Nie ma jeszcze żadnych szablonów');
    expect(screen.getByTestId('templates-empty')).toHaveTextContent('Sklonuj szablon globalny');
    unmount();

    const own = renderGallery('/dashboard/phishing/templates?typ=wlasne', generator, [base]);
    expect(screen.getByTestId('templates-empty')).toHaveTextContent('Sklonuj szablon globalny albo przygotuj szkic ze zrzutu maila.');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Brak szablonów pasujących do filtrów');
    own.unmount();

    // Generator wyłączony - pusty stan nie podsuwa zrzutu, którego nie ma.
    const noGenerator = renderGallery('/dashboard/phishing/templates?typ=wlasne', null, [base]);
    expect(screen.getByTestId('templates-empty')).toHaveTextContent('Sklonuj szablon globalny i dostosuj go do swojej firmy.');
    expect(screen.getByTestId('templates-empty')).not.toHaveTextContent(/zrzut/);
    noGenerator.unmount();

    originalReplace(null, '', '/dashboard/phishing/templates');
    render(<TemplatesGallery templates={[]} generator={generator} loadError />);
    expect(screen.getByRole('alert')).toHaveTextContent('Nie udało się załadować szablonów.');
    expect(screen.queryByTestId('templates-empty')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    // Przy błędzie liczby są nieznane („brak danych”, nie zero), a szukanie i zakładki nie mają czego filtrować.
    expect(screen.getByRole('group', { name: 'Wszystkie szablony' })).toHaveTextContent('brak danych');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Rodzaj szablonu' })).toBeNull();
  });

  it('D-334, D-354: podtytuł bez ścieżki nawigacji; karty z liczbami; „Szablon ze zrzutu maila (AI)” jedynym fioletowym przyciskiem, bez generatora - bez niego', async () => {
    const { unmount } = renderGallery('/dashboard/phishing/templates', generator);
    expect(screen.queryByRole('navigation', { name: 'Ścieżka nawigacji' })).toBeNull();
    expect(screen.getByText('Biblioteka scenariuszy phishingowych i generator własnych szablonów AI')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Wszystkie szablony' })).toHaveTextContent('3Gotowe do użycia w kampaniach');
    expect(screen.getByRole('group', { name: 'Szablony globalne' })).toHaveTextContent('2Przygotowane przez unfooly.');
    expect(screen.getByRole('group', { name: 'Własne szablony' })).toHaveTextContent('1AI / EdytowalneUtworzone przez organizację');
    const solid = [...document.querySelectorAll('a, button')].filter((element) => /(^|\s)bg-accent-solid(\s|$)/.test(element.className));
    expect(solid.map((element) => element.textContent)).toEqual(['Szablon ze zrzutu maila (AI)']);
    unmount();

    renderGallery('/dashboard/phishing/templates', null, [base]);
    expect(screen.queryByTestId('generator-link')).toBeNull();
    // Zakładka z pustym wynikiem: pasek zostaje w tym samym miejscu drzewa, fokus nie spada na <body>.
    const own = filter('Własne');
    own.focus();
    fireEvent.click(own);
    await flush();
    expect(screen.getByTestId('templates-empty')).toBeInTheDocument();
    expect(document.activeElement).toBe(own);
    // Bez własnych szablonów - bez pigułki.
    expect(screen.getByRole('group', { name: 'Własne szablony' })).not.toHaveTextContent('AI / Edytowalne');
  });

  it('nazwy z cudzych danych: znaki sterujące i wymuszające kierunek są usuwane', () => {
    const rlo = String.fromCharCode(0x202e);
    renderGallery('/dashboard/phishing/templates', null, [{ ...base, name: `Zły${rlo} szablon${String.fromCharCode(7)}`, senderLocalPart: `zly${rlo}` }]);
    expect(screen.getByTestId('template-name')).toHaveTextContent(/^Zły szablon$/);
    expect(document.body.textContent).not.toContain(rlo);
  });
});

describe('templates-url', () => {
  it('parsuje i składa adres; nieznany typ = wszystkie; fraza przycięta do limitu', () => {
    const none = { category: null, difficulty: null };
    expect(parseTemplatesState(new URLSearchParams('typ=wlasne&q=faktura'))).toEqual({ ...none, type: 'ORGANIZATION', query: 'faktura', page: 1 });
    expect(parseTemplatesState(new URLSearchParams('typ=cokolwiek&strona=0&trudnosc=x'))).toEqual({ ...none, type: null, query: '', page: 1 });
    expect(parseTemplatesState(new URLSearchParams('kategoria=Kadry+%2F+HR&trudnosc=trudny'))).toMatchObject({ category: 'Kadry / HR', difficulty: 'HARD' });
    expect(parseTemplatesState(new URLSearchParams('strona=3')).page).toBe(3);
    expect(parseTemplatesState(new URLSearchParams(`q=${'a'.repeat(300)}&kategoria=${'b'.repeat(300)}`))).toMatchObject({ query: 'a'.repeat(100), category: 'b'.repeat(100) });
    expect(templatesSearch({ ...none, type: 'GLOBAL', query: '  ', page: 1 })).toBe('?typ=globalne');
    expect(templatesSearch({ type: 'GLOBAL', category: 'brak', difficulty: 'MEDIUM', query: 'x', page: 2 })).toBe('?typ=globalne&kategoria=brak&trudnosc=sredni&q=x&strona=2');
    expect(templatesSearch({ ...none, type: null, query: '', page: 2 })).toBe('?strona=2');
    expect(templatesSearch({ ...none, type: null, query: '', page: 1 })).toBe('');
  });

  it('filtr łączy typ, kategorię, trudność i frazę; normalizacja usuwa ogonki i wielkość liter', () => {
    const none = { category: null, difficulty: null };
    expect(normalizeForSearch('ŻÓŁTA Łódź')).toBe('zolta lodz');
    expect(filterTemplates(templates, { ...none, type: 'GLOBAL', query: 'zolta', page: 1 })).toEqual([]);
    expect(filterTemplates(templates, { ...none, type: 'ORGANIZATION', query: 'regulamin', page: 1 }).map((t) => t.id)).toEqual(['o1']);
    expect(filterTemplates(templates, { type: null, category: 'Logistyka / Kurier', difficulty: 'EASY', query: '', page: 1 }).map((t) => t.id)).toEqual(['g1']);
    expect(filterTemplates(templates, { type: null, category: 'Logistyka / Kurier', difficulty: 'HARD', query: '', page: 1 })).toEqual([]);
    expect(filterTemplates(templates, { type: null, category: 'brak', difficulty: null, query: '', page: 1 }).map((t) => t.id)).toEqual(['o1']);
  });
});
