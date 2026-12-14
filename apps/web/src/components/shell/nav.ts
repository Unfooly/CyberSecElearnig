import { Role } from '@cyberszkolo/shared';
import { BookOpen, FileText, Flag, GraduationCap, LayoutGrid, Send, Settings, ShieldCheck, Trophy, Users, type IconComponent } from '@/components/icons';

// Menu boczne (D-298, styl „dashboard-saas”): jedno menu 228 px dla administratora i pracownika; na telefonie to samo menu w panelu
// pod przyciskiem. Kolejność = kolejność w menu. Widoczność po roli to wyłącznie UX - dostęp egzekwują middleware.ts i apps/api.
export interface NavItem {
  label: string;
  href: string;
  icon: IconComponent;
  /** Licznik przy pozycji (dziś: nowe zgłoszenia u administratora). */
  badge?: 'newReports';
}

// Pozycje wspólne dla administratora i pracownika (jedno miejsce etykiety, adresu i ikony).
const MODULES_NAV: NavItem = { label: 'Moduły', href: '/courses', icon: BookOpen };
const ACHIEVEMENTS_NAV: NavItem = { label: 'Osiągnięcia', href: '/courses/achievements', icon: ShieldCheck };
// Ranking - u pracownika tylko gdy organizacja go włączyła (`rankingEnabled` z GET /users/me/nav; nieznane = bez pozycji).
export const RANKING_NAV: NavItem = { label: 'Ranking', href: '/courses/ranking', icon: Trophy };

// Administrator organizacji (i strony /dashboard/**, które nie przekazują roli - middleware wpuszcza tam tylko ORG_ADMIN).
// Moduły, Osiągnięcia i Ranking (D-312): administrator też przechodzi szkolenia i widzi ranking swojej organizacji. Ranking zawsze -
// to administrator go włącza i wyłącza; strona przy wyłączonym rankingu mówi, że jest wyłączony.
export const ADMIN_NAV: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutGrid },
  { label: 'Zespół', href: '/dashboard/users', icon: Users },
  // „Szkolenia” (dawniej „Przypisania”, D-332) - adres bez zmian.
  { label: 'Szkolenia', href: '/dashboard/assignments', icon: GraduationCap },
  { label: 'Kampanie', href: '/dashboard/phishing/campaigns', icon: Send },
  { label: 'Szablony', href: '/dashboard/phishing/templates', icon: FileText },
  { label: 'Zgłoszenia', href: '/reports', icon: Flag, badge: 'newReports' },
  MODULES_NAV,
  ACHIEVEMENTS_NAV,
  RANKING_NAV,
  { label: 'Ustawienia', href: '/dashboard/settings', icon: Settings },
];

// Pracownik.
export const EMPLOYEE_NAV: NavItem[] = [MODULES_NAV, ACHIEVEMENTS_NAV];

// Kierownik działu: menu pracownika + skrzynka zgłoszeń własnego działu (bez licznika - widzi wyłącznie ograniczoną listę).
const MANAGER_REPORTS: NavItem = { label: 'Zgłoszenia', href: '/reports', icon: Flag };

/**
 * Menu administratora - rola nieznana to strony /dashboard/**, do których middleware wpuszcza tylko ORG_ADMIN (nie przekazują roli).
 * SUPER_ADMIN (panel operacyjny, nie klient) dostaje menu pracownika.
 */
export function isAdminShell(role: Role | undefined): boolean {
  return role === undefined || role === Role.ORG_ADMIN;
}

export function visibleNavItems(role: Role | undefined, rankingEnabled: boolean | null = null): NavItem[] {
  if (isAdminShell(role)) return ADMIN_NAV;
  const employee = rankingEnabled === true ? [...EMPLOYEE_NAV, RANKING_NAV] : EMPLOYEE_NAV;
  return role === Role.DEPARTMENT_MANAGER ? [...employee, MANAGER_REPORTS] : employee;
}

// Podświetlenie aktywnej pozycji - najdłuższy pasujący prefiks wygrywa (/courses/achievements to „Osiągnięcia”, nie „Moduły”).
export function activeNavHref(items: NavItem[], pathname: string): string | undefined {
  return items
    .map((item) => item.href)
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
}

/** Podpis pod imieniem w wierszu użytkownika: rola administratora albo poziom pracownika. */
export function userRowCaption(role: Role | undefined, level: number | null): string | null {
  if (isAdminShell(role)) return 'Administrator';
  return level === null ? null : `Poziom ${new Intl.NumberFormat('pl-PL').format(level)}`;
}
