'use client';

import Link from 'next/link';
import type { Role } from '@cyberszkolo/shared';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ChevronsLeft, ChevronsRight, Power } from 'lucide-react';
import { initialsFromEmail } from '@/lib/avatar';
import { useLogout } from '@/lib/use-logout';
import { useMyAvatar } from '@/lib/use-my-avatar';
import Logo from '../Logo';
import UserMenu from '../UserMenu';
import { buttonClasses, FOCUS_RING } from '../ui/Button';
import { activeNavHref, SIDEBAR_COOKIE, SIDEBAR_STORAGE_KEY, visibleNavItems } from './nav';

function readStoredExpanded(): boolean | null {
  try {
    const value = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    return value === null ? null : value === '1';
  } catch {
    // Tryb prywatny / zablokowane localStorage - zostaje stan z serwera (cookie).
    return null;
  }
}

function storeExpanded(expanded: boolean) {
  const value = expanded ? '1' : '0';
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, value);
  } catch {
    // bez localStorage - zostaje cookie
  }
  document.cookie = `${SIDEBAR_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
}

// Panel administratora od lg (D-257): pasek boczny z okrągłymi ikonami 44 px (aktywna wypełniona akcentem z poświatą; podpowiedź
// i aria-label na każdej; przycisk rozwijania do 240 px z nazwami) i treść w ramie z promieniem 34 px. Poniżej lg pasek boczny i rama
// znikają - nawigację daje górny pasek z burgerem (Topbar), a treść leży wprost na tle strony.
export default function AdminShell({
  userEmail,
  role,
  initialExpanded = false,
  children,
}: {
  userEmail: string | null;
  role?: Role;
  // Stan z cookie odczytany na serwerze (AppShell) - pierwszy render ma właściwą szerokość, bez rozjazdu hydracji i bez skoku układu.
  initialExpanded?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(initialExpanded);
  // Animacja szerokości tylko po kliknięciu - nie przy uzgadnianiu stanu po montażu.
  const [animate, setAnimate] = useState(false);
  const items = visibleNavItems(role);
  const activeHref = activeNavHref(items, pathname);

  // localStorage jest źródłem prawdy (decyzja właściciela); cookie tylko podpowiada serwerowi. Rozjazd (np. cookie wygasło) - uzgadniamy
  // bez animacji i odświeżamy cookie.
  useEffect(() => {
    const stored = readStoredExpanded();
    if (stored !== null && stored !== initialExpanded) {
      setExpanded(stored);
      storeExpanded(stored);
    }
  }, [initialExpanded]);

  function toggle() {
    const next = !expanded;
    setAnimate(true);
    setExpanded(next);
    storeExpanded(next);
  }
  const transition = animate ? 'duration-base ease-out-soft motion-reduce:transition-none' : 'transition-none';

  return (
    <>
      <aside
        aria-label="Panel administratora"
        data-expanded={expanded ? 'true' : 'false'}
        // Bez `overflow` na pasku: podpowiedzi wychodzą w prawo poza jego szerokość i przy overflow-hidden/auto byłyby ucinane.
        // Wysokość: pełne odstępy potrzebują ~712 px; w oknie niższym niż 760 px (laptop 1366×768) tryb zwarty (~580 px), a dopiero
        // poniżej 600 px przewijanie paska (podpowiedzi wtedy ucięte, ale „Rozwiń menu” i „Wyloguj” osiągalne).
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col gap-3.5 py-6 transition-[width] lg:flex [@media(max-height:760px)]:gap-1.5 [@media(max-height:760px)]:py-3 [@media(max-height:600px)]:overflow-y-auto ${transition} ${
          expanded ? 'w-60 px-5' : 'w-24 items-center px-0'
        }`}
      >
        <Link
          href="/dashboard"
          aria-label="Unfooly - strona główna"
          className={`mb-5 flex h-[50px] shrink-0 [@media(max-height:760px)]:mb-2 items-center rounded-full ${FOCUS_RING} ${
            expanded ? 'px-2' : 'w-[50px] justify-center border border-border bg-surface'
          }`}
        >
          {expanded ? (
            <Logo variant="theme" height={28} />
          ) : (
            <span aria-hidden="true" className="text-[22px] font-extrabold leading-none">
              u<span className="text-accent">.</span>
            </span>
          )}
        </Link>

        <nav aria-label="Nawigacja" className={`flex flex-col gap-3.5 [@media(max-height:760px)]:gap-1.5 ${expanded ? '' : 'items-center'}`}>
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = item.href === activeHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`group relative flex h-11 shrink-0 items-center rounded-full border font-semibold transition-colors ${FOCUS_RING} ${
                  expanded ? 'w-full gap-3 px-3' : 'w-11 justify-center'
                } ${isActive ? 'border-accent-solid bg-accent-solid text-white shadow-glow' : 'border-border text-ink hover:bg-hover'}`}
              >
                <Icon aria-hidden="true" size={19} strokeWidth={2} className="shrink-0" />
                {expanded ? (
                  <span className="min-w-0 truncate text-sm">{item.label}</span>
                ) : (
                  // Podpowiedź (wizualna - nazwę dostępną daje aria-label): na kursorze i fokusie z klawiatury, nieprzezroczyste tło.
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-full top-1/2 z-40 ml-3 -translate-y-1/2 whitespace-nowrap rounded-full border border-border bg-surface px-3 py-1.5 text-[13px] font-semibold text-ink opacity-0 transition-opacity duration-fast group-hover:opacity-100 group-focus-visible:opacity-100"
                  >
                    {item.label}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <span className="flex-1" />

        <SidebarButton
          expanded={expanded}
          label={expanded ? 'Zwiń menu' : 'Rozwiń menu'}
          onClick={toggle}
          ariaExpanded={expanded}
          icon={expanded ? <ChevronsLeft aria-hidden="true" size={19} strokeWidth={2} /> : <ChevronsRight aria-hidden="true" size={19} strokeWidth={2} />}
        />
        {userEmail && <LogoutButton expanded={expanded} />}
      </aside>

      {/* Rama treści: od lg odsunięta o szerokość paska bocznego, 14 px od krawędzi okna. Jedyna plama poświaty panelu (page-glow). */}
      {/* Wydruk raportu: bez odsunięcia i ramy (pasek boczny i tak znika - globals.css, @media print). */}
      <div
        className={`transition-[padding] lg:py-3.5 lg:pr-3.5 print:!p-0 ${transition} ${expanded ? 'lg:pl-60' : 'lg:pl-24'}`}
      >
        <div className="page-glow min-h-[calc(100dvh-4rem)] bg-paper lg:min-h-[calc(100dvh-28px)] lg:rounded-[34px] lg:border lg:border-border lg:bg-frame print:!min-h-0 print:!rounded-none print:!border-0 print:!bg-transparent">
          {userEmail && <FrameBar userEmail={userEmail} />}
          {children}
        </div>
      </div>
    </>
  );
}

