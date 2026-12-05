import { Role } from '@cyberszkolo/shared';
import { ClipboardList, Flag, GraduationCap, LayoutGrid, Mail, Settings, Trophy, Users, type LucideIcon } from 'lucide-react';

// Pozycje nawigacji wspólne dla paska górnego (Topbar: panel pracownika i telefon) i paska bocznego administratora (AdminSidebar, D-257).
// Kolejność = kolejność ikon w pasku bocznym z makiety.
export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  // Zbudowane ekrany - reszta to nieaktywne placeholdery odzwierciedlające moduły MVP z CLAUDE.md (dziś wszystkie są zbudowane).
  built: boolean;
  // Pozycja panelu administratora organizacji - ukrywana dla innych ról (EMPLOYEE nie widzi modułów zarządzania, w tym symulacji
  // phishingowych). To wyłącznie UX: dostęp egzekwują middleware.ts i apps/api (RolesGuard).
  adminOnly?: boolean;
  // Widoczność dla wskazanych ról (np. skrzynka zgłoszeń: ORG_ADMIN i DEPARTMENT_MANAGER); ma pierwszeństwo przed adminOnly.
  visibleFor?: Role[];
}

export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutGrid, built: true, adminOnly: true },
  { label: 'Zespół', href: '/dashboard/users', icon: Users, built: true, adminOnly: true },
  { label: 'Przypisania', href: '/dashboard/assignments', icon: ClipboardList, built: true, adminOnly: true },
  { label: 'Kursy', href: '/courses', icon: GraduationCap, built: true },
  { label: 'Kampanie phishingowe', href: '/dashboard/phishing/campaigns', icon: Mail, built: true, adminOnly: true },
  { label: 'Zgłoszenia', href: '/reports', icon: Flag, built: true, visibleFor: [Role.ORG_ADMIN, Role.DEPARTMENT_MANAGER] },
  { label: 'Osiągnięcia', href: '/courses/achievements', icon: Trophy, built: true },
  { label: 'Ustawienia', href: '/dashboard/settings', icon: Settings, built: true, adminOnly: true },
];

// Stan paska bocznego (zwinięty 96 px / rozwinięty 240 px z nazwami, D-257): zapamiętany w localStorage i powielony w cookie, żeby
// serwer od razu wyrenderował właściwą szerokość (szkielet montuje się na każdej stronie - bez tego pasek „przeskakiwałby” przy każdym
// przejściu). Wartość bez danych osobowych: '1' albo '0'.
export const SIDEBAR_STORAGE_KEY = 'unfooly.sidebar.expanded';
export const SIDEBAR_COOKIE = 'unfooly_sidebar';

/**
 * Panel administratora (pasek boczny i rama) - rola nieznana to strony /dashboard/**, do których middleware wpuszcza tylko ORG_ADMIN
 * (nie przekazują roli). Strony pracownika przekazują rolę z tokenu sprawdzonego przez middleware. SUPER_ADMIN (panel operacyjny, nie
 * klient) dostaje szkielet pracownika - pozycje administratora organizacji i tak nie są dla niego.
 */
export function isAdminShell(role: Role | undefined): boolean {
  return role === undefined || role === Role.ORG_ADMIN;
}

// Ta sama logika filtrowania po roli w pasku górnym, panelu mobilnym i pasku bocznym - jedno miejsce prawdy.
export function visibleNavItems(role: Role | undefined): NavItem[] {
  return NAV_ITEMS.filter((item) =>
    item.visibleFor ? role === undefined || item.visibleFor.includes(role) : !item.adminOnly || role === undefined || role === Role.ORG_ADMIN,
  );
}

// Podświetlenie aktywnej pozycji - najdłuższy pasujący prefiks wygrywa (bez tego /courses/achievements podświetlałoby jednocześnie
// "Kursy" i "Osiągnięcia", oba są prefiksami).
export function activeNavHref(items: NavItem[], pathname: string): string | undefined {
  const builtHrefs = items.filter((item) => item.built).map((item) => item.href);
  return builtHrefs.filter((href) => pathname === href || pathname.startsWith(`${href}/`)).sort((a, b) => b.length - a.length)[0];
}
