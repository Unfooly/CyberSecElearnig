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
};
const templates: PhishingTemplate[] = [
  base,
  { ...base, id: 'g2', key: 'faktura', name: 'Faktura do zapłaty', subject: 'Przeterminowana faktura FV/0412', senderName: 'Dział Rozliczeń' },
  { ...base, id: 'o1', scope: 'ORGANIZATION', key: null, name: 'Żółta kartka – własny', subject: 'Zmiana regulaminu', senderName: 'Dział HR' },
];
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

  it('wiersz: kolumny Nazwa, Typ, Nadawca (część przed @, pełny adres w title), Temat; HTML szablonu nigdy nie jest renderowany', () => {
    const { container } = renderGallery();
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Nazwa', 'Typ', 'Nadawca', 'Temat', 'Akcje']);
    const row = rowOf(base.name);
    const [nameCell, typeCell, senderCell, subjectCell] = within(row).getAllByRole('cell');
    expect(within(nameCell).getByText('Szybka Paczka')).toBeInTheDocument();
    expect(typeCell).toHaveTextContent(/^Globalny$/);
    expect(within(senderCell).getByTitle('powiadomienia@symulacje.example.test')).toHaveTextContent(/^Adres nadawcy: powiadomienia$/);
    expect(subjectCell).toHaveTextContent(new RegExp(`^${base.subject}$`));
    // Poniżej `xl` typ i temat są w komórce głównej (kolumny schowane CSS-em).
    expect(within(nameCell).getByText('Globalny')).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('ZNACZNIK-HTML');
    expect(container.innerHTML).not.toContain('@domena');
    expect(container.querySelector('img, iframe')).toBeNull();
    expect(within(rowOf('Żółta kartka – własny')).getAllByRole('cell')[1]).toHaveTextContent(/^Własny$/);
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
    expect(screen.getByRole('link', { name: 'Szablon ze zrzutu maila' })).toHaveAttribute('href', '/dashboard/phishing/templates/generate');
    fireEvent.click(screen.getByRole('button', { name: 'O tej stronie' }));
    expect(document.body.textContent).toMatch(/limit 5 generowań w ciągu 24 godzin jest wykorzystany/);
    unmount();

    renderGallery('/dashboard/phishing/templates', null);
    expect(screen.queryByRole('link', { name: 'Szablon ze zrzutu maila' })).toBeNull();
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

  it('D-334: ścieżka i podtytuł; karty z liczbami; „Szablon ze zrzutu maila” jedynym fioletowym przyciskiem, bez generatora - bez niego', async () => {
    const { unmount } = renderGallery('/dashboard/phishing/templates', generator);
    expect(screen.getByRole('navigation', { name: 'Ścieżka nawigacji' })).toHaveTextContent('Symulacje/Szablony');
    expect(screen.getByText('Biblioteka scenariuszy phishingowych i generator własnych szablonów AI')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Wszystkie szablony' })).toHaveTextContent('3Gotowe do użycia w kampaniach');
    expect(screen.getByRole('group', { name: 'Szablony globalne' })).toHaveTextContent('2Przygotowane przez unfooly.');
    expect(screen.getByRole('group', { name: 'Własne szablony' })).toHaveTextContent('1AI / EdytowalneUtworzone przez organizację');
    const solid = [...document.querySelectorAll('a, button')].filter((element) => /(^|\s)bg-accent-solid(\s|$)/.test(element.className));
    expect(solid.map((element) => element.textContent)).toEqual(['Szablon ze zrzutu maila']);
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
    expect(parseTemplatesState(new URLSearchParams('typ=wlasne&q=faktura'))).toEqual({ type: 'ORGANIZATION', query: 'faktura', page: 1 });
    expect(parseTemplatesState(new URLSearchParams('typ=cokolwiek&strona=0'))).toEqual({ type: null, query: '', page: 1 });
    expect(parseTemplatesState(new URLSearchParams('strona=3')).page).toBe(3);
    expect(parseTemplatesState(new URLSearchParams(`q=${'a'.repeat(300)}`)).query).toHaveLength(100);
    expect(templatesSearch({ type: 'GLOBAL', query: '  ', page: 1 })).toBe('?typ=globalne');
    expect(templatesSearch({ type: null, query: '', page: 2 })).toBe('?strona=2');
    expect(templatesSearch({ type: null, query: '', page: 1 })).toBe('');
  });

  it('filtr łączy typ i frazę; normalizacja usuwa ogonki i wielkość liter', () => {
    expect(normalizeForSearch('ŻÓŁTA Łódź')).toBe('zolta lodz');
    expect(filterTemplates(templates, { type: 'GLOBAL', query: 'zolta', page: 1 })).toEqual([]);
    expect(filterTemplates(templates, { type: 'ORGANIZATION', query: 'regulamin', page: 1 }).map((t) => t.id)).toEqual(['o1']);
  });
});
