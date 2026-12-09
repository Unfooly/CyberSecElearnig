import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Role } from '@cyberszkolo/shared';
import AppShell from './AppShell';
import { NAV_ITEMS, SIDEBAR_COOKIE, SIDEBAR_STORAGE_KEY } from './nav';

// Cookie stanu paska czytane na serwerze; domyślnie brak cookie.
const cookieValue = vi.fn<() => string | undefined>(() => undefined);
vi.mock('next/headers', () => ({
  cookies: () => ({ get: (name: string) => (name === 'unfooly_sidebar' && cookieValue() ? { value: cookieValue() } : undefined) }),
}));

const usePathnameMock = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => usePathnameMock(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

function sidebar() {
  return screen.getByRole('complementary', { name: 'Panel administratora' });
}

describe('AppShell (D-257)', () => {
  beforeEach(() => {
    usePathnameMock.mockReturnValue('/dashboard/users');
    window.localStorage.clear();
    cookieValue.mockReturnValue(undefined);
    document.cookie = `${SIDEBAR_COOKIE}=; max-age=0; path=/`;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
  });

  it('administrator: ciemny motyw, pasek boczny z ikoną i aria-label dla każdej pozycji, aktywna wypełniona akcentem z poświatą', () => {
    const { container } = render(
      <AppShell userEmail="anna@firma.test">
        <main>treść</main>
      </AppShell>,
    );
    expect(container.firstElementChild).toHaveAttribute('data-theme', 'dark');
    expect(container.firstElementChild).toHaveAttribute('data-shell', 'admin');

    const links = within(within(sidebar()).getByRole('navigation', { name: 'Nawigacja' })).getAllByRole('link');
    for (const item of NAV_ITEMS) {
      const link = within(sidebar()).getByRole('link', { name: item.label });
      expect(link).toHaveAttribute('href', item.href);
      expect(link.querySelector('svg')).not.toBeNull();
    }
    expect(links.length).toBe(NAV_ITEMS.length);

    const active = within(sidebar()).getByRole('link', { name: 'Zespół' });
    expect(active).toHaveAttribute('aria-current', 'page');
    expect(active).toHaveClass('bg-accent-solid', 'shadow-glow', 'h-11', 'w-11', 'rounded-full');
    expect(within(sidebar()).getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
  });

  it('administrator: górny pasek widoczny tylko poniżej lg (od lg zastępuje go pasek boczny), treść w ramie z promieniem 34 px', () => {
    const { container } = render(
      <AppShell userEmail="anna@firma.test">
        <main>treść</main>
      </AppShell>,
    );
    expect(container.querySelector('header')).toHaveClass('lg:hidden');
    expect(sidebar()).toHaveClass('hidden', 'lg:flex');
    const frame = screen.getByRole('main').parentElement!;
    expect(frame).toHaveClass('lg:rounded-[34px]', 'lg:bg-frame', 'page-glow');
    // Jedna plama poświaty: rama, nie kontener strony.
    expect(container.querySelectorAll('.page-glow')).toHaveLength(1);
  });

  it('przycisk rozwijania: 96 px → 240 px z nazwami, stan zapamiętany w localStorage i odczytany po ponownym wejściu', () => {
    const { unmount } = render(
      <AppShell userEmail="anna@firma.test">
        <main>treść</main>
      </AppShell>,
    );
    expect(sidebar()).toHaveClass('w-24');
    const toggle = within(sidebar()).getByRole('button', { name: 'Rozwiń menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(sidebar()).toHaveClass('w-60');
    expect(within(sidebar()).getByRole('button', { name: 'Zwiń menu' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(sidebar()).getByText('Kampanie phishingowe')).not.toHaveAttribute('aria-hidden');
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('1');
    unmount();

    render(
      <AppShell userEmail="anna@firma.test">
        <main>treść</main>
      </AppShell>,
    );
    expect(sidebar()).toHaveClass('w-60');
  });

  it('w ramie (od lg): „Zgłoś podejrzany mail” i menu użytkownika; w pasku bocznym przycisk wylogowania', () => {
    render(
      <AppShell userEmail="anna@firma.test">
        <main>treść</main>
      </AppShell>,
    );
    expect(within(sidebar()).getByRole('button', { name: 'Wyloguj' })).toBeInTheDocument();
    const reportLinks = screen.getAllByRole('link', { name: 'Zgłoś podejrzany mail' });
    expect(reportLinks.some((link) => link.closest('.lg\\:flex'))).toBe(true);
  });

  it('pracownik: bez paska bocznego i ramy, poziomy pasek 68 px, plama poświaty u góry strony', () => {
    usePathnameMock.mockReturnValue('/courses');
    const { container } = render(
      <AppShell userEmail="jan@firma.test" role={Role.EMPLOYEE}>
        <main>treść</main>
      </AppShell>,
    );
    expect(container.firstElementChild).toHaveAttribute('data-theme', 'dark');
    expect(container.firstElementChild).toHaveAttribute('data-shell', 'employee');
    expect(container.firstElementChild).toHaveClass('page-glow');
    expect(screen.queryByRole('complementary', { name: 'Panel administratora' })).not.toBeInTheDocument();
    const header = container.querySelector('header')!;
    expect(header).not.toHaveClass('lg:hidden');
    expect(header.firstElementChild).toHaveClass('lg:h-[68px]');
    const nav = within(header).getByRole('link', { name: 'Kursy' }).closest('nav')!;
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(['Kursy', 'Osiągnięcia']);
  });

  it('podpowiedzi ikon nie są ucinane: pasek boczny bez overflow (podpowiedź wychodzi w prawo poza jego szerokość)', () => {
    render(
      <AppShell userEmail="anna@firma.test">
        <main>treść</main>
      </AppShell>,
    );
    // Przewijanie tylko w bardzo niskim oknie (< 600 px); zwykle bez overflow. Niższe okna (< 760 px) - tryb zwarty.
    const classes = sidebar().className.split(/\s+/);
    expect(classes.filter((name) => name.startsWith('overflow-'))).toEqual([]);
    expect(classes).toEqual(
      expect.arrayContaining(['[@media(max-height:600px)]:overflow-y-auto', '[@media(max-height:760px)]:gap-1.5', '[@media(max-height:760px)]:py-3']),
    );
    const tooltip = within(within(sidebar()).getByRole('link', { name: 'Zespół' })).getByText('Zespół');
    expect(tooltip).toHaveAttribute('aria-hidden', 'true');
    // Widoczna na kursorze i na fokusie z klawiatury, na nieprzezroczystym tle.
    expect(tooltip).toHaveClass('left-full', 'opacity-0', 'group-hover:opacity-100', 'group-focus-visible:opacity-100', 'bg-surface');
  });

  it('bez animacji szerokości przy pierwszym renderze i uzgadnianiu stanu; po kliknięciu animacja z wariantem reduced-motion', () => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, '1');
    render(
      <AppShell userEmail="anna@firma.test">
        <main>treść</main>
      </AppShell>,
    );
    // Stan z localStorage uzgodniony po montażu - bez animacji (bez „przeskakiwania” paska przy przejściu między stronami).
    expect(sidebar()).toHaveClass('w-60', 'transition-none');
    expect(document.cookie).toContain(`${SIDEBAR_COOKIE}=1`);
    fireEvent.click(within(sidebar()).getByRole('button', { name: 'Zwiń menu' }));
    expect(sidebar()).toHaveClass('w-24', 'duration-base', 'motion-reduce:transition-none');
    expect(screen.getByRole('main').parentElement!.parentElement).toHaveClass('lg:pl-24', 'motion-reduce:transition-none');
    expect(document.cookie).toContain(`${SIDEBAR_COOKIE}=0`);
  });

  it('cookie unfooly_sidebar=1 z serwera: pierwszy render od razu rozwinięty, bez animacji (bez skoku układu)', () => {
    cookieValue.mockReturnValue('1');
    render(
      <AppShell userEmail="anna@firma.test">
        <main>treść</main>
      </AppShell>,
    );
    expect(sidebar()).toHaveClass('w-60', 'transition-none');
    expect(screen.getByRole('main').parentElement!.parentElement).toHaveClass('lg:pl-60', 'transition-none');
  });

  it('wydruk raportu: rama bez odsunięcia, obrysu i promienia; pasek w ramie ukryty', () => {
    render(
      <AppShell userEmail="anna@firma.test">
        <main>treść</main>
      </AppShell>,
    );
    const frame = screen.getByRole('main').parentElement!;
    expect(frame).toHaveClass('print:!rounded-none', 'print:!border-0', 'print:!bg-transparent');
    expect(frame.parentElement).toHaveClass('print:!p-0');
    const reportLink = screen.getAllByRole('link', { name: 'Zgłoś podejrzany mail' }).find((link) => link.closest('.lg\\:flex'))!;
    expect(reportLink.closest('.lg\\:flex')).toHaveClass('print:hidden');
  });

  it('ORG_ADMIN na stronie kursów też dostaje pasek boczny (panel administratora)', () => {
    usePathnameMock.mockReturnValue('/courses');
    render(
      <AppShell userEmail="anna@firma.test" role={Role.ORG_ADMIN}>
        <main>treść</main>
      </AppShell>,
    );
    expect(within(sidebar()).getByRole('link', { name: 'Kursy' })).toHaveAttribute('aria-current', 'page');
  });
});
