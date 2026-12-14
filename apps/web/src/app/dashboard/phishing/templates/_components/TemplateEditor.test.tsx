import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import TemplateEditor from './TemplateEditor';
import type { PhishingTemplate, PhishingTemplateEdit } from '@/lib/phishing-types';

const pushMock = vi.fn();
const refreshMock = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock, refresh: refreshMock }) }));

const OWN: PhishingTemplate = {
  id: 'tpl_1',
  scope: 'ORGANIZATION',
  key: null,
  name: 'Moja faktura',
  subject: 'Faktura do zapłaty',
  bodyHtml: '<p>Hej</p><a href="{{trackingLink}}">Kliknij</a>',
  bodyPreview: 'Hej Kliknij',
  lessonHtml: '<p>Lekcja</p>',
  senderName: 'Rozliczenia',
  senderLocalPart: 'rozliczenia',
  senderAddress: 'rozliczenia@symulacje.example.test',
  sourceTemplateId: 'phishtpl_faktura',
  updatedAt: '2027-01-01T00:00:00.000Z',
};
const GLOBAL: PhishingTemplate = { ...OWN, id: 'phishtpl_faktura', scope: 'GLOBAL', key: 'faktura', senderAddress: 'rozliczenia@symulacje.example.test' };
const EDITS: PhishingTemplateEdit[] = [
  { id: 'e1', templateId: 'tpl_1', templateName: 'Moja faktura', action: 'UPDATED', changedFields: ['subject'], actorEmail: 'admin@firma.pl', createdAt: '2027-01-02T10:00:00.000Z' },
];

const okPreview = { ok: true, status: 200, json: async () => ({ bodyHtml: '<p>Hej</p>', lessonHtml: '<p>Lekcja</p>', hasTrackingLink: true }) };

