'use client';

import Link from 'next/link';
import type { Role } from '@cyberszkolo/shared';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { LogOut, Menu, Settings, ShieldAlert, X } from '@/components/icons';
import IconCredit from '@/components/IconCredit';
import { initialsFromEmail } from '@/lib/avatar';
import { homePathForRole } from '@/lib/home-path';
import { parseThemePreference, THEME_CHANGE_EVENT, THEME_OPTIONS, themeCookie, type ThemePreference } from '@/lib/theme';
import { useLogout } from '@/lib/use-logout';
import { useNavSummary } from '@/lib/use-nav-summary';
import type { NavSummary } from '@/lib/nav-summary';
import { FOCUS_RING } from '../ui/Button';
import { activeNavHref, userRowCaption, visibleNavItems } from './nav';

const COUNT = new Intl.NumberFormat('pl-PL');

/** Logo „unfooly.” - tekst w tokenie, kropka w akcencie (makieta dashboard-saas). */
function Wordmark({ role, onNavigate, tabIndex }: { role?: Role; onNavigate?: () => void; tabIndex?: number }) {
  return (
    <Link
      href={role === undefined ? '/dashboard' : homePathForRole(role)}
      onClick={onNavigate}
      tabIndex={tabIndex}
      aria-label="Unfooly - strona główna"
      className={`inline-flex min-h-11 items-center rounded-btn text-[27px] font-extrabold leading-none tracking-[-0.03em] text-ink ${FOCUS_RING}`}
    >
      unfooly<span className="text-accent-ink">.</span>
    </Link>
  );
}

/**
 * Zawartość menu bocznego (D-298): logo, pozycje z wypełnioną ikoną (aktywna = fioletowy tekst, pionowa kreska przy lewej krawędzi,
 * delikatne tło), na dole „Zgłoś podejrzany mail” i wiersz użytkownika. Ta sama zawartość od lg w stałym pasku i na telefonie w panelu.
 */
