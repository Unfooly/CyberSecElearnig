import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import SettingsClient, { organizationInitials, type SettingsClientProps } from './SettingsClient';
import type { OrganizationOverview } from '@/lib/organization';
import { Role } from '@cyberszkolo/shared';

const pushMock = vi.fn();
const refreshMock = vi.fn();
// useSearchParams jak w Next 14.2: odczyt bieżącego adresu (także po natywnym pushState) przy każdym renderze.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const BASE: OrganizationOverview = {
  id: 'o1',
  name: 'Acme',
  status: 'ACTIVE',
  selfJoinEnabled: false,
  billing: {
    legalName: 'Acme Sp. z o.o.',
    taxId: '5260250274',
    addressLine: 'ul. Długa 5',
    postalCode: '80-001',
    city: 'Gdańsk',
    country: 'PL',
  },
  domain: {
    name: 'acme.pl',
    verified: true,
    verifiedAt: '2027-01-01T00:00:00.000Z',
    lastCheckedAt: null,
    txtRecord: { type: 'TXT', host: '_unfooly-verify.acme.pl', value: 'unfooly-verify=abc' },
  },
};

/** Adres zgodny z sekcją startową (jak przy wejściu na /dashboard/settings?sekcja=...). */
function atSection(section: string) {
  window.history.replaceState(null, '', `/dashboard/settings?sekcja=${section}`);
}

function renderSettings(props: Partial<SettingsClientProps> = {}) {
  atSection(props.initialSection ?? 'organizacja');
  return render(
    <SettingsClient organization={BASE} initialSection="organizacja" remindersEnabled={true} personalResults={null} history={null} {...props} />,
  );
}

/** Zakładki wg makiety D-356. */
const TAB_LABELS = ['Organizacja', 'Pracownicy', 'Powiadomienia', 'Prywatność wyników', 'Bezpieczeństwo i integracje', 'Twoje konto'];

const ok = (body: unknown) => ({ ok: true, json: async () => body });
const fail = (body: unknown) => ({ ok: false, json: async () => body });
const nav = (name: string) => screen.getByRole('link', { name });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Zapisz zmiany' }));

beforeEach(() => {
  pushMock.mockClear();
  refreshMock.mockClear();
  window.history.replaceState(null, '', '/dashboard/settings');
});
afterEach(() => vi.unstubAllGlobals());

