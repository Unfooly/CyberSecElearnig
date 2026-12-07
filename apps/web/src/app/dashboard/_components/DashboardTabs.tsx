import Link from 'next/link';
import { FOCUS_RING } from '@/components/ui/Button';
import { plural } from '@/lib/plural';
import { DASHBOARD_TABS, dashboardHref, type DashboardTab } from '@/lib/dashboard-tabs';
import type { SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import ActiveTabIntoView from './ActiveTabIntoView';

const NAV_ID = 'dashboard-tabs';

// Zakładki dashboardu (przebudowa 2026-12-07): zwykłe linki z `?widok=` (strona renderuje się na serwerze, adres da się wysłać i odświeżyć),
// bieżąca oznaczona aria-current - to nawigacja między widokami, nie wzorzec ARIA tabs. Na komputerze podkreślone napisy, na telefonie
// przewijany poziomo rząd pigułek. „Zgłoszenia” z licznikiem zgłoszeń do oceny.
export default function DashboardTabs({
  active,
  days,
  basePath = '/dashboard',
  toReview,
}: {
  active: DashboardTab;
  days: SummaryPeriodDays;
  basePath?: string;
  /** Zgłoszenia czekające na ocenę (null - dane nie przyszły). */
  toReview: number | null;
}) {
  return (
    // `relative`: tekst sr-only licznika (position: absolute) musi mieć blok zawierający wewnątrz przewijanego paska - inaczej poszerza stronę.
    <nav id={NAV_ID} aria-label="Widoki dashboardu" className="relative -mx-4 mb-3.5 scroll-mt-4 overflow-x-auto px-4 print:hidden sm:mx-0 sm:px-0">
      <ActiveTabIntoView navId={NAV_ID} active={active} />
      <ul className="flex min-w-max gap-2 sm:min-w-0 sm:flex-wrap sm:gap-x-7 sm:gap-y-1 sm:border-b sm:border-border">
        {DASHBOARD_TABS.map((tab) => {
          const current = tab.id === active;
          const count = tab.id === 'zgloszenia' && toReview ? toReview : 0;
          return (
            <li key={tab.id} className="sm:-mb-px">
              <Link
                href={dashboardHref(tab.id, days, basePath)}
                scroll={false}
                aria-current={current ? 'page' : undefined}
                className={`flex h-9 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-sm font-bold sm:h-auto sm:rounded-none sm:border-0 sm:border-b-[3px] sm:px-0.5 sm:pb-3 ${FOCUS_RING} ${
                  current
                    ? 'border-accent bg-accent-soft text-ink sm:border-accent sm:bg-transparent'
                    : 'border-border text-muted hover:text-ink sm:border-transparent'
                }`}
              >
                {tab.label}
                {count > 0 && (
                  <span className="rounded-full bg-danger-soft px-1.5 text-[11px] font-bold leading-[18px] text-danger-ink [font-variant-numeric:tabular-nums]">
                    {count}
                    <span className="sr-only"> {plural(count, 'czeka', 'czekają', 'czeka')} na ocenę</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