export function SidebarContent({
  userEmail,
  role,
  summary,
  onNavigate,
  tabbable = true,
  currentPath,
}: {
  userEmail: string | null;
  role?: Role;
  summary: NavSummary;
  onNavigate?: () => void;
  /** Panel telefonu zamknięty - jego linki poza kolejnością Tab. */
  tabbable?: boolean;
  /** Tylko podglądy /dev: adres strony, którą podgląd udaje (jego własny to /dev/...). */
  currentPath?: string;
}) {
  const routerPath = usePathname();
  const pathname = currentPath ?? routerPath;
  const items = visibleNavItems(role, summary.rankingEnabled);
  const activeHref = activeNavHref(items, pathname);
  const tabIndex = tabbable ? undefined : -1;

  return (
    <div className="flex min-h-full flex-col pb-[26px] pt-10">
      {/* Niskie okno (laptop 1366x768): niższe pozycje i mniejszy odstęp pod logo, żeby 10 pozycji administratora (D-312), przycisk
          zgłoszenia i wiersz użytkownika mieściły się bez przewijania menu. */}
      <div className="mb-11 pl-[30px] [@media(max-height:820px)]:mb-6">
        <Wordmark role={role} onNavigate={onNavigate} tabIndex={tabIndex} />
      </div>
      <nav aria-label="Menu główne">
        <ul>
          {items.map((item) => {
            const Icon = item.icon;
            const active = item.href === activeHref;
            const count = item.badge === 'newReports' ? summary.newReports : null;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  tabIndex={tabIndex}
                  aria-current={active ? 'page' : undefined}
                  // D-314 (makiety „new desig”): pozycja jako zaokrąglony wiersz z odstępem od krawędzi, aktywna = jednolite delikatne tło
                  // i fioletowy tekst z kreską przy krawędzi paska (zamiast gradientu); ikony obrysowe.
                  className={`relative mx-3 flex h-11 items-center [@media(max-height:820px)]:h-10 gap-3 rounded-btn pl-[18px] pr-3 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                    active ? 'bg-accent-soft font-semibold text-accent-ink' : 'font-medium text-ink-2 hover:bg-hover hover:text-ink dark:text-muted'
                  }`}
                >
                  {active && <span aria-hidden="true" className="absolute inset-y-2 -left-3 w-[3px] rounded-r bg-accent" />}
                  <Icon aria-hidden="true" size={20} strokeWidth={1.75} className="shrink-0" />
                  <span className="min-w-0 truncate">{item.label}</span>
                  {count !== null && count > 0 && (
                    <span className="ml-0.5 rounded-full bg-accent-soft px-[7px] py-0.5 text-[11px] font-bold tabular-nums text-accent-ink">
                      {COUNT.format(count)}
                      <span className="sr-only"> nowych</span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <span className="min-h-8 flex-1" />

      {userEmail && (
        <>
          <div className="px-3">
            {/* D-314: neutralny obrys z ikoną tarczy zamiast pełnego fioletu - fiolet zostaje dla głównej akcji widoku. */}
            <Link
              href="/report"
              onClick={onNavigate}
              tabIndex={tabIndex}
              className={`inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-btn border border-border bg-transparent px-3 text-sm font-semibold text-ink transition-colors hover:bg-hover ${FOCUS_RING}`}
            >
              <ShieldAlert aria-hidden="true" size={16} strokeWidth={2} className="shrink-0 text-muted" />
              Zgłoś podejrzany mail
            </Link>
          </div>
          <UserRow userEmail={userEmail} role={role} summary={summary} tabbable={tabbable} onNavigate={onNavigate} />
        </>
      )}
    </div>
  );
}

/** Wiersz użytkownika: inicjały, imię, rola albo poziom; klik otwiera menu (konto, motyw); obok „Wyloguj”. */
function UserRow({
  userEmail,
  role,
  summary,
  tabbable,
  onNavigate,
}: {
  userEmail: string;
  role?: Role;
  summary: NavSummary;
  tabbable: boolean;
  onNavigate?: () => void;
}) {
  const { logout, isLoggingOut } = useLogout();
  const [open, setOpen] = useState(false);
  const [preference, setPreference] = useState<ThemePreference>('system');
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tabIndex = tabbable ? undefined : -1;

  const initials = summary.firstName ? `${Array.from(summary.firstName)[0]}${summary.lastInitial ?? ''}`.toLocaleUpperCase('pl-PL') : initialsFromEmail(userEmail);
  const name = summary.firstName ? `${summary.firstName}${summary.lastInitial ? ` ${summary.lastInitial}.` : ''}` : userEmail.split('@')[0];
  const caption = userRowCaption(role, summary.level);

  useEffect(() => {
    if (!open) return;
    const root = containerRef.current?.closest('[data-ui]');
    setPreference(parseThemePreference(root?.getAttribute('data-theme-pref')));
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    const container = containerRef.current;
    // Tylko fokus przeniesiony na element POZA menu (Tab) zamyka; relatedTarget null (klik w etykietę, przełączenie karty) - nie:
    // klik poza menu łapie pointerdown wyżej.
    function onFocusOut(event: FocusEvent) {
      const next = event.relatedTarget as Node | null;
      if (next && !container?.contains(next)) setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    container?.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
      container?.removeEventListener('focusout', onFocusOut);
    };
  }, [open]);

  function choose(next: ThemePreference) {
    setPreference(next);
    document.cookie = themeCookie(next);
    for (const element of document.querySelectorAll('[data-ui="saas"]')) element.setAttribute('data-theme-pref', next);
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }

  return (
    <div ref={containerRef} className="relative mt-5 flex items-center gap-1 border-t border-border px-5 pb-4 pt-4">
      <button
        ref={triggerRef}
        type="button"
        tabIndex={tabIndex}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Menu użytkownika: ${name}`}
        onClick={() => setOpen((value) => !value)}
        className={`flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-btn text-left ${FOCUS_RING}`}
      >
        {/* D-314: neutralny awatar (grafit z cienką ramką) zamiast pełnego fioletu. */}
        <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-raised text-[13px] font-bold text-ink">
          {initials}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13.5px] font-bold text-ink" title={summary.firstName ? name : userEmail}>
            <bdi>{name}</bdi>
          </span>
          {caption && <span className="block truncate text-xs text-muted">{caption}</span>}
        </span>
      </button>
      <button
        type="button"
        tabIndex={tabIndex}
        onClick={() => void logout().then(() => onNavigate?.())}
        disabled={isLoggingOut}
        aria-label={isLoggingOut ? 'Wylogowywanie…' : 'Wyloguj'}
        title="Wyloguj"
        className={`grid h-11 w-11 shrink-0 place-items-center rounded-btn text-muted hover:bg-hover hover:text-ink disabled:opacity-50 ${FOCUS_RING}`}
      >
        <LogOut aria-hidden="true" size={20} strokeWidth={2} />
      </button>

      {open && (
        <div id={menuId} className="absolute bottom-full left-5 right-5 z-50 mb-2 rounded-card bg-surface p-2 shadow-[0_8px_24px_-12px_rgba(22,17,30,0.35)] ring-1 ring-border">
          <p className="truncate px-2 pb-2 pt-1 text-[13px] text-muted" title={userEmail}>
            {userEmail}
          </p>
          <Link
            href="/account"
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
            className={`flex min-h-11 items-center gap-2 rounded-btn px-2 text-sm font-semibold text-ink hover:bg-hover ${FOCUS_RING}`}
          >
            <Settings aria-hidden="true" size={16} strokeWidth={2} />
            Ustawienia konta
          </Link>
          <fieldset className="mt-1 border-t border-border px-2 pt-2">
            <legend className="sr-only">Motyw</legend>
            <p aria-hidden="true" className="pb-1 text-[13px] font-medium text-muted">
              Motyw
            </p>
            <div className="space-y-0.5">
              {THEME_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-btn px-2 text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                    preference === option.value ? 'bg-accent-soft text-accent-ink' : 'text-ink hover:bg-hover'
                  }`}
                >
                  <input type="radio" name={`${menuId}-motyw`} value={option.value} checked={preference === option.value} onChange={() => choose(option.value)} className="sr-only" />
                  <span aria-hidden="true" className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 ${preference === option.value ? 'border-accent' : 'border-border-strong'}`}>
                    {preference === option.value && <span className="h-2 w-2 rounded-full bg-accent" />}
                  </span>
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          {/* D-327: przypis wymagany przez darmową licencję Flaticon. */}
          <IconCredit className="mt-1 block border-t border-border px-2 pb-1 pt-2 text-[12px] text-muted" />
        </div>
      )}
    </div>
  );
}

/** Menu boczne od lg i pasek z panelem na telefonie - jedno pobranie danych wiersza użytkownika dla obu. */
export default function ShellNav({
  userEmail,
  role,
  currentPath,
  navPreview,
}: {
  userEmail: string | null;
  role?: Role;
  /** Tylko podglądy /dev - patrz AppShell. */
  currentPath?: string;
  navPreview?: NavSummary;
}) {
  const fetched = useNavSummary(navPreview ? null : userEmail);
  const summary = navPreview ?? fetched;
  return (
    <>
      <MobileNav userEmail={userEmail} role={role} summary={summary} currentPath={currentPath} />
      <DesktopSidebar userEmail={userEmail} role={role} summary={summary} currentPath={currentPath} />
    </>
  );
}

type NavProps = { userEmail: string | null; role?: Role; summary: NavSummary; currentPath?: string };

/** Stałe menu boczne od lg (228 px). */
function DesktopSidebar({ userEmail, role, summary, currentPath }: NavProps) {
  return (
    <aside aria-label="Menu" className="fixed inset-y-0 left-0 z-30 hidden w-[228px] overflow-y-auto border-r border-border bg-surface print:hidden lg:block">
      <SidebarContent userEmail={userEmail} role={role} summary={summary} currentPath={currentPath} />
    </aside>
  );
}

/**
 * Telefon i tablet (< lg): pasek z logo i przyciskiem menu; menu boczne w panelu z lewej (dialog modalny: fokus w środku, Escape
 * i tło zamykają, fokus wraca na przycisk).
 */
function MobileNav({ userEmail, role, summary, currentPath }: NavProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) {
      if (wasOpen.current) triggerRef.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.querySelector<HTMLElement>('button, a[href]')?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        // Otwarte menu użytkownika w panelu: Escape zamyka tylko je (jedna warstwa naraz).
        if (panelRef.current?.querySelector('[aria-expanded="true"]')) return;
        setOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      // Z grupy radio Tab odwiedza tylko zaznaczone - niezaznaczone nie mogą być „ostatnim” elementem pułapki.
      const focusable = [...panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])')].filter(
        (element) => element.tabIndex !== -1 && !(element instanceof HTMLInputElement && element.type === 'radio' && !element.checked),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    const query = window.matchMedia('(min-width: 1024px)');
    const onBreakpoint = (event: MediaQueryListEvent) => event.matches && setOpen(false);
    query.addEventListener?.('change', onBreakpoint);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      query.removeEventListener?.('change', onBreakpoint);
    };
  }, [open]);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-[calc(4rem+env(safe-area-inset-top))] items-center justify-between bg-surface pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(0.5rem+env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] print:hidden lg:hidden">
        <Wordmark role={role} />
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Otwórz menu"
          aria-expanded={open}
          aria-controls={panelId}
          className={`grid h-11 w-11 place-items-center rounded-btn text-ink hover:bg-hover ${FOCUS_RING}`}
        >
          <Menu aria-hidden="true" size={22} />
        </button>
      </header>

      <div
        aria-hidden="true"
        onClick={() => setOpen(false)}
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity duration-base motion-reduce:transition-none lg:hidden ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />
      <div
        id={panelId}
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        aria-hidden={!open}
        className={`fixed inset-y-0 left-0 z-50 w-[min(300px,88vw)] overflow-y-auto bg-surface pb-[env(safe-area-inset-bottom)] transition-transform duration-base motion-reduce:transition-none lg:hidden ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Zamknij menu"
          tabIndex={open ? undefined : -1}
          className={`absolute right-2 top-[calc(0.5rem+env(safe-area-inset-top))] grid h-11 w-11 place-items-center rounded-btn text-muted hover:bg-hover hover:text-ink ${FOCUS_RING}`}
        >
          <X aria-hidden="true" size={22} />
        </button>
        <SidebarContent userEmail={userEmail} role={role} summary={summary} onNavigate={() => setOpen(false)} tabbable={open} currentPath={currentPath} />
      </div>
    </>
  );
}