describe('SettingsClient v3: sekcje w adresie (?sekcja=)', () => {
  it('nawigacja to linki z href ?sekcja=, aktywna ma aria-current; jedna h1, h2 sekcji', () => {
    renderSettings({ initialSection: 'pracownicy' });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(nav('Organizacja')).toHaveAttribute('href', '?sekcja=organizacja');
    expect(nav('Prywatność wyników')).toHaveAttribute('href', '?sekcja=prywatnosc');
    expect(nav('Pracownicy')).toHaveAttribute('aria-current', 'page');
    expect(nav('Organizacja')).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('heading', { level: 2, name: 'Pracownicy' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Organizacja' })).not.toBeInTheDocument();
  });

  it('po kliknięciu sekcji fokus na jej nagłówku (sr-only, D-304) - czytnik ekranu ogłasza, gdzie jesteś', async () => {
    renderSettings();
    fireEvent.click(nav('Pracownicy'));
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Pracownicy' })).toHaveFocus());
    expect(screen.getByRole('heading', { level: 2, name: 'Pracownicy' }).className).toContain('sr-only');
  });

  it.each([
    ['organizacja', true],
    ['pracownicy', true],
    ['powiadomienia', true],
    ['prywatnosc', false],
    ['konto', false],
  ] as const)('karta „Historia zmian” w sekcji %s: %s', (section, shown) => {
    renderSettings({ initialSection: section, history: { items: [], nextCursor: null } });
    expect(screen.queryByRole('region', { name: 'Historia zmian' }) !== null).toBe(shown);
  });

  it('historia niedostępna: karta z komunikatem przy ACTIVE, bez karty przy PENDING', () => {
    const { unmount } = renderSettings({ history: null });
    expect(screen.getByRole('region', { name: 'Historia zmian' })).toHaveTextContent('Nie udało się wczytać historii zmian');
    unmount();
    renderSettings({ history: null, organization: { ...BASE, status: 'PENDING_DOMAIN_VERIFICATION', domain: { ...BASE.domain!, verified: false, verifiedAt: null } } });
    expect(screen.queryByRole('region', { name: 'Historia zmian' })).toBeNull();
  });

  it('klik w sekcję zmienia widok i adres (pushState); wstecz (popstate) wraca do poprzedniej sekcji', () => {
    renderSettings();
    fireEvent.click(nav('Powiadomienia'));
    expect(window.location.search).toBe('?sekcja=powiadomienia');
    expect(screen.getByRole('heading', { level: 2, name: 'Powiadomienia' })).toBeInTheDocument();
    expect(nav('Powiadomienia')).toHaveAttribute('aria-current', 'page');

    act(() => {
      window.history.replaceState(null, '', '/dashboard/settings?sekcja=organizacja');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByRole('heading', { level: 2, name: 'Organizacja' })).toBeInTheDocument();
  });

  it('Ctrl+klik i środkowy przycisk zostawione przeglądarce (nowa karta) - widok się nie zmienia', () => {
    renderSettings();
    // Stan defaultPrevented po obsłudze Reacta (korzeń) - potem blokada domyślnej akcji, bo jsdom nie umie otworzyć nowej karty.
    const seen: boolean[] = [];
    const record = (event: Event) => {
      seen.push(event.defaultPrevented);
      event.preventDefault();
    };
    document.addEventListener('click', record);
    nav('Pracownicy').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    nav('Pracownicy').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 1 }));
    document.removeEventListener('click', record);
    expect(seen).toEqual([false, false]);
    expect(screen.getByRole('heading', { level: 2, name: 'Organizacja' })).toBeInTheDocument();
  });

  it('popstate z nieznaną wartością → organizacja', () => {
    renderSettings({ initialSection: 'konto' });
    act(() => {
      window.history.replaceState(null, '', '/dashboard/settings?sekcja=xyz');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByRole('heading', { level: 2, name: 'Organizacja' })).toBeInTheDocument();
  });
});

describe('SettingsClient v3: zapis', () => {
  it('klik „Zapisz” bez zmian nie wysyła żądania i pokazuje komunikat; „Anuluj” ukryte', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderSettings();
    expect(screen.queryByRole('button', { name: 'Anuluj' })).not.toBeInTheDocument();
    save();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('Brak zmian do zapisania')).toHaveAttribute('aria-live', 'polite');
  });

  it('zmiana strefy zostaje lokalna do „Zapisz”; „Anuluj” przywraca; zapis wysyła PATCH z samą strefą i pokazuje „Zapisano”', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ ...BASE, timezone: 'Europe/London' }));
    vi.stubGlobal('fetch', fetchMock);
    renderSettings();
    const select = screen.getByLabelText('Strefa czasowa') as HTMLSelectElement;
    expect(select.value).toBe('Europe/Warsaw');

    fireEvent.change(select, { target: { value: 'Europe/Berlin' } });
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect((screen.getByLabelText('Strefa czasowa') as HTMLSelectElement).value).toBe('Europe/Warsaw');

    fireEvent.change(screen.getByLabelText('Strefa czasowa'), { target: { value: 'Europe/London' } });
    save();
    expect(await screen.findByText('Zapisano')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/organization/settings', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ timezone: 'Europe/London' }) }));
    expect(screen.queryByRole('button', { name: 'Anuluj' })).not.toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalled();
  });

  it('Pracownicy: przełączniki zapisane jednym PATCH po „Zapisz” (API zapisuje kilka pól naraz)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ selfJoinEnabled: true, leaderboardEnabled: false }));
    vi.stubGlobal('fetch', fetchMock);
    renderSettings({ initialSection: 'pracownicy' });
    // B-190: samodzielne dołączanie jeszcze nie działa - opis musi to mówić (D-313).
    expect(screen.getByRole('switch', { name: 'Pozwól pracownikom dołączać samodzielnie' })).toHaveAccessibleDescription(/Zacznie działać wkrótce/);
    // D-356: logowanie Microsoft i dodatek Outlooka (z oceną AI) są w „Bezpieczeństwie i integracjach”.
    const section = screen.getByRole('region', { name: 'Pracownicy' });
    expect(within(section).queryByRole('switch', { name: 'Ocena AI w „Sprawdź maila”' })).toBeNull();

    fireEvent.click(screen.getByRole('switch', { name: 'Pozwól pracownikom dołączać samodzielnie' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    expect(fetchMock).not.toHaveBeenCalled();
    save();

    expect(await screen.findByText('Zapisano')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ selfJoinEnabled: true, leaderboardEnabled: false });
  });

  it('Bezpieczeństwo i integracje: ocena AI zapisywana po „Zapisz” (tylko to pole)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ mailAnalysisAiEnabled: true }));
    vi.stubGlobal('fetch', fetchMock);
    renderSettings({ initialSection: 'bezpieczenstwo' });
    fireEvent.click(screen.getByRole('switch', { name: 'Ocena AI w „Sprawdź maila”' }));
    expect(fetchMock).not.toHaveBeenCalled();
    save();

    expect(await screen.findByText('Zapisano')).toBeInTheDocument();
    const patches = fetchMock.mock.calls.filter(([url]) => url === '/api/organization/settings');
    expect(patches).toHaveLength(1);
    expect(JSON.parse(patches[0][1].body)).toEqual({ mailAnalysisAiEnabled: true });
  });

  it('podczas zapisu „Zapisywanie…”, drugi klik nie wysyła drugiego żądania', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    const fetchMock = vi.fn().mockReturnValue(new Promise((r) => (resolve = r)));
    vi.stubGlobal('fetch', fetchMock);
    renderSettings({ initialSection: 'pracownicy' });
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    save();
    const busy = screen.getByRole('button', { name: /Zapisywanie…/ });
    fireEvent.click(busy);
    fireEvent.click(busy);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => resolve(ok({ leaderboardEnabled: false })));
    expect(await screen.findByText('Zapisano')).toBeInTheDocument();
  });

  it('błąd API: komunikat przy polu, fokus na pierwszym błędnym polu, zmiana zostaje do ponowienia', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fail({ message: ['Nieprawidłowa strefa czasowa'] })));
    renderSettings();
    fireEvent.change(screen.getByLabelText('Strefa czasowa'), { target: { value: 'UTC' } });
    save();

    const select = screen.getByLabelText('Strefa czasowa');
    await waitFor(() => expect(select).toHaveFocus());
    expect(screen.getByText('Nieprawidłowa strefa czasowa')).toHaveAttribute('id', 'ustawienia-strefa-blad');
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect((select as HTMLSelectElement).value).toBe('UTC');
    expect(screen.getByText(/Nie wszystko zapisano/)).toBeInTheDocument();
  });

  it('awaria sieci: komunikat mówi, co zrobić', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('net')));
    renderSettings({ initialSection: 'pracownicy' });
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    save();
    expect(await screen.findByText(/Sprawdź połączenie i kliknij „Zapisz zmiany” ponownie/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' })).not.toBeChecked();
  });

  it('Powiadomienia: przypomnienia zapisywane PUT dopiero po „Zapisz”', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ remindersEnabled: false }));
    vi.stubGlobal('fetch', fetchMock);
    renderSettings({ initialSection: 'powiadomienia' });
    fireEvent.click(screen.getByRole('switch', { name: 'Wysyłaj przypomnienia e-mailem' }));
    expect(fetchMock).not.toHaveBeenCalled();
    save();
    expect(await screen.findByText('Zapisano')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/course-assignments/settings', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ remindersEnabled: false }) }));
  });

  it('przypomnienia: błąd API (albo ciało bez remindersEnabled) - komunikat przy przełączniku i fokus na nim', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok({})));
    renderSettings({ initialSection: 'powiadomienia' });
    const toggle = screen.getByRole('switch', { name: 'Wysyłaj przypomnienia e-mailem' });
    fireEvent.click(toggle);
    save();
    await waitFor(() => expect(toggle).toHaveFocus());
    expect(screen.getByText('Nie udało się zapisać przypomnień. Spróbuj ponownie za chwilę.')).toHaveAttribute('id', 'ustawienia-przypomnienia-blad');
    expect(toggle).toHaveAttribute('aria-invalid', 'true');
    expect(toggle).not.toBeChecked();
  });

  it('API zwraca inną (kanoniczną) wartość niż wysłana - zapisane i widoczne jest to, co potwierdziło API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok({ timezone: 'UTC' })));
    renderSettings();
    fireEvent.change(screen.getByLabelText('Strefa czasowa'), { target: { value: 'Europe/London' } });
    save();
    expect(await screen.findByText('Zapisano')).toBeInTheDocument();
    expect((screen.getByLabelText('Strefa czasowa') as HTMLSelectElement).value).toBe('UTC');
    expect(screen.queryByRole('button', { name: 'Anuluj' })).not.toBeInTheDocument();
  });

  it('zmiana pola w trakcie zapisu nie jest nadpisywana potwierdzoną starą wartością', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise((r) => (resolve = r))));
    renderSettings({ initialSection: 'pracownicy' });
    const toggle = screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' });
    fireEvent.click(toggle); // true → false, wysłane
    save();
    fireEvent.click(toggle); // z powrotem true w trakcie zapisu
    await act(async () => resolve(ok({ leaderboardEnabled: false })));
    expect(await screen.findByText('Zapisano')).toBeInTheDocument();
    expect(toggle).toBeChecked();
    expect(screen.getByRole('button', { name: 'Anuluj' })).toBeInTheDocument();
  });

  it('sukces z nieoczekiwanym ciałem odpowiedzi nie cofa przełącznika', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok({})));
    renderSettings({ initialSection: 'pracownicy' });
    fireEvent.click(screen.getByRole('switch', { name: 'Pozwól pracownikom dołączać samodzielnie' }));
    save();
    expect(await screen.findByText('Zapisano')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Pozwól pracownikom dołączać samodzielnie' })).toBeChecked();
  });
});

