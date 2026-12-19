import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render as rtlRender, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { cloneElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import CampaignWizard from './CampaignWizard';
import { parseWizardDraft, parseWizardStep, WIZARD_DRAFT_KEY, wizardStepSearch } from './wizard-state';
import { NEW_CAMPAIGN_FIRST_STEP } from './campaigns-url';
import type { CampaignDraft, PhishingConfig, PhishingTemplate } from '@/lib/phishing-types';

// Krok w adresie (D-296): useSearchParams czyta window.location, a pushState/replaceState ponownie renderują kreator - jak Next 14.2,
// który synchronizuje useSearchParams z natywną historią.
const pushMock = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn() }),
  usePathname: () => '/dashboard/phishing/campaigns/new',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
let rerenderApp: () => void = () => undefined;
const originalPush = window.history.pushState.bind(window.history);
const originalReplace = window.history.replaceState.bind(window.history);
function render(ui: ReactElement) {
  // Efekty przy montowaniu (wyrównanie adresu) nie mogą renderować poprzedniego, odmontowanego widoku.
  rerenderApp = () => undefined;
  const view = rtlRender(ui);
  // Nowy element (cloneElement, we fragmencie także dzieci) - ten sam obiekt props dałby bailout Reacta, a Next renderuje stronę po
  // zmianie adresu.
  const fresh = (): ReactElement =>
    ui.type === Fragment
      ? // Bez Children.toArray/map - dodają klucze, a zmiana klucza odmontowałaby kreator (utrata stanu).
        cloneElement(ui, {}, ...([] as ReactNode[]).concat((ui.props as { children: ReactNode }).children).map((child) => (isValidElement(child) ? cloneElement(child) : child)))
      : cloneElement(ui);
  rerenderApp = () => view.rerender(fresh());
  return view;
}
// history.back()/forward(): jsdom zmienia adres i wysyła popstate - Next renderuje wtedy stronę z nowymi parametrami.
const onPopState = () => act(() => rerenderApp());
/** „Wstecz” w przeglądarce: adres zmienia się bez pushState, Next renderuje stronę z nowymi parametrami. */
function browserNavigate(search: string) {
  originalReplace(null, '', `/dashboard/phishing/campaigns/new${search}`);
  act(() => rerenderApp());
}

const template: PhishingTemplate = {
  id: 't1', scope: 'GLOBAL', key: 'kurier', name: 'Przesyłka kurierska', subject: 'Twoja paczka', bodyHtml: '<p><a href="{{trackingLink}}">Odbierz</a></p>',
  bodyPreview: 'Odbierz', lessonHtml: '<p>l</p>', senderName: 'Szybka Paczka', senderLocalPart: 'powiadomienia', senderAddress: 'powiadomienia@symulacje.example.test',
  sourceTemplateId: null, updatedAt: '2027-01-01T00:00:00.000Z',
};
const departments = [{ id: 'd1', name: 'Sprzedaż' }, { id: 'd2', name: 'IT' }];
const config: PhishingConfig = { transport: 'mailersend', configured: true, reason: null, senderDomain: 'symulacje.example.test', landingHost: 'landing.example.test', sendsRealMail: true };

const fetchMock = vi.fn();
function okJson(data: unknown) {
  return { ok: true, json: async () => data };
}

async function goToLaunchStep() {
  fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
  fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
  await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
}

