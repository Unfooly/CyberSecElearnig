import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { Role } from '@cyberszkolo/shared';
import AppShell from './AppShell';
import { ADMIN_NAV, EMPLOYEE_NAV } from './nav';
import { THEME_CHANGE_EVENT } from '@/lib/theme';
import { resetNavSummaryCache } from '@/lib/use-nav-summary';

// Preferencja motywu czytana na serwerze z cookie; domyślnie brak cookie (wg systemu).
const themeCookieValue = vi.fn<() => string | undefined>(() => undefined);
vi.mock('next/headers', () => ({
  cookies: () => ({ get: (name: string) => (name === 'unfooly_theme' && themeCookieValue() ? { value: themeCookieValue() } : undefined) }),
  headers: () => ({ get: (name: string) => (name === 'x-nonce' ? 'NONCE' : null) }),
}));

const usePathnameMock = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => usePathnameMock(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

function desktopMenu() {
  return screen.getByRole('complementary', { name: 'Menu' });
}

function mockNav(body: Record<string, unknown> | null) {
  const fetchMock = vi.fn((url: string) => Promise.resolve(url === '/api/users/me/nav' && body ? { ok: true, json: async () => body } : { ok: false }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function setSystemDark(dark: boolean) {
  const listeners = new Set<() => void>();
  const media = {
    matches: dark,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', vi.fn(() => media));
  window.matchMedia = vi.fn(() => media) as unknown as typeof window.matchMedia;
  return {
    change(next: boolean) {
      media.matches = next;
      listeners.forEach((listener) => listener());
    },
  };
}

const renderShell = (role?: Role) =>
  render(
    <AppShell userEmail="anna.kowalska@firma.test" role={role}>
      <main>treść</main>
    </AppShell>,
  );

describe('AppShell - menu boczne „dashboard-saas” (D-298)', () => {
  beforeEach(() => {
    usePathnameMock.mockReturnValue('/dashboard/users');
    resetNavSummaryCache();
    themeCookieValue.mockReturnValue(undefined);
    document.cookie = 'unfooly_theme=; max-age=0; path=/';
    setSystemDark(true);
    mockNav({ firstName: 'Anna', lastInitial: 'K', level: 3, newReports: 4 });
  });

  it('administrator: pozycje z listy w kolejności, ikona przy każdej, aktywna z aria-current; treść odsunięta o 228 px', () => {
    const { container } = renderShell();
    const root = container.firstElementChild!;
    expect(root).toHaveAttribute('data-ui', 'saas');
    expect(root).toHaveAttribute('data-shell', 'admin');
    expect(desktopMenu()).toHaveClass('hidden', 'lg:block', 'w-[228px]');

    const nav = within(desktopMenu()).getByRole('navigation', { name: 'Menu główne' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(ADMIN_NAV.map((item) => item.href));
    expect(ADMIN_NAV.map((item) => item.label)).toEqual([
      'Dashboard',
      'Zespół',
      'Szkolenia',
      'Kampanie',
      'Szablony',
      'Zgłoszenia',
      'Moduły',
      'Osiągnięcia',
      'Ranking',
      'Ustawienia',
    ]);
    for (const link of links) expect(link.querySelector('svg')).not.toBeNull();

    const active = within(nav).getByRole('link', { name: 'Zespół' });
    expect(active).toHaveAttribute('aria-current', 'page');
    expect(active).toHaveClass('text-ink', 'font-semibold');
    expect(within(nav).getByRole('link', { name: /Dashboard/ })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('main').parentElement).toHaveClass('lg:pl-[228px]');
  });

  it('administrator: licznik nowych zgłoszeń przy „Zgłoszenia” (tekst dla czytników), wiersz z imieniem i rolą', async () => {
    renderShell();
    const reports = await within(desktopMenu()).findByRole('link', { name: /^Zgłoszenia\s*4 nowych$/ });
    expect(reports).toHaveAttribute('href', '/reports');
    expect(within(desktopMenu()).getByText('Anna K.')).toBeInTheDocument();
    expect(within(desktopMenu()).getByText('Administrator')).toBeInTheDocument();
    expect(within(desktopMenu()).getByText('AK')).toBeInTheDocument();
  });

  it('bez nowych zgłoszeń licznik znika; błąd pobrania - inicjały i nazwa z e-maila', async () => {
    mockNav(null);
    renderShell();
    expect(within(desktopMenu()).getByRole('link', { name: 'Zgłoszenia' })).toBeInTheDocument();
    expect(within(desktopMenu()).getByText('anna.kowalska')).toBeInTheDocument();
  });

  it('pracownik: Moduły i Osiągnięcia, poziom pod imieniem, bez pozycji administratora', async () => {
    usePathnameMock.mockReturnValue('/courses/achievements');
    mockNav({ firstName: 'Jan', lastInitial: 'N', level: 13, newReports: null });
    const { container } = renderShell(Role.EMPLOYEE);
    expect(container.firstElementChild).toHaveAttribute('data-shell', 'employee');
    const nav = within(desktopMenu()).getByRole('navigation', { name: 'Menu główne' });
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(EMPLOYEE_NAV.map((item) => item.label));
    expect(within(nav).getByRole('link', { name: 'Osiągnięcia' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Moduły' })).not.toHaveAttribute('aria-current');
    expect(await within(desktopMenu()).findByText('Poziom 13')).toBeInTheDocument();
  });

  it.each([
    ['/dashboard/phishing/campaigns/new', 'Kampanie'],
    ['/dashboard/phishing/campaigns/abc-123', 'Kampanie'],
    ['/dashboard/phishing/templates/generate', 'Szablony'],
    ['/dashboard/evidence', 'Dashboard'],
    ['/reports/r-1', 'Zgłoszenia'],
  ])('podstrona %s podświetla „%s” (neutralne tło, fioletowa kreska, aria-current) - i tylko ją', (path, label) => {
    usePathnameMock.mockReturnValue(path);
    renderShell();
    const nav = within(desktopMenu()).getByRole('navigation', { name: 'Menu główne' });
    const current = within(nav).getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain(label);
    // D-314: jednolite tło zamiast gradientu; D-327: aktywna pozycja ma tę samą ikonę Bold Rounded co reszta (bez wariantu Solid).
    // D-343: aktywna pozycja neutralna (tło `hover`, tekst `ink`) - fiolet zostaje tylko w kresce przy krawędzi.
    expect(current[0]).toHaveClass('text-ink', 'bg-hover');
    expect(current[0]).not.toHaveClass('bg-accent-soft');
    expect(current[0].querySelector('svg')).toHaveClass('uicon');
    expect(current[0].querySelector('svg')?.getAttribute('class')).not.toMatch(/-solid/);
    expect(current[0].querySelector('span.bg-accent[aria-hidden="true"]')).not.toBeNull();
  });

  it('menu pokazuje dane zalogowanej osoby z API (imię, inicjały, poziom) - nic z makiet', async () => {
    usePathnameMock.mockReturnValue('/courses');
    mockNav({ firstName: 'Zofia', lastInitial: 'Ż', level: 5, newReports: null, rankingEnabled: true });
    renderShell(Role.EMPLOYEE);
    expect(await within(desktopMenu()).findByText('Zofia Ż.')).toBeInTheDocument();
    expect(within(desktopMenu()).getByText('ZŻ')).toBeInTheDocument();
    expect(within(desktopMenu()).getByText('Poziom 5')).toBeInTheDocument();
    for (const mock of ['Jakub P.', 'Poziom 13', 'JP']) expect(within(desktopMenu()).queryByText(mock)).not.toBeInTheDocument();
  });

  it('„Ranking” w menu pracownika tylko przy rankingu włączonym w organizacji', async () => {
    usePathnameMock.mockReturnValue('/courses/ranking');
    mockNav({ firstName: 'Ola', lastInitial: 'W', level: 3, newReports: null, rankingEnabled: true });
    const { unmount } = renderShell(Role.EMPLOYEE);
    const ranking = await within(desktopMenu()).findByRole('link', { name: 'Ranking' });
    expect(ranking).toHaveAttribute('href', '/courses/ranking');
    expect(ranking).toHaveAttribute('aria-current', 'page');
    unmount();

    resetNavSummaryCache();
    mockNav({ firstName: 'Ola', lastInitial: 'W', level: 3, newReports: null, rankingEnabled: false });
    renderShell(Role.EMPLOYEE);
    await within(desktopMenu()).findByText('Ola W.');
    expect(within(desktopMenu()).queryByRole('link', { name: 'Ranking' })).not.toBeInTheDocument();
  });

  it('administrator: Moduły, Osiągnięcia i Ranking (także przy wyłączonym rankingu); na /courses/achievements aktywne „Osiągnięcia” (D-312)', async () => {
    usePathnameMock.mockReturnValue('/courses/achievements');
    mockNav({ firstName: 'Anna', lastInitial: 'K', level: 3, newReports: 0, rankingEnabled: false });
    const { container } = renderShell(Role.ORG_ADMIN);
    expect(container.firstElementChild).toHaveAttribute('data-shell', 'admin');
    await within(desktopMenu()).findByText('Anna K.');
    const nav = within(desktopMenu()).getByRole('navigation', { name: 'Menu główne' });
    expect(within(nav).getByRole('link', { name: 'Moduły' })).toHaveAttribute('href', '/courses');
    expect(within(nav).getByRole('link', { name: 'Ranking' })).toHaveAttribute('href', '/courses/ranking');
    expect(within(nav).getByRole('link', { name: 'Osiągnięcia' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Moduły' })).not.toHaveAttribute('aria-current');
  });

  it('bez imienia w profilu: część e-maila przed @, pełny adres w podpowiedzi', async () => {
    mockNav({ firstName: null, lastInitial: null, level: 1, newReports: 0, rankingEnabled: true });
    renderShell();
    const name = await within(desktopMenu()).findByText('anna.kowalska');
    expect(name.closest('[title]')).toHaveAttribute('title', 'anna.kowalska@firma.test');
  });

  it('podgląd /dev: currentPath i navPreview zamiast adresu i API', () => {
    usePathnameMock.mockReturnValue('/dev/users-harness');
    const fetchMock = mockNav(null);
    render(
      <AppShell userEmail="ola@firma-demo.test" role={Role.EMPLOYEE} currentPath="/courses/achievements" navPreview={{ firstName: 'Ola', lastInitial: 'W', level: 3, newReports: null, rankingEnabled: true }}>
        <main>treść</main>
      </AppShell>,
    );
    expect(within(desktopMenu()).getByRole('link', { name: 'Osiągnięcia' })).toHaveAttribute('aria-current', 'page');
    expect(within(desktopMenu()).getByText('Ola W.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('kierownik działu: menu pracownika + skrzynka zgłoszeń działu', () => {
    usePathnameMock.mockReturnValue('/courses');
    renderShell(Role.DEPARTMENT_MANAGER);
    const nav = within(desktopMenu()).getByRole('navigation', { name: 'Menu główne' });
    expect(within(nav).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/courses', '/courses/achievements', '/reports']);
  });

  it('„Zgłoś podejrzany mail” w menu jako neutralny obrys z ikoną tarczy (D-314), nie w prawym górnym rogu strony', () => {
    renderShell();
    const report = within(desktopMenu()).getByRole('link', { name: 'Zgłoś podejrzany mail' });
    expect(report).toHaveAttribute('href', '/report');
    expect(report).toHaveClass('border-border', 'bg-transparent', 'w-full');
    expect(report).not.toHaveClass('bg-accent-solid');
    expect(report.querySelector('svg')).not.toBeNull();
    // Poza menu (desktop i panel telefonu) żadnego innego linku zgłoszenia.
    const outside = screen.getAllByRole('link', { name: 'Zgłoś podejrzany mail', hidden: true }).filter((link) => !link.closest('[role="dialog"], aside'));
    expect(outside).toEqual([]);
  });

  it('motyw: bez cookie wg systemu (skrypt z nonce + synchronizacja), cookie „light” - jasny od pierwszego renderu', () => {
    setSystemDark(false);
    const { container, unmount } = renderShell();
    expect(container.firstElementChild).toHaveAttribute('data-theme-pref', 'system');
    expect(container.querySelector('script')).toHaveAttribute('nonce', 'NONCE');
    expect(container.firstElementChild).toHaveAttribute('data-theme', 'light');
    unmount();

    themeCookieValue.mockReturnValue('light');
    setSystemDark(true);
    const second = renderShell();
    expect(second.container.firstElementChild).toHaveAttribute('data-theme', 'light');
    expect(second.container.querySelector('script')).toBeNull();
  });

  it('motyw wg systemu nadąża za zmianą motywu systemu', () => {
    const system = setSystemDark(true);
    const { container } = renderShell();
    expect(container.firstElementChild).toHaveAttribute('data-theme', 'dark');
    system.change(false);
    expect(container.firstElementChild).toHaveAttribute('data-theme', 'light');
  });

  it('menu użytkownika: konto i przełącznik motywu; wybór zapisuje cookie i od razu zmienia motyw', async () => {
    const { container } = renderShell();
    const trigger = await within(desktopMenu()).findByRole('button', { name: 'Menu użytkownika: Anna K.' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(within(desktopMenu()).getByRole('link', { name: 'Ustawienia konta' })).toHaveAttribute('href', '/account');
    const group = within(desktopMenu()).getByRole('group', { name: 'Motyw' });
    expect(within(group).getByRole('radio', { name: 'Wg systemu' })).toBeChecked();

    const dispatch = vi.spyOn(window, 'dispatchEvent');
    fireEvent.click(within(group).getByRole('radio', { name: 'Jasny' }));
    expect(document.cookie).toContain('unfooly_theme=light');
    expect(dispatch.mock.calls.some(([event]) => event.type === THEME_CHANGE_EVENT)).toBe(true);
    await waitFor(() => expect(container.firstElementChild).toHaveAttribute('data-theme', 'light'));
    expect(container.firstElementChild).toHaveAttribute('data-theme-pref', 'light');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('po router.refresh() (ponowny render z serwera) „wg systemu” przy jasnym systemie zostaje jasny', () => {
    setSystemDark(false);
    themeCookieValue.mockReturnValue('light');
    const { container, rerender } = renderShell();
    expect(container.firstElementChild).toHaveAttribute('data-theme', 'light');
    // Użytkownik wybrał „wg systemu” (cookie usunięte), serwer renderuje ponownie: data-theme z serwera = „dark”.
    themeCookieValue.mockReturnValue(undefined);
    rerender(
      <AppShell userEmail="anna.kowalska@firma.test">
        <main>treść</main>
      </AppShell>,
    );
    expect(container.firstElementChild).toHaveAttribute('data-theme-pref', 'system');
    expect(container.firstElementChild).toHaveAttribute('data-theme', 'light');
  });

  it('przy kolejnej stronie wiersz użytkownika od razu z ostatnimi danymi (bez migania e-maila)', async () => {
    const { unmount } = renderShell();
    await within(desktopMenu()).findByText('Anna K.');
    unmount();
    mockNav(null);
    renderShell();
    expect(within(desktopMenu()).getByText('Anna K.')).toBeInTheDocument();
  });

  it('wyloguj obok wiersza użytkownika', () => {
    renderShell();
    expect(within(desktopMenu()).getByRole('button', { name: 'Wyloguj' })).toBeInTheDocument();
  });

  it('telefon: pasek z logo i przyciskiem; panel z tym samym menu, Escape zamyka i oddaje fokus', () => {
    const { container } = renderShell();
    const open = screen.getByRole('button', { name: 'Otwórz menu' });
    expect(open.closest('header')).toHaveClass('lg:hidden');
    const dialog = container.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog).toHaveAttribute('aria-label', 'Menu');
    expect(dialog).toHaveAttribute('aria-hidden', 'true');
    expect(within(dialog).getAllByRole('link', { hidden: true }).every((link) => link.getAttribute('tabindex') === '-1')).toBe(true);

    fireEvent.click(open);
    expect(dialog).toHaveAttribute('aria-hidden', 'false');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('tabindex');
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Pułapka fokusu: Tab z ostatniego (przypis „Uicons by Flaticon” na dole otwartego menu użytkownika, D-327) wraca na pierwszy,
    // Shift+Tab z pierwszego na ostatni.
    fireEvent.click(within(dialog).getByRole('button', { name: /Menu użytkownika/ }));
    const credit = within(dialog).getByRole('link', { name: 'Uicons by Flaticon' });
    expect(credit).toHaveAttribute('href', 'https://www.flaticon.com/uicons');
    credit.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    const first = within(dialog).getByRole('button', { name: 'Zamknij menu' });
    expect(first).toHaveFocus();
    // Fokus wyszedł z menu użytkownika - zamknięte; Shift+Tab z pierwszego wraca na ostatni element panelu (wylogowanie).
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(within(dialog).getByRole('button', { name: 'Wyloguj' })).toHaveFocus();

    // Escape zamyka najpierw menu użytkownika, panel zostaje otwarty; drugi Escape zamyka panel.
    fireEvent.click(within(dialog).getByRole('button', { name: /Menu użytkownika/ }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(within(dialog).getByRole('button', { name: /Menu użytkownika/ })).toHaveAttribute('aria-expanded', 'false');
    expect(dialog).toHaveAttribute('aria-hidden', 'false');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dialog).toHaveAttribute('aria-hidden', 'true');
    expect(open).toHaveFocus();
  });

  it('link „Przejdź do treści” jako pierwszy element', () => {
    const { container } = renderShell();
    expect(container.querySelector('a')).toHaveTextContent('Przejdź do treści');
  });
});
