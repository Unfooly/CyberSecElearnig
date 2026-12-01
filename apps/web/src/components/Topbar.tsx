'use client';

import Link from 'next/link';
import { Role } from '@cyberszkolo/shared';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { LogOut, Menu, Settings, X } from 'lucide-react';
import { initialsFromEmail } from '@/lib/avatar';
import { homePathForRole } from '@/lib/home-path';
import { useMyAvatar } from '@/lib/use-my-avatar';
import { useLogout } from '@/lib/use-logout';
import { buttonClasses } from './ui/Button';
import Logo from './Logo';
import UserMenu from './UserMenu';

interface NavItem {
  label: string;
  href: string;
  // Zbudowane ekrany - reszta to nieaktywne placeholdery odzwierciedlające
  // moduły MVP z CLAUDE.md, żeby struktura nawigacji była kompletna, ale
  // nie sugerowała nieistniejących ekranów (patrz dawny Sidebar.tsx).
  built: boolean;
  // Pozycja panelu administratora organizacji - ukrywana dla innych ról (EMPLOYEE nie widzi
  // modułów zarządzania, w tym symulacji phishingowych). To wyłącznie UX: dostęp egzekwują
  // middleware.ts i apps/api (RolesGuard).
  adminOnly?: boolean;
  // Widoczność dla wskazanych ról (np. skrzynka zgłoszeń: ORG_ADMIN i DEPARTMENT_MANAGER); ma pierwszeństwo przed adminOnly.
  visibleFor?: Role[];
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', built: true, adminOnly: true },
  { label: 'Zespół', href: '/dashboard/users', built: true, adminOnly: true },
  { label: 'Przypisania', href: '/dashboard/assignments', built: true, adminOnly: true },
  { label: 'Kursy', href: '/courses', built: true },
  { label: 'Osiągnięcia', href: '/courses/achievements', built: true },
  { label: 'Ustawienia', href: '/dashboard/settings', built: true, adminOnly: true },
  { label: 'Kampanie phishingowe', href: '/dashboard/phishing/campaigns', built: true, adminOnly: true },
  { label: 'Zgłoszenia', href: '/reports', built: true, visibleFor: [Role.ORG_ADMIN, Role.DEPARTMENT_MANAGER] },
];

// Wydzielone (feat/mobile-app-shell): ta sama logika filtrowania po roli używana w pasku (lg+) i w panelu
// mobilnym (poniżej lg) - jedno miejsce prawdy, żeby oba widoki nie rozjechały się przy kolejnej zmianie ról/pozycji.
function visibleNavItems(role: Role | undefined): NavItem[] {
  return NAV_ITEMS.filter((item) =>
    item.visibleFor ? role === undefined || item.visibleFor.includes(role) : !item.adminOnly || role === undefined || role === Role.ORG_ADMIN,
  );
}

// j.w. dla podświetlenia aktywnej pozycji - najdłuższy pasujący prefiks wygrywa (bez tego /courses/achievements
// podświetlałoby jednocześnie "Kursy" i "Osiągnięcia", oba są prefiksami).
function activeNavHref(items: NavItem[], pathname: string): string | undefined {
  const builtHrefs = items.filter((item) => item.built).map((item) => item.href);
  return builtHrefs.filter((href) => pathname === href || pathname.startsWith(`${href}/`)).sort((a, b) => b.length - a.length)[0];
}

