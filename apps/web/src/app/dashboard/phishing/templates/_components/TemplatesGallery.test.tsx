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

const cardNames = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
const filter = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label} \\d+$`) });

describe('Galeria szablonów (D-295)', () => {
  it('filtr typu z liczbami (aria-pressed, adres ?typ=); karta generatora tylko poza „Globalne”', async () => {
    renderGallery();
    expect(filter('Wszystkie')).toHaveAttribute('aria-pressed', 'true');
    expect(filter('Wszystkie')).toHaveTextContent('3');
    expect(filter('Globalne')).toHaveTextContent('2');
    expect(filter('Własne')).toHaveTextContent('1');
    expect(cardNames()).toEqual(['Szablon ze zrzutu maila', base.name, 'Faktura do zapłaty', 'Żółta kartka – własny']);

    fireEvent.click(filter('Globalne'));
    await flush();

    expect(window.location.search).toBe('?typ=globalne');
    expect(filter('Globalne')).toHaveAttribute('aria-pressed', 'true');
    expect(cardNames()).toEqual([base.name, 'Faktura do zapłaty']);

    fireEvent.click(filter('Własne'));
    await flush();
    expect(window.location.search).toBe('?typ=wlasne');
    expect(cardNames()).toEqual(['Szablon ze zrzutu maila', 'Żółta kartka – własny']);
  });

  it('szukanie po nazwie i temacie bez wielkości liter i polskich znaków; stan ?q= z adresu; pusty wynik z „Wyczyść filtry”', async () => {
    renderGallery('/dashboard/phishing/templates?q=zolta');
    expect(screen.getByRole('searchbox', { name: /Szukaj szablonu/ })).toHaveValue('zolta');
    expect(cardNames()).toEqual(['Żółta kartka – własny']);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'FV/0412' } });
    await flush();
    expect(window.location.search).toBe('?q=FV%2F0412');
    expect(cardNames()).toEqual(['Faktura do zapłaty']);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nic takiego' } });
    await flush();
    expect(screen.getByText('Brak szablonów pasujących do filtrów.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Wyczyść filtry' }));
    await flush();
    expect(window.location.search).toBe('');
    expect(cardNames()).toHaveLength(4);
  });

  it('karta: miniatura WYŁĄCZNIE z tekstu bodyPreview (HTML szablonu nigdy nie jest renderowany), nadawca skrócony, pełny adres w title', () => {
    const { container } = renderGallery();
    const card = screen.getByRole('heading', { name: base.name }).closest('li') as HTMLElement;

    expect(within(card).getByText(base.bodyPreview)).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('ZNACZNIK-HTML');
    expect(container.querySelector('img, iframe')).toBeNull();
    const address = within(card).getByText(/powiadomienia@domena symulacji/);
    expect(address).toHaveAttribute('title', 'powiadomienia@symulacje.example.test');
    expect(within(card).getByText('Globalny')).toBeInTheDocument();
  });

  it('akcje: globalny - Podgląd, Klonuj, Użyj; własny - Podgląd, Edytuj, Użyj; „Użyj” prowadzi do kreatora z ?szablon=', () => {
    renderGallery();
    const globalCard = screen.getByRole('heading', { name: base.name }).closest('li') as HTMLElement;
    const ownCard = screen.getByRole('heading', { name: 'Żółta kartka – własny' }).closest('li') as HTMLElement;

    expect(within(globalCard).getByRole('link', { name: /^Podgląd/ })).toHaveAttribute('href', '/dashboard/phishing/templates/g1#podglad');
    expect(within(globalCard).getByRole('button', { name: /^Klonuj/ })).toBeInTheDocument();
    expect(within(globalCard).getByRole('link', { name: /^Użyj szablonu .* w nowej kampanii$/ })).toHaveAttribute('href', '/dashboard/phishing/campaigns/new?szablon=g1');
    expect(within(ownCard).getByRole('link', { name: /^Edytuj/ })).toHaveAttribute('href', '/dashboard/phishing/templates/o1');
    expect(within(ownCard).queryByRole('button', { name: /^Klonuj/ })).toBeNull();
    expect(within(ownCard).getByText('Własny')).toBeInTheDocument();
  });

  it('Klonuj: POST i przejście do edytora kopii; błąd (np. limit) w alercie', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'nowy' }) });
    vi.stubGlobal('fetch', fetchMock);
    renderGallery();
    fireEvent.click(screen.getAllByRole('button', { name: /^Klonuj/ })[0]);
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/dashboard/phishing/templates/nowy'));
    expect(fetchMock).toHaveBeenCalledWith('/api/phishing/templates/g1/clone', expect.objectContaining({ method: 'POST' }));

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'Osiągnięto limit 100 własnych szablonów.' }) }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Klonuj/ })[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Osiągnięto limit 100 własnych szablonów.');
  });

  it('karta generatora: prowadzi do generatora; przy wyczerpanym limicie zostaje z informacją; generator wyłączony - bez karty', () => {
    const { unmount } = renderGallery('/dashboard/phishing/templates', { ...generator, remaining: 0 });
    expect(screen.getByText(/Limit 5 generowań w ciągu 24 godzin jest wykorzystany/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sprawdź limit' })).toHaveAttribute('href', '/dashboard/phishing/templates/generate');
    unmount();

    renderGallery('/dashboard/phishing/templates', null);
    expect(screen.queryByText('Szablon ze zrzutu maila')).toBeNull();
  });

  it('nazwy z cudzych danych: znaki sterujące i wymuszające kierunek są usuwane', () => {
    const rlo = String.fromCharCode(0x202e);
    renderGallery('/dashboard/phishing/templates', null, [{ ...base, name: `Zły${rlo} szablon${String.fromCharCode(7)}` }]);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^Zły szablon$/);
  });
});

describe('templates-url', () => {
  it('parsuje i składa adres; nieznany typ = wszystkie; fraza przycięta do limitu', () => {
    expect(parseTemplatesState(new URLSearchParams('typ=wlasne&q=faktura'))).toEqual({ type: 'ORGANIZATION', query: 'faktura' });
    expect(parseTemplatesState(new URLSearchParams('typ=cokolwiek'))).toEqual({ type: null, query: '' });
    expect(parseTemplatesState(new URLSearchParams(`q=${'a'.repeat(300)}`)).query).toHaveLength(100);
    expect(templatesSearch({ type: 'GLOBAL', query: '  ' })).toBe('?typ=globalne');
    expect(templatesSearch({ type: null, query: '' })).toBe('');
  });

  it('filtr łączy typ i frazę; normalizacja usuwa ogonki i wielkość liter', () => {
    expect(normalizeForSearch('ŻÓŁTA Łódź')).toBe('zolta lodz');
    expect(filterTemplates(templates, { type: 'GLOBAL', query: 'zolta' })).toEqual([]);
    expect(filterTemplates(templates, { type: 'ORGANIZATION', query: 'regulamin' }).map((t) => t.id)).toEqual(['o1']);
  });
});
