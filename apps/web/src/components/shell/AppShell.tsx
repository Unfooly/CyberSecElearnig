import type { Role } from '@cyberszkolo/shared';
import type { ReactNode } from 'react';
import type { NavSummary } from '@/lib/nav-summary';
import ThemeScope from '../theme/ThemeScope';
import SkipLink from './SkipLink';
import ShellNav from './Sidebar';
import { isAdminShell } from './nav';

// Szkielet stron zalogowanych (D-298, styl „dashboard-saas”): jedno menu boczne 228 px dla administratora i pracownika (od lg), na
// telefonie pasek z logo i menu w panelu. Motyw jasny/ciemny wg preferencji (ThemeScope). Treść odsunięta o szerokość menu.
// Odtwarzacz kursu nie używa szkieletu (PlayerStage jest całym chromem strony) i ma własny motyw.
export default function AppShell({
  userEmail,
  role,
  children,
  currentPath,
  navPreview,
}: {
  userEmail: string | null;
  role?: Role;
  children: ReactNode;
  /** Tylko podglądy /dev: adres udawanej strony (podświetlenie aktywnej pozycji menu). */
  currentPath?: string;
  /** Tylko podglądy /dev: dane wiersza użytkownika bez pobierania z API (ta sama osoba w menu i na stronie). */
  navPreview?: NavSummary;
}) {
  return (
    <ThemeScope data-shell={isAdminShell(role) ? 'admin' : 'employee'} className="min-h-dvh bg-paper text-ink">
      <SkipLink />
      <ShellNav userEmail={userEmail} role={role} currentPath={currentPath} navPreview={navPreview} />
      <div id="main" className="lg:pl-[228px] print:!pl-0">
        {children}
      </div>
    </ThemeScope>
  );
}
