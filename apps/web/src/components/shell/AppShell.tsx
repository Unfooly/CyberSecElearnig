import type { Role } from '@cyberszkolo/shared';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import Topbar from '../Topbar';
import AdminShell from './AdminShell';
import { isAdminShell, SIDEBAR_COOKIE } from './nav';

/** Stan paska bocznego z cookie (D-257) - poza żądaniem (testy komponentu) cookies() rzuca, wtedy zwinięty. */
function sidebarExpandedFromCookie(): boolean {
  try {
    return cookies().get(SIDEBAR_COOKIE)?.value === '1';
  } catch {
    return false;
  }
}

// Szkielet stron zalogowanych (D-257): jedna ciemna paleta dla panelu administratora i pracownika.
// - ORG_ADMIN (i strony /dashboard/**, które nie przekazują roli): od lg pasek boczny + treść w ramie; poniżej lg górny pasek z burgerem.
// - Pracownik i kierownik działu: poziomy pasek 68 px, bez paska bocznego; plama poświaty u góry strony.
// Odtwarzacz kursu nie używa szkieletu (PlayerStage jest całym chromem strony) i zostaje jasny.
export default function AppShell({ userEmail, role, children }: { userEmail: string | null; role?: Role; children: ReactNode }) {
  const admin = isAdminShell(role);
  return (
    <div data-theme="dark" data-shell={admin ? 'admin' : 'employee'} className={`min-h-dvh bg-paper text-ink ${admin ? '' : 'page-glow'}`}>
      <Topbar userEmail={userEmail} role={role} />
      {admin ? (
        <AdminShell userEmail={userEmail} role={role} initialExpanded={sidebarExpandedFromCookie()}>
          {children}
        </AdminShell>
      ) : (
        children
      )}
    </div>
  );
}