function mockFetch(handler: (url: string, init?: RequestInit) => unknown) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => Promise.resolve(handler(url, init)));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('TemplateEditor', () => {
  beforeEach(() => {
    pushMock.mockClear();
    refreshMock.mockClear();
  });

  it('domena nadawcy jest tylko do odczytu (sufiks @domena), edytowalna jest część lokalna', () => {
    mockFetch(() => okPreview);
    render(<TemplateEditor template={OWN} edits={EDITS} />);

    expect(screen.getByText('@symulacje.example.test')).toBeInTheDocument();
    expect(screen.getByLabelText('Adres nadawcy')).toHaveValue('rozliczenia');
    // Zdanie o domenie nadawcy przeniesione z galerii przy pole adresu (D-295) i powiązane z polem.
    expect(screen.getByLabelText('Adres nadawcy')).toHaveAccessibleDescription(/zawsze należy do naszej domeny symulacji; zmieniasz tylko jego część przed znakiem @/);
    expect(screen.getByText(/Adres nadawcy zawsze należy do naszej domeny symulacji/)).toBeInTheDocument();
  });

  it('D-337: nagłówek szablonu globalnego - ścieżka, pigułka, podtytuł, „Sklonuj szablon” i jedyny fioletowy „Użyj w kampanii”', () => {
    mockFetch(() => okPreview);
    render(<TemplateEditor template={GLOBAL} edits={[]} />);

    const crumbs = screen.getByRole('navigation', { name: 'Ścieżka nawigacji' });
    expect(within(crumbs).getByText('Podgląd')).toHaveAttribute('aria-current', 'page');
    expect(within(crumbs).queryAllByRole('link')).toHaveLength(0);
    // Pigułka poza H1 - nazwa strony to sama nazwa szablonu.
    expect(screen.getByRole('heading', { level: 1, name: 'Moja faktura' })).toBeInTheDocument();
    expect(screen.getByText('Globalny · Tylko do odczytu')).toBeInTheDocument();
    expect(screen.getByText(/Sklonuj szablon, aby dostosować treść/)).toBeInTheDocument();
    const use = screen.getByRole('link', { name: 'Użyj w kampanii' });
    expect(use).toHaveAttribute('href', '/dashboard/phishing/campaigns/new?szablon=phishtpl_faktura');
    // „Użyj w kampanii” jako przycisk główny, „Sklonuj szablon” neutralny.
    expect(use.className).toContain('bg-accent-solid');
    expect(screen.getByRole('button', { name: 'Sklonuj szablon' }).className).not.toContain('bg-accent-solid');
  });

  it('D-337: klonowanie z nagłówka - „Klonowanie…” w trakcie, błąd nad formularzem; „Użyj w kampanii” globalnego nie pyta', async () => {
    let fail: (value: unknown) => void = () => undefined;
    mockFetch((url) =>
      url.endsWith('/clone') ? new Promise((resolve) => (fail = resolve)) : okPreview,
    );
    const confirmSpy = vi.spyOn(window, 'confirm');
    render(<TemplateEditor template={GLOBAL} edits={[]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Sklonuj szablon' }));
    const busy = await screen.findByRole('button', { name: 'Klonowanie…' });
    expect(busy).toBeDisabled();
    fail({ ok: false, status: 500, json: async () => ({ message: 'Nie udało się sklonować szablonu.' }) });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Nie udało się sklonować szablonu.');
    // Komunikat przed pierwszą kartą formularza (przy przycisku w nagłówku, nie pod długim formularzem).
    const firstCard = screen.getByRole('heading', { name: 'Nadawca i temat' });
    expect(alert.compareDocumentPosition(firstCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pushMock).not.toHaveBeenCalled();

    const use = screen.getByRole('link', { name: 'Użyj w kampanii' });
    use.addEventListener('click', (event) => event.preventDefault()); // jsdom nie nawiguje
    fireEvent.click(use);
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('D-337: własny szablon - pigułka „Własny”, ścieżka „Edycja”; „Użyj w kampanii” z niezapisanymi zmianami pyta', () => {
    mockFetch(() => okPreview);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<TemplateEditor template={OWN} edits={EDITS} />);

    expect(within(screen.getByRole('navigation', { name: 'Ścieżka nawigacji' })).getByText('Edycja')).toBeInTheDocument();
    expect(screen.getByText('Własny')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sklonuj szablon' })).not.toBeInTheDocument();

    const use = screen.getByRole('link', { name: 'Użyj w kampanii' });
    use.addEventListener('click', (event) => event.preventDefault()); // jsdom nie nawiguje
    fireEvent.click(use);
    expect(confirmSpy).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Temat'), { target: { value: 'Nowy temat' } });
    fireEvent.click(use);
    expect(confirmSpy).toHaveBeenCalledWith('Masz niezapisane zmiany. Wyjść bez zapisywania?');
    confirmSpy.mockRestore();
  });

  it('D-337: szkic z generatora (tryb create) bez nagłówka strony - generator ma własny', () => {
    mockFetch(() => okPreview);
    render(<TemplateEditor template={{ ...OWN, id: '' }} edits={[]} mode="create" />);
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Użyj w kampanii' })).not.toBeInTheDocument();
  });

  it('szablon globalny: pola zablokowane, tylko „Sklonuj szablon” w nagłówku (bez Zapisz/Usuń i historii)', async () => {
    const fetchMock = mockFetch((url) => (url.endsWith('/clone') ? { ok: true, status: 201, json: async () => ({ id: 'nowy' }) } : okPreview));
    render(<TemplateEditor template={GLOBAL} edits={[]} />);

    expect(screen.getByLabelText('Temat')).toBeDisabled();
    expect(screen.getByLabelText('Treść maila')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Zapisz' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Usuń szablon' })).not.toBeInTheDocument();
    expect(screen.queryByText('Historia zmian')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sklonuj szablon' }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/dashboard/phishing/templates/nowy'));
    expect(fetchMock).toHaveBeenCalledWith('/api/phishing/templates/phishtpl_faktura/clone', expect.objectContaining({ method: 'POST' }));
  });

  it('podgląd pochodzi z API (sanityzacja) i jest renderowany w piaskownicy iframe bez skryptów', async () => {
    mockFetch(() => okPreview);
    render(<TemplateEditor template={OWN} edits={[]} />);

    const frame = await screen.findByTitle('Podgląd treści maila');
    await waitFor(() => expect(frame.getAttribute('srcdoc')).toContain('<p>Hej</p>'));
    expect(frame).toHaveAttribute('sandbox', '');
  });

  it('podgląd wywołuje API z aktualną treścią po edycji (z opóźnieniem) i ostrzega o braku {{trackingLink}}', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/preview')) {
        const body = JSON.parse(String(init?.body));
        return { ok: true, status: 200, json: async () => ({ bodyHtml: body.bodyHtml, lessonHtml: body.lessonHtml, hasTrackingLink: body.bodyHtml.includes('trackingLink') }) };
      }
      return okPreview;
    });
    render(<TemplateEditor template={OWN} edits={[]} />);

    fireEvent.change(screen.getByLabelText('Treść maila'), { target: { value: '<p>bez linku</p>' } });

    expect(await screen.findByText(/nie zawiera linku/i)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => String(init?.body).includes('bez linku'))).toBe(true);
  });

  it('Zapisz: PATCH z polami formularza, komunikat sukcesu i odświeżenie', async () => {
    const fetchMock = mockFetch((url, init) => (init?.method === 'PATCH' ? { ok: true, status: 200, json: async () => ({}) } : okPreview));
    render(<TemplateEditor template={OWN} edits={[]} />);

    fireEvent.change(screen.getByLabelText('Temat'), { target: { value: 'Nowy temat' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    expect(await screen.findByText(/Zapisano/)).toBeInTheDocument();
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(patch[0]).toBe('/api/phishing/templates/tpl_1');
    expect(JSON.parse(String(patch[1]?.body))).toMatchObject({ subject: 'Nowy temat', senderLocalPart: 'rozliczenia' });
    expect(refreshMock).toHaveBeenCalled();
  });

  it('błąd zapisu z API (np. brak linku) jest pokazany użytkownikowi', async () => {
    mockFetch((url, init) =>
      init?.method === 'PATCH' ? { ok: false, status: 400, json: async () => ({ message: 'Treść maila musi zawierać link.' }) } : okPreview,
    );
    render(<TemplateEditor template={OWN} edits={[]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Treść maila musi zawierać link.');
  });

  it('Usuń: wymaga potwierdzenia; po potwierdzeniu DELETE i powrót do listy', async () => {
    const fetchMock = mockFetch((url, init) => (init?.method === 'DELETE' ? { ok: true, status: 204, json: async () => null } : okPreview));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<TemplateEditor template={OWN} edits={[]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Usuń szablon' }));
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Usuń szablon' }));
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/dashboard/phishing/templates'));
    confirmSpy.mockRestore();
  });

  it('historia zmian pokazuje kto, kiedy i jakie pola', () => {
    mockFetch(() => okPreview);
    render(<TemplateEditor template={OWN} edits={EDITS} />);

    expect(screen.getByText(/admin@firma.pl/)).toBeInTheDocument();
    // Polska nazwa pola zamiast klucza API (B-190).
    expect(screen.getByText(/\(temat\)/)).toBeInTheDocument();
  });

  it('niezapisane zmiany: znacznik, ostrzeżenie przy wyjściu do listy i przy zamknięciu karty; po zapisie znika (B-190)', async () => {
    mockFetch((url, init) => (init?.method === 'PATCH' ? { ok: true, status: 200, json: async () => ({}) } : okPreview));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<TemplateEditor template={OWN} edits={[]} />);
    expect(screen.queryByText('Niezapisane zmiany')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Temat'), { target: { value: 'Nowy temat' } });
    expect(screen.getByText('Niezapisane zmiany')).toBeInTheDocument();

    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);

    const back = screen.getByRole('link', { name: 'Wróć do listy' });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    back.dispatchEvent(click);
    expect(confirmSpy).toHaveBeenCalled();
    expect(click.defaultPrevented).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));
    await screen.findByText(/Zapisano/);
    expect(screen.queryByText('Niezapisane zmiany')).not.toBeInTheDocument();
    const afterSave = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(afterSave);
    expect(afterSave.defaultPrevented).toBe(false);
    confirmSpy.mockRestore();
  });
});