function SidebarButton({
  expanded,
  label,
  icon,
  onClick,
  ariaExpanded,
  disabled,
}: {
  expanded: boolean;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  ariaExpanded?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-expanded={ariaExpanded}
      className={`group relative flex h-11 shrink-0 items-center rounded-full border border-border font-semibold text-ink transition-colors hover:bg-hover disabled:cursor-default disabled:opacity-50 ${FOCUS_RING} ${
        expanded ? 'w-full gap-3 px-3' : 'w-11 justify-center'
      }`}
    >
      {icon}
      {expanded ? (
        <span className="min-w-0 truncate text-sm">{label}</span>
      ) : (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-full top-1/2 z-40 ml-3 -translate-y-1/2 whitespace-nowrap rounded-full border border-border bg-surface px-3 py-1.5 text-[13px] font-semibold text-ink opacity-0 transition-opacity duration-fast group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          {label}
        </span>
      )}
    </button>
  );
}

// Osobny komponent: useLogout (router) tylko przy zalogowanym użytkowniku - jak DrawerUserSection w Topbar.
function LogoutButton({ expanded }: { expanded: boolean }) {
  const { logout, isLoggingOut } = useLogout();
  return (
    <SidebarButton
      expanded={expanded}
      label={isLoggingOut ? 'Wylogowywanie…' : 'Wyloguj'}
      onClick={() => void logout()}
      disabled={isLoggingOut}
      icon={<Power aria-hidden="true" size={19} strokeWidth={2} />}
    />
  );
}

// Pasek w ramie (od lg): „Zgłoś podejrzany mail” i menu użytkownika - w panelu administratora nie ma już górnego paska.
function FrameBar({ userEmail }: { userEmail: string }) {
  const { avatarUrl } = useMyAvatar(userEmail);
  return (
    <div className="hidden items-center justify-end gap-3 px-10 pt-6 print:hidden lg:flex">
      <Link href="/report" className={buttonClasses('secondary')}>
        Zgłoś podejrzany mail
      </Link>
      <UserMenu userEmail={userEmail} avatarUrl={avatarUrl} initials={initialsFromEmail(userEmail)} />
    </div>
  );
}