describe('CampaignWizard', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string) => (url === '/api/phishing/campaigns/audience' ? okJson({ count: 5, limit: 5000 }) : okJson({ id: 'nowa' })));
    vi.stubGlobal('fetch', fetchMock);
    pushMock.mockReset();
    window.sessionStorage.clear();
    originalReplace(null, '', '/dashboard/phishing/campaigns/new');
    window.history.pushState = vi.fn((data: unknown, unused: string, url?: string | URL | null) => {
      originalPush(data, unused, url);
      rerenderApp();
    });
    window.history.replaceState = vi.fn((data: unknown, unused: string, url?: string | URL | null) => {
      originalReplace(data, unused, url);
      rerenderApp();
    });
    window.addEventListener('popstate', onPopState);
  });
  afterEach(() => {
    window.removeEventListener('popstate', onPopState);
    window.history.pushState = originalPush;
    window.history.replaceState = originalReplace;
    rerenderApp = () => undefined;
    vi.restoreAllMocks();
  });

  // „Dalej” zawsze aktywne (B-190 pkt d): bez kompletu danych zostaje na kroku i mówi, czego brakuje.
  it('krok 1: bez nazwy i szablonu „Dalej” pokazuje błędy przy polach i ustawia fokus na pierwszym', () => {
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);

    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    expect(screen.getByRole('heading', { name: 'Krok 1 z 4: Ustawienia kampanii' })).toBeInTheDocument();
    expect(screen.getByText('Podaj nazwę kampanii (co najmniej 2 znaki).')).toBeInTheDocument();
    expect(screen.getByLabelText('Nazwa kampanii')).toHaveFocus();
    expect(screen.getByLabelText('Nazwa kampanii')).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    expect(screen.getByText('Wybierz szablon wiadomości.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Przesyłka kurierska/ })).toHaveFocus();

    fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    // Nowy krok: nagłówek z fokusem, bez błędów z poprzedniego.
    expect(screen.getByRole('heading', { name: 'Krok 2 z 4: Odbiorcy' })).toHaveFocus();
  });

  it('w trakcie przeliczania odbiorców „Dalej” nie przepuszcza ze starą liczbą', async () => {
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
    fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());

    // Nowe grono: liczenie wisi (żądanie bez odpowiedzi), a stara liczba 5 nie może przepuścić dalej.
    fetchMock.mockImplementation(() => new Promise(() => {}));
    fireEvent.click(screen.getByRole('radio', { name: 'Wybrane działy' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'IT' }));
    expect(await screen.findByText('Liczenie odbiorców…')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    expect(screen.getByRole('heading', { name: 'Krok 2 z 4: Odbiorcy' })).toBeInTheDocument();
  });

  it('krok 2: podpowiedź trudności działów (D-242) - wszyscy / wybrane działy; nie trafia do kampanii', async () => {
    const withDifficulty = [
      { id: 'd1', name: 'Sprzedaż', simulationDifficulty: 'MEDIUM' as const },
      { id: 'd2', name: 'Finanse', simulationDifficulty: 'HARD' as const },
    ];
    render(<CampaignWizard templates={[template]} departments={withDifficulty} config={config} />);
    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
    fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());

    expect(screen.getByTestId('difficulty-hint')).toHaveTextContent('Trudność symulacji działów: Sprzedaż - Średnia, Finanse - Trudna.');
    fireEvent.click(screen.getByRole('radio', { name: 'Wybrane działy' }));
    expect(screen.queryByTestId('difficulty-hint')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Finanse' }));
    expect(screen.getByTestId('difficulty-hint')).toHaveTextContent('Trudność dla wybranych działów: Finanse - Trudna.');
    fireEvent.click(screen.getByRole('radio', { name: 'Wskazane osoby' }));
    expect(screen.queryByTestId('difficulty-hint')).toBeNull();

    const audienceCall = fetchMock.mock.calls.filter(([url]) => url === '/api/phishing/campaigns/audience').at(-1);
    expect(JSON.stringify(JSON.parse(audienceCall?.[1].body))).not.toMatch(/HARD|difficulty/i);
  });

  it('krok 2: bez trudności z API (starsze API) - bez linii podpowiedzi', async () => {
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
    fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
    expect(screen.queryByTestId('difficulty-hint')).toBeNull();
  });

  it('„Użyj” z galerii (D-295): initialTemplateId zaznacza szablon na starcie; identyfikator spoza listy jest ignorowany', () => {
    const other: PhishingTemplate = { ...template, id: 't2', name: 'Faktura do zapłaty' };
    const { unmount } = render(<CampaignWizard templates={[template, other]} departments={departments} config={config} initialTemplateId="t2" />);
    expect(screen.getByRole('radio', { name: /Faktura do zapłaty/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Przesyłka kurierska/ })).not.toBeChecked();
    unmount();
    window.sessionStorage.clear(); // szkic z pierwszego renderu zaznaczyłby t2

    render(<CampaignWizard templates={[template, other]} departments={departments} config={config} initialTemplateId="obcy" />);
    expect(screen.getByRole('radio', { name: /Faktura do zapłaty/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Przesyłka kurierska/ })).not.toBeChecked();
  });

  it('D-314/D-336: kroki poziomo w karcie z linią łączącą; szablony w siatce 2 kolumn z tagiem; „Dalej” przed podglądem', () => {
    const own: PhishingTemplate = { ...template, id: 't2', name: 'Własny szablon', scope: 'ORGANIZATION' };
    render(<CampaignWizard templates={[template, own]} departments={departments} config={config} />);

    const steps = screen.getByRole('navigation', { name: 'Kroki kreatora' });
    expect(steps.className.split(' ')).toEqual(expect.arrayContaining(['rounded-card', 'border', 'border-border']));
    // Linia za każdym krokiem poza ostatnim.
    const items = within(steps).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('span.h-px') !== null)).toEqual([true, true, true, false]);

    const grid = screen.getByRole('group', { name: 'Szablon wiadomości' });
    expect(grid.className.split(' ')).toEqual(expect.arrayContaining(['grid', 'sm:grid-cols-2']));
    expect(within(grid).getByText('Globalny')).toBeInTheDocument();
    expect(within(grid).getByText('Własny')).toBeInTheDocument();

    // Przyciski kroku poza regionem podglądu i przed nim w kolejności dokumentu (Tab nie przechodzi przez ramki podglądu).
    const preview = screen.getByRole('complementary', { name: 'Tak zobaczy to pracownik' });
    const next = screen.getByRole('button', { name: 'Dalej: odbiorcy' });
    expect(preview).not.toContainElement(next);
    expect(next.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('D-336: nagłówek ze ścieżką, „Wszystkie kampanie” i podtytułem „Krok N z 4 · …” zmieniającym się z krokiem', async () => {
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    const crumbs = screen.getByRole('navigation', { name: 'Ścieżka nawigacji' });
    expect(within(crumbs).getByText('Nowa kampania')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { level: 1, name: 'Nowa kampania' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wszystkie kampanie' })).toHaveAttribute('href', '/dashboard/phishing/campaigns');
    // Ten sam tekst co w szkielecie ładowania (stała w campaigns-url.ts).
    expect(screen.getByText(NEW_CAMPAIGN_FIRST_STEP)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
    fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    expect(await screen.findByText('Krok 2 z 4 · Wybierz, kto dostanie wiadomość')).toBeInTheDocument();
  });

  it('bez szablonów: informacja z linkiem do szablonów zamiast pustej listy', () => {
    render(<CampaignWizard templates={[]} departments={departments} config={config} />);
    expect(screen.getByRole('link', { name: 'Przejdź do szablonów' })).toHaveAttribute('href', '/dashboard/phishing/templates');
  });

  it('krok 2: liczba odbiorców pochodzi z serwera; tryb działów wymaga wyboru; 0 odbiorców blokuje dalej', async () => {
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
    fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));

    await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('radio', { name: 'Wybrane działy' }));
    expect(screen.getByText('Zaznacz co najmniej jeden dział.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    expect(screen.getByRole('heading', { name: 'Krok 2 z 4: Odbiorcy' })).toBeInTheDocument();
    expect(screen.getByText('Zaznacz co najmniej jeden dział.')).toHaveClass('text-danger');
    fetchMock.mockImplementation(async () => okJson({ count: 0, limit: 5000 }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'IT' }));
    await waitFor(() => expect(screen.getByText(/brak aktywnych pracowników/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    expect(screen.getByRole('heading', { name: 'Krok 2 z 4: Odbiorcy' })).toBeInTheDocument();
    const audienceCall = fetchMock.mock.calls.filter(([url]) => url === '/api/phishing/campaigns/audience').at(-1);
    expect(JSON.parse(audienceCall?.[1].body)).toEqual({ audience: { type: 'DEPARTMENTS', departmentIds: ['d2'] } });
  });

  it('krok 4: podgląd w sandboxowanym iframe, ostrzeżenie (odbiorcy, okno, nadawca, strona) i uruchomienie dopiero po potwierdzeniu', async () => {
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    await goToLaunchStep();

    const iframe = screen.getByTitle('Podgląd wiadomości');
    expect(iframe).toHaveAttribute('sandbox', '');
    expect(iframe.getAttribute('srcdoc')).toContain('href="#"');
    expect(iframe.getAttribute('srcdoc')).not.toContain('{{trackingLink}}');
    expect(screen.getByText(/powiadomienia@symulacje.example.test/, { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('landing.example.test')).toBeInTheDocument();
    const launch = screen.getByRole('button', { name: 'Uruchom kampanię' });
    expect(launch).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox', { name: /Rozumiem i uruchamiam/ }));
    fireEvent.click(launch);

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/dashboard/phishing/campaigns/nowa'));
    const post = fetchMock.mock.calls.find(([url, init]) => url === '/api/phishing/campaigns' && init?.method === 'POST');
    const body = JSON.parse(post?.[1].body);
    expect(body).toMatchObject({ name: 'Jesień', templateId: 't1', audience: { type: 'ALL' }, acknowledged: true });
    expect(new Date(body.windowEnd).getTime()).toBeGreaterThan(new Date(body.windowStart).getTime());
  });

  it('błąd API przy uruchomieniu jest pokazany i kreator zostaje', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === '/api/phishing/campaigns/audience' ? okJson({ count: 5, limit: 5000 }) : { ok: false, json: async () => ({ message: 'Wysyłka symulacji nie jest skonfigurowana.' }) },
    );
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    await goToLaunchStep();

    fireEvent.click(screen.getByRole('checkbox', { name: /Rozumiem i uruchamiam/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Uruchom kampanię' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('nie jest skonfigurowana');
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('transport nieskonfigurowany: ostrzeżenie i zablokowane uruchomienie; tryb testowy (log) jest oznaczony', async () => {
    const { unmount } = render(<CampaignWizard templates={[template]} departments={departments} config={{ ...config, transport: 'none', configured: false, reason: 'TRANSPORT_NOT_SELECTED', sendsRealMail: false }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('nie jest skonfigurowana');
    await goToLaunchStep();
    fireEvent.click(screen.getByRole('checkbox', { name: /Rozumiem i uruchamiam/ }));
    expect(screen.getByRole('button', { name: 'Uruchom kampanię' })).toBeDisabled();
    unmount();

    render(<CampaignWizard templates={[template]} departments={departments} config={{ ...config, transport: 'log', sendsRealMail: false }} />);
    expect(screen.getByText(/Tryb testowy: wiadomości NIE są wysyłane/)).toBeInTheDocument();
  });

  it('okno kampanii = czas ścienny w strefie ORGANIZACJI: 10:00 w Europe/Warsaw to 08:00 UTC także w przeglądarce w Los Angeles', async () => {
    const originalTz = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
      fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
      fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
      fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
      await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
      fireEvent.change(screen.getByLabelText('Początek okna'), { target: { value: '2031-09-20T10:00' } });
      fireEvent.change(screen.getByLabelText('Koniec okna'), { target: { value: '2031-09-20T12:30' } });
      expect(screen.getByText(/Godziny w strefie organizacji: Europe\/Warsaw/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
      expect(screen.getByText(/Wysyłka w oknie/)).toHaveTextContent(/20 wrz 2031, 10:00/); // podsumowanie w tej samej strefie co wejście
      fireEvent.click(screen.getByRole('checkbox', { name: /Rozumiem i uruchamiam/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Uruchom kampanię' }));

      await waitFor(() => expect(pushMock).toHaveBeenCalled());
      const post = fetchMock.mock.calls.find(([url, init]) => url === '/api/phishing/campaigns' && init?.method === 'POST');
      expect(JSON.parse(post?.[1].body)).toMatchObject({ windowStart: '2031-09-20T08:00:00.000Z', windowEnd: '2031-09-20T10:30:00.000Z' });
    } finally {
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    }
  });

  it('D-296: „Dalej: <krok>”, krok w adresie, „Wstecz” i wstecz w przeglądarce wracają do kroku bez utraty danych', async () => {
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
    fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Dalej: odbiorcy' }));
    expect(window.location.search).toBe('?krok=2');
    await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Dalej: okno wysyłki' }));
    expect(window.location.search).toBe('?krok=3');
    expect(screen.getByRole('button', { name: 'Dalej: podgląd i uruchomienie' })).toBeInTheDocument();

    // „Wstecz” cofa historię (bez nowego wpisu) - wstecz w przeglądarce prowadzi dalej do kroku 1, nie z powrotem do 3.
    const entries = window.history.length;
    fireEvent.click(screen.getByRole('button', { name: 'Wstecz' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Krok 2 z 4: Odbiorcy' })).toHaveFocus());
    expect(window.location.search).toBe('?krok=2');
    expect(window.history.length).toBe(entries);
    act(() => window.history.back());
    await waitFor(() => expect(window.location.search).toBe(''));
    expect(screen.getByRole('heading', { name: 'Krok 1 z 4: Ustawienia kampanii' })).toBeInTheDocument();
    act(() => window.history.forward());
    await waitFor(() => expect(window.location.search).toBe('?krok=2'));

    browserNavigate('');
    expect(screen.getByRole('heading', { name: 'Krok 1 z 4: Ustawienia kampanii' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nazwa kampanii')).toHaveValue('Jesień');
    expect(screen.getByRole('radio', { name: /Przesyłka kurierska/ })).toBeChecked();
    // „Dalej” w przeglądarce do osiągniętego kroku działa...
    browserNavigate('?krok=3');
    expect(screen.getByRole('heading', { name: 'Krok 3 z 4: Okno wysyłki' })).toBeInTheDocument();
  });

  it('D-296: adres nie omija walidacji - ?krok=4 bez danych zostaje na kroku 1 i wyrównuje adres', () => {
    originalReplace(null, '', '/dashboard/phishing/campaigns/new?krok=4&szablon=t1');
    render(<CampaignWizard templates={[template]} departments={departments} config={config} initialTemplateId="t1" />);
    expect(screen.getByRole('heading', { name: 'Krok 1 z 4: Ustawienia kampanii' })).toBeInTheDocument();
    expect(window.location.search).toBe('?szablon=t1');
  });

  it('D-296: lista kroków - ukończony krok pokazuje wybraną wartość i da się do niego wrócić, przyszły nie jest klikalny', async () => {
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    const steps = screen.getByRole('navigation', { name: 'Kroki kreatora' });
    expect(within(steps).queryAllByRole('button')).toHaveLength(0);
    // Bez podpowiedzi pod krokami (D-313) - tylko nazwy, pod ukończonym krokiem wybrana wartość.
    expect(steps).not.toHaveTextContent('Wybierz wiadomość');

    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
    fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));

    expect(within(steps).getByRole('listitem', { current: 'step' })).toHaveTextContent('Okno wysyłki');
    const back = within(steps).getByRole('button', { name: /Wróć do kroku: .*Szablon.*Przesyłka kurierska/ });
    expect(within(steps).getByRole('button', { name: /Wróć do kroku: .*Odbiorcy.*Wszyscy aktywni · 5 odbiorców/ })).toBeInTheDocument();
    // Krok 4 nie był osiągnięty - nie jest przyciskiem.
    expect(within(steps).queryByRole('button', { name: /Podgląd i uruchomienie/ })).toBeNull();

    fireEvent.click(back);
    expect(screen.getByRole('heading', { name: 'Krok 1 z 4: Ustawienia kampanii' })).toHaveFocus();
    // Zmiana danych wstecz zamyka dalsze kroki, dopóki krok nie jest znów poprawny.
    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: '' } });
    expect(within(steps).queryByRole('button', { name: /Okno wysyłki/ })).toBeNull();
    browserNavigate('?krok=3');
    expect(screen.getByRole('heading', { name: 'Krok 1 z 4: Ustawienia kampanii' })).toBeInTheDocument();
  });

  it('D-296: podgląd „Tak zobaczy to pracownik” - bez szablonu podpowiedź, z szablonem mail i lekcja w iframe sandbox', () => {
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    const preview = screen.getByRole('complementary', { name: 'Tak zobaczy to pracownik' });
    expect(within(preview).getByText('Wybierz szablon, żeby zobaczyć podgląd.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
    expect(within(preview).getByText('Twoja paczka')).toBeInTheDocument();
    expect(within(preview).getByText('powiadomienia@symulacje.example.test')).toBeInTheDocument();
    for (const title of ['Podgląd wiadomości', 'Podgląd lekcji']) {
      const frame = within(preview).getByTitle(title);
      expect(frame).toHaveAttribute('sandbox', '');
      expect(frame.getAttribute('srcdoc')).not.toContain('{{trackingLink}}');
    }
    // Telefon: podgląd zwinięty za przyciskiem.
    const toggle = within(preview).getByRole('button', { name: 'Pokaż podgląd' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(within(preview).getByRole('button', { name: 'Ukryj podgląd' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('D-296: szkic w sessionStorage to same identyfikatory i wraca po odświeżeniu; ?szablon= ma pierwszeństwo', async () => {
    const other: PhishingTemplate = { ...template, id: 't2', name: 'Faktura do zapłaty' };
    const { unmount } = render(<CampaignWizard templates={[template, other]} departments={departments} config={config} />);
    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Tajna nazwa' } });
    fireEvent.click(screen.getByRole('radio', { name: /Faktura do zapłaty/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Wybrane działy' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'IT' }));
    await waitFor(() => expect(JSON.parse(window.sessionStorage.getItem(WIZARD_DRAFT_KEY) ?? '{}')).toEqual({ templateId: 't2', audienceType: 'DEPARTMENTS', departmentIds: ['d2'] }));
    expect(window.sessionStorage.getItem(WIZARD_DRAFT_KEY)).not.toContain('Tajna');
    unmount();

    originalReplace(null, '', '/dashboard/phishing/campaigns/new');
    const second = render(<CampaignWizard templates={[template, other]} departments={departments} config={config} />);
    expect(await screen.findByRole('radio', { name: /Faktura do zapłaty/ })).toBeChecked();
    expect(screen.getByLabelText('Nazwa kampanii')).toHaveValue('');
    second.unmount();

    render(<CampaignWizard templates={[template, other]} departments={departments} config={config} initialTemplateId="t1" />);
    await waitFor(() => expect(screen.getByRole('radio', { name: /Przesyłka kurierska/ })).toBeChecked());
  });

  it('D-296: wyjście linkiem z wpisanymi danymi pyta o potwierdzenie; bez zmian i po uruchomieniu nie pyta', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    // „Wszystkie kampanie” w nagłówku kreatora (D-336) - ten sam strażnik co każdy link w aplikacji.
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    const link = screen.getByRole('link', { name: 'Wszystkie kampanie' });
    expect(fireEvent.click(link)).toBe(true);
    expect(confirmSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
    // Anulowane potwierdzenie = nawigacja zatrzymana (preventDefault).
    expect(fireEvent.click(link)).toBe(false);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);

    fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Rozumiem i uruchamiam/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Uruchom kampanię' }));
    await waitFor(() => expect(pushMock).toHaveBeenCalled());
    expect(window.sessionStorage.getItem(WIZARD_DRAFT_KEY)).toBeNull();
    confirmSpy.mockClear();
    expect(fireEvent.click(link)).toBe(true);
    expect(confirmSpy).not.toHaveBeenCalled();
    const unloadAfter = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadAfter);
    expect(unloadAfter.defaultPrevented).toBe(false);
  });

  it('D-296: potwierdzone wyjście usuwa szkic; zmiana grona po powrocie z kroku 4 zdejmuje potwierdzenie uruchomienia', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    await goToLaunchStep();
    fireEvent.click(screen.getByRole('checkbox', { name: /Rozumiem i uruchamiam/ }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Kroki kreatora' })).getByRole('button', { name: /Wróć do kroku: .*Odbiorcy/ }));
    expect(screen.getByRole('heading', { level: 2, name: /^Krok/ })).toHaveTextContent('Krok 2 z 4: Odbiorcy');
    fireEvent.click(screen.getByRole('radio', { name: 'Wybrane działy' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'IT' }));
    await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    expect(screen.getByRole('checkbox', { name: /Rozumiem i uruchamiam/ })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Uruchom kampanię' })).toBeDisabled();

    expect(window.sessionStorage.getItem(WIZARD_DRAFT_KEY)).not.toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Wszystkie kampanie' }));
    expect(confirmSpy).toHaveBeenCalled();
    expect(window.sessionStorage.getItem(WIZARD_DRAFT_KEY)).toBeNull();
  });

  it('krok 3: okno krótsze niż 10 minut blokuje dalej', async () => {
    render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
    fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
    fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));

    const start = screen.getByLabelText('Początek okna') as HTMLInputElement;
    fireEvent.change(screen.getByLabelText('Koniec okna'), { target: { value: start.value } });

    fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
    expect(screen.getByRole('heading', { name: 'Krok 3 z 4: Okno wysyłki' })).toBeInTheDocument();
    expect(screen.getByText(/od 10 minut do 30 dni/, { selector: 'p.text-danger' })).toBeInTheDocument();
  });

  describe('szkic na serwerze (D-357)', () => {
    const draft: CampaignDraft = {
      id: 'szkic1',
      name: 'Kampania wiosenna',
      templateId: 't1',
      audienceType: 'DEPARTMENTS',
      departmentIds: ['d2', 'usuniety-dzial'],
      users: [],
      windowStart: '2027-03-01T08:00:00.000Z',
      windowEnd: '2027-03-01T16:00:00.000Z',
      updatedAt: '2027-02-01T10:00:00.000Z',
    };
    const draftCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).startsWith('/api/phishing/campaign-drafts'));

    it('„Zapisz szkic” bez kompletu danych: POST z bieżącymi wyborami, potem PUT na ten sam szkic; komunikat w regionie status', async () => {
      fetchMock.mockImplementation(async (url: string) => (url === '/api/phishing/campaigns/audience' ? okJson({ count: 5, limit: 5000 }) : okJson({ id: 'szkic9' })));
      render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
      fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: '  Robocza  ' } });
      fireEvent.click(screen.getByRole('button', { name: 'Zapisz szkic' }));

      expect(await screen.findByText(/Szkic zapisany/)).toHaveAttribute('role', 'status');
      const [url, init] = draftCalls()[0];
      expect([url, init.method]).toEqual(['/api/phishing/campaign-drafts', 'POST']);
      // Okno domyślne („od zaraz”) nie jest wyborem administratora - do szkicu nie trafia.
      expect(JSON.parse(init.body)).toEqual({ name: 'Robocza', templateId: null, audience: { type: 'ALL' }, windowStart: null, windowEnd: null });
      // Pierwszy zapis: szkic w adresie (odświeżenie go wczyta), tytuł „Szkic kampanii”, pamięć karty wyczyszczona.
      expect(window.location.search).toBe('?szkic=szkic9');
      expect(screen.getByRole('heading', { level: 1, name: 'Szkic kampanii' })).toBeInTheDocument();
      expect(window.sessionStorage.getItem(WIZARD_DRAFT_KEY)).toBeNull();

      fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Zapisz szkic' }));
      await waitFor(() => expect(draftCalls()).toHaveLength(2));
      const [secondUrl, secondInit] = draftCalls()[1];
      expect([secondUrl, secondInit.method]).toEqual(['/api/phishing/campaign-drafts/szkic9', 'PUT']);
      expect(JSON.parse(secondInit.body)).toMatchObject({ name: 'Robocza', templateId: 't1' });
    });

    it('po zapisie wyjście nie ostrzega (do następnej zmiany); okno trafia do szkicu po dojściu do kroku 3; adres zachowuje krok', async () => {
      const leaving = () => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      };
      fetchMock.mockImplementation(async (url: string) => (url === '/api/phishing/campaigns/audience' ? okJson({ count: 5, limit: 5000 }) : okJson({ id: 'szkic9' })));
      render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
      fireEvent.change(screen.getByLabelText('Nazwa kampanii'), { target: { value: 'Jesień' } });
      fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
      expect(leaving()).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
      await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));

      fireEvent.click(screen.getByRole('button', { name: 'Zapisz szkic' }));
      await screen.findByText(/Szkic zapisany/);
      const body = JSON.parse(draftCalls()[0][1].body);
      expect(body.windowStart).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(body.windowEnd).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(window.location.search).toBe('?krok=3&szkic=szkic9');
      expect(screen.getByRole('heading', { name: 'Krok 3 z 4: Okno wysyłki' })).toBeInTheDocument();
      expect(leaving()).toBe(false);

      fireEvent.change(screen.getByLabelText('Koniec okna'), { target: { value: '2031-01-01T10:00' } });
      expect(leaving()).toBe(true);
    });

    it('wybory szkicu nie przechodzą do następnej „Nowej kampanii” przez pamięć karty', () => {
      window.sessionStorage.setItem(WIZARD_DRAFT_KEY, JSON.stringify({ templateId: 't1', audienceType: 'DEPARTMENTS', departmentIds: ['d1'] }));
      const { unmount } = render(<CampaignWizard templates={[template]} departments={departments} config={config} draft={draft} />);
      expect(window.sessionStorage.getItem(WIZARD_DRAFT_KEY)).toBeNull();
      unmount();

      originalReplace(null, '', '/dashboard/phishing/campaigns/new');
      render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
      expect(screen.getByRole('heading', { level: 1, name: 'Nowa kampania' })).toBeInTheDocument();
      expect(screen.getByLabelText('Nazwa kampanii')).toHaveValue('');
      expect(screen.getByRole('radio', { name: /Przesyłka kurierska/ })).not.toBeChecked();
    });

    it('błąd zapisu szkicu: komunikat z API, kreator zostaje, kolejny zapis znów POST', async () => {
      fetchMock.mockImplementation(async (url: string) =>
        url === '/api/phishing/campaigns/audience' ? okJson({ count: 5, limit: 5000 }) : { ok: false, json: async () => ({ message: 'Można mieć najwyżej 20 szkiców kampanii. Usuń niepotrzebny szkic.' }) },
      );
      render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
      fireEvent.click(screen.getByRole('button', { name: 'Zapisz szkic' }));
      expect(await screen.findByText(/najwyżej 20 szkiców/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Zapisz szkic' }));
      await waitFor(() => expect(draftCalls()).toHaveLength(2));
      expect(draftCalls()[1][1].method).toBe('POST');
    });

    it('wczytany szkic: pola z serwera (usunięty dział pominięty), tytuł „Szkic kampanii”, pamięć karty go nie nadpisuje', async () => {
      window.sessionStorage.setItem(WIZARD_DRAFT_KEY, JSON.stringify({ templateId: null, audienceType: 'ALL', departmentIds: ['d1'] }));
      render(<CampaignWizard templates={[template]} departments={departments} config={config} draft={draft} timeZone="Europe/Warsaw" />);
      expect(screen.getByRole('heading', { level: 1, name: 'Szkic kampanii' })).toBeInTheDocument();
      expect(screen.getByLabelText('Nazwa kampanii')).toHaveValue('Kampania wiosenna');
      expect(screen.getByRole('radio', { name: /Przesyłka kurierska/ })).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
      expect(screen.getByRole('radio', { name: 'Wybrane działy' })).toBeChecked();
      expect(screen.getByRole('checkbox', { name: 'IT' })).toBeChecked();
      expect(screen.getByRole('checkbox', { name: 'Sprzedaż' })).not.toBeChecked();
      await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
      expect(screen.getByLabelText('Początek okna')).toHaveValue('2027-03-01T09:00');
      expect(screen.getByLabelText('Koniec okna')).toHaveValue('2027-03-01T17:00');

      // Zapis od razu nadpisuje wczytany szkic.
      fireEvent.click(screen.getByRole('button', { name: 'Zapisz szkic' }));
      await waitFor(() => expect(draftCalls()).toHaveLength(1));
      expect([draftCalls()[0][0], draftCalls()[0][1].method]).toEqual(['/api/phishing/campaign-drafts/szkic1', 'PUT']);
      expect(JSON.parse(draftCalls()[0][1].body).audience).toEqual({ type: 'DEPARTMENTS', departmentIds: ['d2'] });
    });

    it('wskazane osoby ze szkicu są wybrane; szablon spoza listy i niepełne okno są pomijane', () => {
      render(
        <CampaignWizard
          templates={[template]}
          departments={departments}
          config={config}
          draft={{ ...draft, templateId: 'usuniety', audienceType: 'USERS', departmentIds: [], users: [{ id: 'u1', email: 'ola@firma-demo.test', firstName: 'Ola', lastName: 'Nowak' }], windowEnd: null }}
        />,
      );
      expect(screen.getByRole('radio', { name: /Przesyłka kurierska/ })).not.toBeChecked();
      fireEvent.click(screen.getByRole('radio', { name: /Przesyłka kurierska/ }));
      fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
      expect(screen.getByRole('radio', { name: 'Wskazane osoby' })).toBeChecked();
      expect(screen.getByText('Wybrane (1)')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Usuń ola@firma-demo.test' })).toBeInTheDocument();
    });

    it('uruchomienie kampanii ze szkicu wysyła draftId (API usuwa szkic); bez szkicu pola nie ma', async () => {
      const { unmount } = render(<CampaignWizard templates={[template]} departments={departments} config={config} draft={{ ...draft, audienceType: 'ALL', departmentIds: [], windowStart: null, windowEnd: null }} />);
      fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
      await waitFor(() => expect(screen.getByText('Odbiorców: 5')).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
      fireEvent.click(screen.getByRole('button', { name: /^Dalej/ }));
      fireEvent.click(screen.getByRole('checkbox', { name: /Rozumiem/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Uruchom kampanię' }));
      await waitFor(() => expect(pushMock).toHaveBeenCalled());
      const launchCall = fetchMock.mock.calls.find(([url]) => url === '/api/phishing/campaigns');
      expect(JSON.parse(launchCall![1].body)).toMatchObject({ name: 'Kampania wiosenna', draftId: 'szkic1' });
      unmount();

      fetchMock.mockClear();
      pushMock.mockReset();
      originalReplace(null, '', '/dashboard/phishing/campaigns/new');
      render(<CampaignWizard templates={[template]} departments={departments} config={config} />);
      await goToLaunchStep();
      fireEvent.click(screen.getByRole('checkbox', { name: /Rozumiem/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Uruchom kampanię' }));
      await waitFor(() => expect(pushMock).toHaveBeenCalled());
      expect(JSON.parse(fetchMock.mock.calls.find(([url]) => url === '/api/phishing/campaigns')![1].body)).not.toHaveProperty('draftId');
    });
  });
});

describe('wizard-state (D-296)', () => {
  it('krok z adresu: 1..4 -> 0..3, reszta -> 0; adres zachowuje inne parametry', () => {
    expect([null, '', '0', '1', '2', '4', '9', '2a', '-1'].map(parseWizardStep)).toEqual([0, 0, 0, 0, 1, 3, 3, 0, 0]);
    expect(wizardStepSearch('?szablon=t1', 2)).toBe('?szablon=t1&krok=3');
    expect(wizardStepSearch('?szablon=t1&krok=3', 0)).toBe('?szablon=t1');
    expect(wizardStepSearch('', 0)).toBe('');
  });

  it('szkic: zły JSON, obce pola i identyfikatory spoza list są odrzucane', () => {
    expect(parseWizardDraft(null, ['t1'], ['d1'])).toBeNull();
    expect(parseWizardDraft('{zly', ['t1'], ['d1'])).toBeNull();
    expect(parseWizardDraft(JSON.stringify({ templateId: 'obcy', audienceType: 'HACK', departmentIds: ['d1', 'd1', 'obcy', 5], name: 'x' }), ['t1'], ['d1'])).toEqual({
      templateId: null,
      audienceType: 'ALL',
      departmentIds: ['d1'],
    });
  });
});