export default function Topbar({
  userEmail,
  role,
}: {
  userEmail: string | null;
  role?: Role;
}) {
  const pathname = usePathname();
  const { avatarUrl } = useMyAvatar(userEmail);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Drawer i dropdown UserMenu dzielą tę samą kolumnę z prawej - nie mogą być otwarte naraz (dropdown, z-50 w
  // kontekście nakładania headera, i tak lądowałby POD panelem, z-40 poza tym kontekstem - code review PR #39,
  // punkt 2). UserMenu.forceClose zamyka je, gdy otwiera się drawer; onOpenChange zamyka drawer w drugą stronę.
  const drawerId = useId();
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);
  const wasOpenRef = useRef(false);
  // Gdy drawer zamyka się, bo otworzyło się UserMenu (nie Escape/tło/link) - fokus MA zostać na avatarze (tam, gdzie
  // go realnie postawił klik w prawdziwej przeglądarce; fireEvent.click w jsdom fokusu nie przenosi, więc test tego
  // nie łapał). Bez tej flagi efekt niżej i tak oddawałby fokus na hamburger, co wychodzi POZA kontener UserMenu i
  // od razu je zamyka jego własnym handlerem focusout - code review PR #39, drobiazgi.
  const skipFocusReturnRef = useRef(false);

  // Własny avatar: useMyAvatar (fix/dialogue-polish, wydzielone z tego pliku - Topbar jest współdzielony przez
  // wszystkie strony, ten sam hook używany też w odtwarzaczu kursu dla dymków gracza w DIALOGUE). Błąd/brak
  // avatara = inicjały.

  // Rola nieznana (strony administratora, do których middleware wpuszcza tylko ORG_ADMIN) = wszystkie pozycje.
  const visibleItems = visibleNavItems(role);
  const activeHref = activeNavHref(visibleItems, pathname);
  // Pierwszy ZBUDOWANY element dostaje fokus po otwarciu panelu - nie zawsze index 0 (mogłaby nim być
  // nieklikalna pozycja "Wkrótce", na której .focus() jest no-opem).
  const firstBuiltIndex = visibleItems.findIndex((item) => item.built);

  // Panel zamyka się przy zmianie ścieżki - klik w link i tak zamyka natychmiast (onClick niżej), ale to też
  // łapie nawigację, która nie idzie przez klik wewnątrz panelu (np. przycisk "wstecz" przeglądarki w trakcie otwarcia).
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Panel zamyka się też przy przejściu przez breakpoint lg (obrót telefonu/tabletu, zmiana rozmiaru okna) - inaczej
  // panel/tło dostają lg:hidden, ale drawerOpen zostaje true, więc blokada scrolla body i nasłuch Tab/Escape z efektu
  // niżej zostają aktywne na desktopie bez żadnego widocznego panelu (code review PR #39).
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    function handleChange(event: MediaQueryListEvent) {
      if (event.matches) {
        setDrawerOpen(false);
      }
    }
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  // Blokada przewijania body, Escape i trap fokusu (Tab/Shift+Tab zawinięte na granicach panelu) - tylko gdy otwarty.
  useEffect(() => {
    if (!drawerOpen) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        return;
      }
      if (event.key !== 'Tab') {
        return;
      }
      const panel = drawerRef.current;
      if (!panel) {
        return;
      }
      // Hamburger jest teraz POZA panelem (rodzeństwo headera, nie jego dziecko - code review PR #39, punkt 1), ale
      // zostaje jedynym przyciskiem zamknięcia w pasku, więc musi być CZĘŚCIĄ pętli fokusu, nie tylko "miejscem, z
      // którego wciągamy z powrotem" - użytkownik klawiatury ma się do niego dostać w obu kierunkach Tab, nie tylko
      // przez Escape. Pełny, jawny cykl (nie tylko zawijanie na krańcach) - jsdom nie ma natywnego porządku Tab, więc
      // to jedyny sposób, żeby zachowanie było takie samo i testowalne w każdym miejscu cyklu, nie tylko na brzegach.
      // Selektor nie odfiltrowuje elementów UKRYTYCH (display:none/hidden) - dziś w panelu nie ma takich (pozycje
      // "Wkrótce" to nieinteraktywne <span>, nie <a>/<button>), więc nie ma czego pomijać. Gdyby kiedyś doszedł tu
      // link ukryty jakimś wariantem responsywnym, .focus() na nim byłoby no-opem i pętla by się zacięła w tym
      // miejscu - wcześniej chronił przed tym natywny porządek Tab przeglądarki, którego ta jawna pętla nie ma
      // (code review PR #39, drobiazgi).
      const drawerFocusable = [...panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
      const cycle = hamburgerRef.current ? [hamburgerRef.current, ...drawerFocusable] : drawerFocusable;
      if (cycle.length === 0) {
        // Nie powinno się zdarzyć (hamburger zawsze istnieje, gdy panel istnieje), ale gdyby - fokus zostaje w panelu.
        event.preventDefault();
        panel.focus();
        return;
      }
      event.preventDefault();
      const activeIndex = cycle.indexOf(document.activeElement as HTMLElement);
      if (activeIndex === -1) {
        // Fokus poza calą pętlą (np. klik myszą w tło) - wciąga go z powrotem na jej brzeg, zamiast pozwolić mu
        // uciec na stronę pod spodem.
        (event.shiftKey ? cycle[cycle.length - 1] : cycle[0]).focus();
        return;
      }
      const nextIndex = event.shiftKey ? (activeIndex - 1 + cycle.length) % cycle.length : (activeIndex + 1) % cycle.length;
      cycle[nextIndex].focus();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [drawerOpen]);

  // Fokus na pierwszy link po otwarciu; po zamknięciu wraca na hamburger (nie przy pierwszym renderze - wasOpenRef
  // pilnuje, żeby to zadziałało tylko na przejściu otwarty -> zamknięty, nie na starcie strony).
  useEffect(() => {
    if (drawerOpen) {
      wasOpenRef.current = true;
      firstLinkRef.current?.focus();
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      if (skipFocusReturnRef.current) {
        skipFocusReturnRef.current = false;
      } else {
        hamburgerRef.current?.focus();
      }
    }
  }, [drawerOpen]);

  const closeDrawerForUserMenu = useCallback((open: boolean) => {
    if (open) {
      skipFocusReturnRef.current = true;
      setDrawerOpen(false);
    }
  }, []);

  return (
    <>
      {/* Link „Przejdź do treści” (przegląd UI 2026-11-29): pierwszy przystanek Tab, omija nawigację; fokus na <main> strony (każda strona
          pod Topbarem ma jeden <main>), bez wymagania id na każdym kontenerze. */}
      <a
        href="#main"
        onClick={(event) => {
          const main = document.querySelector('main');
          if (!main) return;
          event.preventDefault();
          if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
          main.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-btn focus:bg-accent-fill focus:px-4 focus:py-2.5 focus:font-bold focus:text-white"
      >
        Przejdź do treści
      </a>
      {/* Insety lewy/prawy (kod review PR #44 - wcześniej był tylko górny): telefon w poziomie z wcięciem
          (notch) ma niezerowy safe-area-inset-left/right, nie tylko -top. Jawne pl-/pr- zamiast px- (i osobno na
          sm:), bo sm:px-10 nadpisywałby CAŁE padding-left/right skrótem, gubiąc wcięcie na szerszych telefonach w
          poziomie (iPhone w poziomie i tak trafia w breakpoint sm). */}
      <header className="sticky top-0 z-40 min-h-[calc(4rem+env(safe-area-inset-top))] border-b border-border bg-surface pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] sm:pl-[calc(2.5rem+env(safe-area-inset-left))] sm:pr-[calc(2.5rem+env(safe-area-inset-right))]">
        <div className="flex h-16 items-center gap-3 sm:gap-9">
          {/* Strona startowa roli (D-144): /dashboard jest tylko dla ORG_ADMIN-a, a link na ekranie Next prefetchuje. Bez roli (strony
              /dashboard/* nie przekazują jej - jak w visibleNavItems: brak roli = widok admina) - /dashboard; strony pracownika rolę przekazują. */}
          <Link href={role === undefined ? '/dashboard' : homePathForRole(role)} className="shrink-0" aria-label="Unfooly - strona główna">
            {/* Kolor liter z tokenu tekstu - ciemne na jasnym panelu pracownika, białe w ciemnym panelu administratora (D-237). */}
            <Logo variant="theme" />
          </Link>

          {/* min-w-0 + przewijanie poziome WEWNĄTRZ paska (od lg w górę - poniżej lg pasek zastępuje hamburger). */}
          <nav className="hidden h-16 min-w-0 flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap [&>*]:shrink-0 lg:flex">
            {visibleItems.map((item) => {
              if (!item.built) {
                return (
                  <span
                    key={item.label}
                    className="hidden h-full cursor-default items-center gap-2 border-b-2 border-transparent px-3 font-semibold text-muted-2 md:flex"
                  >
                    {item.label}
                    <span className="rounded-full border border-border bg-paper px-[7px] py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-muted">
                      Wkrótce
                    </span>
                  </span>
                );
              }
              const isActive = item.href === activeHref;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex h-full items-center border-b-2 px-3 font-semibold ${
                    isActive ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* ml-auto zamiast polegania na flex-1 z <nav>: <nav> jest ukryty poniżej lg, więc bez tego ta grupa nie
              miała niczego, co pchałoby ją do prawej krawędzi - lądowała tuż przy logo zamiast przy prawym
              brzegu paska. Od lg <nav> ma flex-1 i tak zajmuje całą wolną przestrzeń przed tą grupą, więc
              ml-auto tam nic nie zmienia - wygląd bez zmian. */}
          <div className="ml-auto flex shrink-0 items-center gap-3 sm:gap-9">
            {userEmail && (
              <Link href="/report" aria-label="Zgłoś podejrzany mail" className={`shrink-0 ${buttonClasses('secondary', 'sm')}`}>
                <span className="sm:hidden">Zgłoś</span>
                <span className="hidden sm:inline">Zgłoś podejrzany mail</span>
              </Link>
            )}

            {userEmail && (
              <UserMenu
                userEmail={userEmail}
                avatarUrl={avatarUrl}
                initials={initialsFromEmail(userEmail)}
                forceClose={drawerOpen}
                onOpenChange={closeDrawerForUserMenu}
              />
            )}

            {/* Ostatni (najbardziej po prawej) na telefonie: logo, "Zgłoś", avatar, HAMBURGER - w tej kolejności.
                44x44 (h-11 w-11, nie h-10 w-10) - docelowy rozmiar dotykowego celu; -mr-2 pozwala celowi sięgać
                w padding paska (px-4), więc jest bliżej prawdziwej krawędzi ekranu niż wcześniej (kod review PR
                #41: ikona w środku i tak przesuwa się z nim o ok. 6 px - to zamierzone, nie efekt uboczny). */}
            <button
              ref={hamburgerRef}
              type="button"
              onClick={() => setDrawerOpen((open) => !open)}
              aria-label={drawerOpen ? 'Zamknij menu' : 'Otwórz menu'}
              aria-expanded={drawerOpen}
              aria-controls={drawerId}
              className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-btn text-muted hover:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:hidden"
            >
              {drawerOpen ? <X aria-hidden="true" className="h-5 w-5" /> : <Menu aria-hidden="true" className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Tło i panel są RODZEŃSTWEM headera, nie jego dziećmi: header ma WŁASNY kontekst nakładania (sticky +
          z-index), więc jego potomkowie z jawnym z-index (np. to tło) i tak biją niepozycjonowane/z-auto
          rodzeństwo (hamburger, UserMenu) WEWNĄTRZ tego kontekstu, niezależnie od z-index samego headera - kod
          review PR #39: hamburger/avatar były niedostępne pod otwartym tłem. Dodatkowo tło i panel zaczynają się
          POD paskiem (top-[calc(4rem+env(safe-area-inset-top))], nie inset-0/inset-y-0 - ta sama wysokość paska co
          jego min-h powyżej, bo notch/wyspa powiększają pasek o safe-area-inset-top) - pasek (z logo/Zgłoś/avatar/
          hamburgerem) zostaje w pełni widoczny i klikalny nad nimi przez cały czas, więc hamburger jest
          niezawodnym, zawsze osiągalnym przyciskiem zamknięcia (bez potrzeby drugiego przycisku "X" w środku
          panelu). */}
      <div
        aria-hidden="true"
        onClick={() => setDrawerOpen(false)}
        className={`fixed inset-x-0 top-[calc(4rem+env(safe-area-inset-top))] bottom-0 z-30 bg-black/40 transition-opacity duration-200 motion-reduce:transition-none lg:hidden ${
          drawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <div
        id={drawerId}
        ref={drawerRef}
        role="dialog"
        // Celowo BEZ aria-modal="true" (code review PR #39, drobiazgi): pętla fokusu obejmuje hamburger, który
        // jest POZA tym elementem (rodzeństwo headera) - aria-modal każe czytnikom ekranu (np. VoiceOver)
        // traktować wszystko poza dialogiem jako nieaktywne, co zrobiłoby hamburger nieosiągalnym w ich własnej
        // nawigacji, sprzecznie z tym, co faktycznie robi nasza pętla Tab. To panel typu disclosure (jak
        // UserMenu), nie prawdziwy modal - `aria-expanded`/`aria-controls` na hamburgerze już to opisują.
        aria-label="Menu"
        aria-hidden={!drawerOpen}
        tabIndex={-1}
        className={`fixed right-0 top-[calc(4rem+env(safe-area-inset-top))] bottom-0 z-40 flex w-full max-w-[320px] flex-col overflow-y-auto bg-surface shadow-card transition-transform duration-200 motion-reduce:transition-none lg:hidden ${
          drawerOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
          {visibleItems.map((item, index) => {
            // Celowo widoczne tu ZAWSZE (w pasku desktopowym "Wkrótce" jest ukryte poniżej md, bo pasek ma mało
            // miejsca) - pełna lista modułów MVP w rozwijanym panelu jest czytelniejsza niż ucinanie jej.
            if (!item.built) {
              return (
                <span key={item.label} className="flex items-center gap-2 rounded-btn px-3 py-2 font-semibold text-muted-2">
                  {item.label}
                  <span className="rounded-full border border-border bg-paper px-[7px] py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-muted">
                    Wkrótce
                  </span>
                </span>
              );
            }
            const isActive = item.href === activeHref;
            return (
              <Link
                key={item.label}
                ref={index === firstBuiltIndex ? firstLinkRef : undefined}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setDrawerOpen(false)}
                tabIndex={drawerOpen ? undefined : -1}
                className={`flex min-h-11 items-center rounded-btn px-3 font-semibold ${isActive ? 'bg-accent-soft text-ink' : 'text-muted hover:bg-hover hover:text-ink'}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {userEmail && (
          <DrawerUserSection userEmail={userEmail} drawerOpen={drawerOpen} onNavigate={() => setDrawerOpen(false)} />
        )}
      </div>
    </>
  );
}

// Wydzielone z Topbar: useLogout() (a więc i useRouter()) ma się wywoływać WYŁĄCZNIE, gdy ta sekcja faktycznie się
// montuje (userEmail prawdziwe) - dokładnie tak jak już robi to UserMenu. Wywołanie useLogout() wprost w Topbar,
// niezależnie od userEmail, wymagałoby useRouter w KAŻDYM teście renderującym Topbar (także z userEmail: null) -
// złapane przez testy stron (dashboard/achievements/users), które mockują next/navigation bez useRouter.
function DrawerUserSection({
  userEmail,
  drawerOpen,
  onNavigate,
}: {
  userEmail: string;
  drawerOpen: boolean;
  onNavigate: () => void;
}) {
  const { logout, isLoggingOut } = useLogout();

  // Jak UserMenu: NAJPIERW await logout() (użytkownik widzi "Wylogowywanie…" w OTWARTYM panelu przez czas
  // żądania), dopiero potem zamknięcie - odwrotna kolejność chowała stan ładowania w zamkniętym, aria-hidden
  // panelu i dawała brak jakiejkolwiek informacji zwrotnej na czas fetch()a (code review PR #39). Panel i tak
  // zamknie się sam przez efekt zmiany pathname (logout() kończy się router.push('/login')), ale onNavigate()
  // tutaj też - na wypadek błędu sieci, po którym useLogout i tak przechodzi na /login (patrz jego komentarz).
  async function handleLogout() {
    await logout();
    onNavigate();
  }

  return (
    <div className="shrink-0 border-t border-border p-3">
      <Link
        href="/report"
        onClick={onNavigate}
        tabIndex={drawerOpen ? undefined : -1}
        className="flex min-h-11 items-center rounded-btn px-3 font-semibold text-muted hover:bg-hover hover:text-ink"
      >
        Zgłoś podejrzany mail
      </Link>
      <Link
        href="/account"
        onClick={onNavigate}
        tabIndex={drawerOpen ? undefined : -1}
        className="flex min-h-11 items-center gap-2 rounded-btn px-3 font-semibold text-muted hover:bg-hover hover:text-ink"
      >
        <Settings size={16} strokeWidth={2} aria-hidden="true" />
        Ustawienia konta
      </Link>
      <p className="break-all px-3 pb-1 pt-2 text-[13px] font-semibold text-muted">{userEmail}</p>
      <button
        type="button"
        onClick={handleLogout}
        disabled={isLoggingOut}
        tabIndex={drawerOpen ? undefined : -1}
        className="flex min-h-11 w-full items-center gap-2 rounded-btn px-3 text-left font-semibold text-muted hover:bg-hover hover:text-ink disabled:cursor-default disabled:opacity-50"
      >
        <LogOut size={16} strokeWidth={2} aria-hidden="true" />
        {isLoggingOut ? 'Wylogowywanie…' : 'Wyloguj'}
      </button>
    </div>
  );
}