describe('SettingsClient v3: niezapisane zmiany', () => {
  it('przejście do innej sekcji pyta; „Zostań” zostawia zmianę, „Odrzuć zmiany” przechodzi i ją cofa', () => {
    renderSettings({ initialSection: 'pracownicy' });
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    fireEvent.click(nav('Organizacja'));

    expect(screen.getByRole('dialog', { name: 'Masz niezapisane zmiany' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zostań' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' })).not.toBeChecked();

    fireEvent.click(nav('Organizacja'));
    fireEvent.click(screen.getByRole('button', { name: 'Odrzuć zmiany' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Organizacja' })).toBeInTheDocument();
    fireEvent.click(nav('Pracownicy'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' })).toBeChecked();
  });

  it('link poza ustawieniami pyta przed wyjściem; po potwierdzeniu przechodzi routerem', () => {
    atSection('pracownicy');
    render(
      <>
        <a href="/dashboard">Dashboard</a>
        <SettingsClient organization={BASE} initialSection="pracownicy" remindersEnabled={true} personalResults={null} history={null} />
      </>,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }));
    expect(screen.getByRole('dialog', { name: 'Masz niezapisane zmiany' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Odrzuć zmiany' }));
    expect(pushMock).toHaveBeenCalledWith('/dashboard');
  });

  it('wstecz z niezapisanymi zmianami: pytanie; „Zostań” przywraca adres bieżącej sekcji', () => {
    renderSettings({ initialSection: 'pracownicy' });
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    act(() => {
      window.history.replaceState(null, '', '/dashboard/settings?sekcja=organizacja');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByRole('dialog', { name: 'Masz niezapisane zmiany' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Pracownicy' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zostań' }));
    expect(window.location.search).toBe('?sekcja=pracownicy');
    expect(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' })).not.toBeChecked();
  });

  it('wstecz z niezapisanymi zmianami → „Odrzuć zmiany”: sekcja z adresu, bez nowego wpisu w historii', () => {
    renderSettings({ initialSection: 'pracownicy' });
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    act(() => {
      window.history.replaceState(null, '', '/dashboard/settings?sekcja=organizacja');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    const length = window.history.length;
    fireEvent.click(screen.getByRole('button', { name: 'Odrzuć zmiany' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Organizacja' })).toBeInTheDocument();
    expect(window.location.search).toBe('?sekcja=organizacja');
    expect(window.history.length).toBe(length);
  });

  it('Prywatność: wpisane uzasadnienie → inna sekcja pyta; „Odrzuć” czyści pole, a stan ustawienia zostaje aktualny', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok({ personalResultsEnabled: false, justification: null, changedByEmail: 'a@firma.pl', updatedAt: '2027-01-02T10:00:00Z' }))
      .mockResolvedValueOnce(ok([]));
    vi.stubGlobal('fetch', fetchMock);
    renderSettings({
      initialSection: 'prywatnosc',
      personalResults: {
        settings: { personalResultsEnabled: true, justification: 'Weryfikacja skuteczności szkoleń.', changedByEmail: 'a@firma.pl', updatedAt: '2027-01-01T10:00:00Z' },
        audit: [],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Wyłącz wyniki osobowe' }));
    expect(await screen.findByText('Wyłączone')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Uzasadnienie włączenia/), { target: { value: 'coś wpisanego' } });
    fireEvent.click(nav('Organizacja'));
    fireEvent.click(screen.getByRole('button', { name: 'Odrzuć zmiany' }));
    fireEvent.click(nav('Prywatność wyników'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Wyłączone')).toBeInTheDocument();
    expect(screen.getByLabelText(/Uzasadnienie włączenia/)).toHaveValue('');
  });

  it('strażnik linków: download, target=_blank, inna domena i Ctrl+klik nie są przechwytywane; bez zmian link działa normalnie', () => {
    atSection('pracownicy');
    render(
      <>
        <a href="/plik.csv" download>
          Pobierz
        </a>
        <a href="/dashboard" target="_blank">
          Nowa karta
        </a>
        <a href="https://example.com/x">Obca</a>
        <a href="/dashboard">Panel</a>
        <SettingsClient organization={BASE} initialSection="pracownicy" remindersEnabled={true} personalResults={null} history={null} />
      </>,
    );
    const seen: boolean[] = [];
    const record = (event: Event) => {
      seen.push(event.defaultPrevented);
      event.preventDefault();
    };
    document.addEventListener('click', record);
    // Bez zmian: zwykły link nie jest przechwytywany.
    fireEvent.click(screen.getByRole('link', { name: 'Panel' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    seen.length = 0;
    fireEvent.click(screen.getByRole('link', { name: 'Pobierz' }));
    fireEvent.click(screen.getByRole('link', { name: 'Nowa karta' }));
    fireEvent.click(screen.getByRole('link', { name: 'Obca' }));
    fireEvent.click(screen.getByRole('link', { name: 'Panel' }), { ctrlKey: true });
    document.removeEventListener('click', record);
    expect(seen).toEqual([false, false, false, false]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('nawigacja Next na tę samą trasę bez ?sekcja= (menu „Ustawienia”) po przejściu do innej sekcji → Organizacja', () => {
    const props = { organization: BASE, initialSection: 'organizacja' as const, remindersEnabled: true, personalResults: null, history: null };
    const { rerender } = renderSettings(props);
    fireEvent.click(nav('Pracownicy'));
    expect(screen.getByRole('heading', { level: 2, name: 'Pracownicy' })).toBeInTheDocument();
    // Router Next zmienia adres i renderuje stronę ponownie z tym samym initialSection co przy wejściu.
    window.history.pushState(null, '', '/dashboard/settings');
    rerender(<SettingsClient {...props} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Organizacja' })).toBeInTheDocument();
    expect(nav('Organizacja')).toHaveAttribute('aria-current', 'page');
  });

  it('zmiana adresu z niezapisanymi zmianami nie przełącza widoku po cichu', () => {
    const props = { organization: BASE, initialSection: 'pracownicy' as const, remindersEnabled: true, personalResults: null, history: null };
    const { rerender } = renderSettings(props);
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    window.history.pushState(null, '', '/dashboard/settings?sekcja=konto');
    rerender(<SettingsClient {...props} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Pracownicy' })).toBeInTheDocument();
  });

  it('w trakcie zapisu zmiana sekcji czeka (wynik trafia do właściwej sekcji)', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise((r) => (resolve = r))));
    renderSettings({ initialSection: 'pracownicy' });
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    save();
    fireEvent.click(nav('Organizacja'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Pracownicy' })).toBeInTheDocument();
    await act(async () => resolve(ok({ leaderboardEnabled: false })));
    expect(await screen.findByText('Zapisano')).toBeInTheDocument();
  });

  it('beforeunload blokowane tylko przy niezapisanych zmianach', () => {
    renderSettings({ initialSection: 'pracownicy' });
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });
});

describe('SettingsClient v3: treść sekcji', () => {
  it('Organizacja: dane firmy tylko do odczytu, domena ze stanem, bez danych - komunikat', () => {
    const { unmount } = renderSettings();
    expect(screen.getByLabelText('Pełna nazwa firmy')).toHaveValue('Acme Sp. z o.o.');
    expect(screen.getByLabelText('NIP')).toHaveValue('5260250274');
    expect(screen.getByLabelText('Adres')).toHaveValue('ul. Długa 5, 80-001 Gdańsk');
    expect(screen.getByLabelText('Kraj')).toHaveValue('Polska');
    expect(screen.getByLabelText('NIP')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Domena')).toHaveValue('acme.pl');
    expect(screen.getByLabelText('Domena')).toHaveAttribute('translate', 'no');
    expect(screen.getByText('zweryfikowana')).toBeInTheDocument();
    // B-190: strefa czasowa jeszcze nie działa na ekranach - opis musi to mówić (D-313 skrócił, nie usunął).
    expect(screen.getByLabelText('Strefa czasowa')).toHaveAccessibleDescription(/Na razie aplikacja pokazuje czas w strefie .*zacznie obowiązywać wkrótce/);
    unmount();

    renderSettings({ organization: { ...BASE, billing: null } });
    // D-318: jedno zdanie jako opis pola „Nazwa wyświetlana”, bez osobnej linii „Zmiana danych firmy”.
    expect(screen.getByLabelText('Nazwa wyświetlana')).toHaveValue('Acme');
    expect(screen.getByLabelText('Nazwa wyświetlana')).toHaveAccessibleDescription('Brak danych rejestrowych. Aby je uzupełnić, napisz do nas.');
    expect(screen.queryByText('Zmiana danych firmy: napisz do nas.')).toBeNull();
  });

  it('Organizacja (D-356): nazwa tylko do odczytu, logo - inicjały i nieaktywne „Prześlij logo” z „Wkrótce”', () => {
    renderSettings({ organization: { ...BASE, name: 'Firma Demo' } });
    expect(screen.getByLabelText('Nazwa wyświetlana')).toHaveAttribute('readonly');
    expect(screen.getByText('FD')).toHaveAttribute('aria-hidden', 'true');
    const upload = screen.getByRole('button', { name: 'Prześlij logo' });
    expect(upload).toBeDisabled();
    expect(upload).toHaveAccessibleDescription('Własne logo w raportach PDF dodamy wkrótce.');
    expect(within(screen.getByRole('group', { name: 'Logo organizacji' })).getByText('Wkrótce')).toBeInTheDocument();
  });

  it('Pracownicy (D-356): „Zapisz zmiany” w karcie „Dołączanie i widoczność”', () => {
    renderSettings({ initialSection: 'pracownicy' });
    const card = screen.getByRole('heading', { level: 3, name: 'Dołączanie i widoczność' }).closest('[data-settings-section]') as HTMLElement;
    expect(within(card).getByRole('button', { name: 'Zapisz zmiany' })).toBeInTheDocument();
  });

  it('Bezpieczeństwo i integracje: niezapisana ocena AI → inna zakładka pyta; „Odrzuć zmiany” cofa przełącznik', () => {
    renderSettings({ initialSection: 'bezpieczenstwo' });
    fireEvent.click(screen.getByRole('switch', { name: 'Ocena AI w „Sprawdź maila”' }));
    fireEvent.click(nav('Pracownicy'));
    expect(screen.getByRole('dialog', { name: 'Masz niezapisane zmiany' })).toHaveTextContent('„Bezpieczeństwo i integracje”');
    fireEvent.click(screen.getByRole('button', { name: 'Odrzuć zmiany' }));
    expect(nav('Pracownicy')).toHaveAttribute('aria-current', 'page');
    fireEvent.click(nav('Bezpieczeństwo i integracje'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Ocena AI w „Sprawdź maila”' })).not.toBeChecked();
  });

  it.each([
    ['Firma Demo', 'FD'],
    ['  acme  ', 'AC'],
    ['Żabka i Spółka', 'ŻI'],
    ['X', 'X'],
    ['a\tb', 'AB'],
    // Znak spoza BMP (para surogatów) nie jest przecinany w połowie.
    ['𝐀cme Corp', '𝐀C'],
    ['', ''],
  ])('inicjały organizacji: „%s” → „%s”', (name, initials) => {
    expect(organizationInitials(name)).toBe(initials);
  });

  it('domena niezweryfikowana: przełącznik dołączania zablokowany, link do weryfikacji, wyjaśnienie', () => {
    const organization = { ...BASE, domain: { ...BASE.domain!, verified: false, verifiedAt: null } };
    const { unmount } = renderSettings({ organization });
    expect(screen.getByRole('link', { name: 'Zweryfikuj domenę' })).toHaveAttribute('href', '/onboarding');
    // D-314: bursztynowa pigułka stanu domeny w polu.
    expect(screen.getByText('czeka na weryfikację').className).toMatch(/text-warning-ink/);
    unmount();
    renderSettings({ organization, initialSection: 'pracownicy' });
    expect(screen.getByRole('switch', { name: 'Pozwól pracownikom dołączać samodzielnie' })).toBeDisabled();
    expect(screen.getByText(/dostępna po zweryfikowaniu domeny/i)).toBeInTheDocument();
  });

  it('organizacja PENDING: przypomnienia i prywatność z wyjaśnieniem zamiast przełączników', () => {
    const organization: OrganizationOverview = { ...BASE, status: 'PENDING_DOMAIN_VERIFICATION', domain: { ...BASE.domain!, verified: false, verifiedAt: null } };
    const { unmount } = renderSettings({ organization, initialSection: 'powiadomienia', remindersEnabled: null });
    expect(screen.getByText('Przypomnienia będą dostępne po zweryfikowaniu domeny.')).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    // D-314: bez ustawienia do zapisania karta nie ma stopki „Zapisz zmiany”.
    expect(screen.queryByRole('button', { name: 'Zapisz zmiany' })).not.toBeInTheDocument();
    unmount();
    renderSettings({ organization, initialSection: 'prywatnosc', remindersEnabled: null });
    expect(screen.getByText('Ustawienie będzie dostępne po zweryfikowaniu domeny.')).toBeInTheDocument();
  });

  it('błąd wczytania przypomnień (organizacja ACTIVE): komunikat, bez przełącznika i bez stopki „Zapisz zmiany”', () => {
    renderSettings({ initialSection: 'powiadomienia', remindersEnabled: null });
    expect(screen.getByText(/Nie udało się wczytać ustawienia przypomnień/)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Zapisz zmiany' })).not.toBeInTheDocument();
  });

  it('stopka: „Anuluj” przed „Zapisz zmiany” w DOM (kolejność Tab = kolejność na ekranie)', () => {
    renderSettings({ initialSection: 'pracownicy' });
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj ranking organizacji' }));
    const cancel = screen.getByRole('button', { name: 'Anuluj' });
    const save = screen.getByRole('button', { name: 'Zapisz zmiany' });
    expect(cancel.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Prywatność i Twoje konto nie mają stopki „Zapisz”', () => {
    const { unmount } = renderSettings({ initialSection: 'konto' });
    expect(screen.queryByRole('button', { name: 'Zapisz zmiany' })).not.toBeInTheDocument();
    unmount();
    renderSettings({
      initialSection: 'prywatnosc',
      personalResults: { settings: { personalResultsEnabled: false, justification: null, changedByEmail: null, updatedAt: null }, audit: [] },
    });
    expect(screen.queryByRole('button', { name: 'Zapisz zmiany' })).not.toBeInTheDocument();
  });

  it('długa domena (60+ znaków): pole domeny ucina tekst (pełna nazwa w title), nie rozpycha układu', () => {
    const long = `${'bardzo-dluga-nazwa-domeny-firmy-'.repeat(2)}przyklad.com.pl`;
    expect(long.length).toBeGreaterThan(60);
    renderSettings({ organization: { ...BASE, domain: { ...BASE.domain!, name: long } } });
    const field = screen.getByLabelText('Domena');
    expect(field.className).toContain('truncate');
    expect(field).toHaveAttribute('title', long);
    expect(field).toHaveAttribute('translate', 'no');
  });

  it('nagłówek wg makiety (D-356): tytuł bez ścieżki i sekcje jako zakładki; historia zmian jako osobna karta poza sekcją', () => {
    const { unmount } = renderSettings({ history: { items: [], nextCursor: null } });
    expect(screen.getByRole('heading', { level: 1, name: 'Ustawienia' })).toBeInTheDocument();
    expect(screen.getByText('Zarządzanie kontem organizacji, domenami, integracjami i bezpieczeństwem.')).toBeInTheDocument();
    // Makieta D-356: bez ścieżki „Administracja / Ustawienia”, aktywna zakładka w kolorze akcentu.
    expect(screen.queryByRole('navigation', { name: 'Ścieżka nawigacji' })).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Sekcje ustawień' });
    expect(within(nav).getByRole('link', { name: 'Organizacja' })).toHaveClass('text-accent');
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(TAB_LABELS);
    expect(within(nav).getByRole('link', { name: 'Organizacja' })).toHaveAttribute('aria-current', 'page');
    const history = screen.getByRole('region', { name: 'Historia zmian' });
    expect(screen.getByRole('region', { name: 'Organizacja' })).not.toContainElement(history);
    unmount();
    // „Twoje konto” to ustawienia osoby, nie organizacji - bez karty historii.
    const account = renderSettings({ initialSection: 'konto', history: { items: [], nextCursor: null } });
    expect(screen.queryByRole('region', { name: 'Historia zmian' })).toBeNull();
    account.unmount();
    // Logowanie Microsoft i ocena AI trafiają do historii - karta historii także pod nową zakładką.
    renderSettings({ initialSection: 'bezpieczenstwo', history: { items: [], nextCursor: null } });
    expect(screen.getByRole('region', { name: 'Historia zmian' })).toBeInTheDocument();
  });

  const privacy = (enabled: boolean) => ({
    settings: { personalResultsEnabled: enabled, justification: enabled ? 'Weryfikacja skuteczności szkoleń.' : null, changedByEmail: 'a@firma.pl', updatedAt: '2027-01-01T10:00:00Z' },
    audit: [],
  });
  it.each([
    ['organizacja', null],
    ['pracownicy', null],
    ['powiadomienia', null],
    ['prywatnosc', null],
    ['prywatnosc', privacy(false)],
    ['prywatnosc', privacy(true)],
    ['bezpieczenstwo', null],
    ['konto', null],
  ] as const)(
    'układ dwukolumnowy (D-318), sekcja %s (wyniki osobowe: %o): każda część to opis 4/12 i karta 8/12; najwyżej jedno pełne fioletowe CTA',
    (section, personalResults) => {
      const { container } = renderSettings({ initialSection: section, personalResults, history: { items: [], nextCursor: null } });
      const parts = container.querySelectorAll('[data-settings-section]');
      expect(parts.length).toBeGreaterThan(0);
      for (const part of Array.from(parts)) {
        expect(part).toHaveClass('lg:grid-cols-12');
        expect(part.children[0]).toHaveClass('lg:col-span-4');
        expect(part.children[1]).toHaveClass('lg:col-span-8');
      }
      if (section === 'prywatnosc' && personalResults) {
        // Widok „Prywatność wyników”: ustawienie i dwa dzienniki (ukryte zakładki pomijamy).
        expect(Array.from(parts).filter((part) => !part.closest('[hidden]'))).toHaveLength(3);
      }
      // Pełne fioletowe CTA = wariant `primary` przycisku (tło `accent-solid`, D-290).
      const visible = Array.from(container.querySelectorAll('button, a')).filter((element) => !element.closest('[hidden]'));
      expect(visible.filter((element) => element.className.includes('bg-accent-solid')).length).toBeLessThanOrEqual(1);
    },
  );
});

describe('CardFooterBar (D-320)', () => {
  it('półprzezroczyste tło; przyklejony na telefonie - kryjące tło (pola nie prześwitują)', async () => {
    const { CardFooterBar } = await import('./settings-ui');
    const { rerender, container } = render(<CardFooterBar>x</CardFooterBar>);
    expect(container.firstElementChild).toHaveClass('bg-raised/50');
    expect(container.firstElementChild).not.toHaveClass('max-md:sticky');
    rerender(<CardFooterBar sticky>x</CardFooterBar>);
    expect(container.firstElementChild).toHaveClass('max-md:sticky', 'max-md:bg-surface');
  });
});

describe('SettingsClient v3: „Wyloguj wszędzie”', () => {
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Wyloguj wszędzie' }));

  it('pyta w oknie; fokus na bezpiecznej opcji; „Anuluj” bez wołania API', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderSettings({ initialSection: 'konto' });
    open();
    const dialog = screen.getByRole('dialog', { name: 'Wylogować ze wszystkich urządzeń?' });
    expect(dialog).toHaveTextContent('Na pewno? Wylogujesz też tę przeglądarkę.');
    expect(screen.getByRole('button', { name: 'Anuluj' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('po potwierdzeniu woła /api/auth/logout-all i przenosi na /login', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    renderSettings({ initialSection: 'konto' });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Tak, wyloguj wszędzie' }));
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/login'));
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout-all', { method: 'POST' });
  });

  it('błąd API: komunikat, bez przekierowania', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    renderSettings({ initialSection: 'konto' });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Tak, wyloguj wszędzie' }));
    expect(await screen.findByText(/Nie udało się wylogować/)).toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();
  });
});

describe('SettingsClient: układ D-314 (zakładki, karty)', () => {
  it('zakładki pod tytułem bez ikon (D-356), aktywna podkreślona fioletem; sekcja w kartach z nagłówkiem h3', () => {
    renderSettings();
    const tabs = screen.getByRole('navigation', { name: 'Sekcje ustawień' });
    expect(screen.getByRole('heading', { level: 1, name: 'Ustawienia' }).compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const links = within(tabs).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(TAB_LABELS);
    links.forEach((link) => expect(link.querySelector('svg')).toBeNull());
    expect(nav('Organizacja')).toHaveAttribute('aria-current', 'page');
    expect(nav('Organizacja').className).toMatch(/after:bg-accent/);
    expect(nav('Pracownicy').className).not.toMatch(/after:bg-accent/);

    const section = screen.getByRole('region', { name: 'Organizacja' });
    expect(within(section).getByRole('heading', { level: 3, name: 'Dane organizacji' })).toBeInTheDocument();
    // Domena z zielonym oznaczeniem obok strefy czasowej, „Zapisz zmiany” w stopce tej karty.
    expect(screen.getByText('zweryfikowana').className).toMatch(/text-success-ink/);
    expect(within(section).getByRole('button', { name: 'Zapisz zmiany' })).toBeInTheDocument();
  });

  it('Powiadomienia: stały harmonogram jako chipy (nie przyciski); Twoje konto: profil i „Wyloguj wszędzie” z czerwonym obrysem', () => {
    renderSettings({ initialSection: 'powiadomienia', userEmail: 'ja@firma.pl', userRole: Role.ORG_ADMIN });
    const schedule = screen.getByRole('list', { name: 'Harmonogram' });
    expect(within(schedule).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Tydzień przed terminem', 'Dzień przed', 'Dzień po terminie']);
    expect(within(schedule).queryByRole('button')).toBeNull();

    fireEvent.click(nav('Twoje konto'));
    const account = screen.getByRole('region', { name: 'Twoje konto' });
    expect(within(account).getByText('ja@firma.pl')).toBeInTheDocument();
    expect(within(account).getByText('Acme')).toBeInTheDocument();
    expect(within(account).getByText('Administrator organizacji')).toBeInTheDocument(); // rola z tokenu, nie wpisana na sztywno
    expect(within(account).getByRole('button', { name: 'Wyloguj wszędzie' }).className).toMatch(/border-danger/);
  });
});

describe('SettingsClient: karta „Logowanie kontem Microsoft” (D-322, D-325)', () => {
  const SSO = { available: true, connected: false, requireSso: false, connectedAt: null };

  it('pierwsza karta sekcji „Bezpieczeństwo i integracje” (D-356), przed dodatkiem Outlooka; nie ma jej w „Pracownikach”', () => {
    renderSettings({ initialSection: 'bezpieczenstwo', sso: SSO });
    const section = screen.getByRole('region', { name: 'Bezpieczeństwo i integracje' });
    const headings = within(section)
      .getAllByRole('heading')
      .map((heading) => heading.textContent ?? '');
    const sso = headings.indexOf('Logowanie kontem Microsoft');
    expect(sso).toBeGreaterThanOrEqual(0);
    expect(sso).toBeLessThan(headings.findIndex((text) => text.includes('Outlooku')));
    expect(within(section).getByRole('button', { name: 'Podłącz Microsoft 365' })).toBeInTheDocument();
    // Ukryta zakładka „Pracownicy” nie ma już tej karty.
    const employees = document.getElementById('ustawienia-pracownicy-naglowek')?.closest('section');
    expect(employees).toHaveTextContent('Dołączanie i widoczność');
    expect(employees).not.toHaveTextContent('Logowanie kontem Microsoft');
  });

  it('organizacja PENDING: wyjaśnienie zamiast przycisków i bez stopki „Zapisz zmiany”; bez propa sso karta ukryta', () => {
    const { unmount } = renderSettings({
      initialSection: 'bezpieczenstwo',
      sso: null,
      organization: { ...BASE, status: 'PENDING_DOMAIN_VERIFICATION', domain: { ...BASE.domain!, verified: false, verifiedAt: null } },
    });
    expect(screen.getByText('Logowanie kontem Microsoft będzie dostępne po zweryfikowaniu domeny.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Podłącz Microsoft 365' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Zapisz zmiany' })).not.toBeInTheDocument();
    unmount();

    renderSettings({ initialSection: 'bezpieczenstwo' });
    expect(screen.queryByRole('heading', { name: 'Logowanie kontem Microsoft' })).not.toBeInTheDocument();
  });
});
