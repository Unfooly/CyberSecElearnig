import OverviewRiskCard from '../dashboard/_components/overview/OverviewRiskCard';
import OverviewKpis from '../dashboard/_components/overview/OverviewKpis';
import WaitingCard from '../dashboard/_components/overview/WaitingCard';
import OverviewDepartments from '../dashboard/_components/overview/OverviewDepartments';
import OverviewModules from '../dashboard/_components/overview/OverviewModules';
import Recommendations from '../dashboard/_components/Recommendations';
import { NAV_ITEMS } from '@/components/shell/nav';
import { DASHBOARD_TABS } from '@/lib/dashboard-tabs';
import { toReviewCount } from '@/lib/dashboard-insights-types';
import { DEFAULT_TIMEZONE, formatDateLong } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import { DEMO_LEAGUE, DEMO_REPORTS, DEMO_RISK, DEMO_SUMMARY, DEMO_TODAY } from '@/lib/dashboard-demo-data';

// Treść podglądu dashboardu (D-258, układ Przeglądu D-280, D-282): prawdziwe karty Przeglądu - ryzyko, „Co zrobić najpierw”, „Czeka na
// Ciebie”, kafelki, działy i moduły - na danych demo. Ładowana leniwie (DashboardPreviewLazy) - mały trend ryzyka ciągnie bibliotekę wykresów, której strona główna nie
// potrzebuje do pierwszego wyświetlenia. Bez linków: zakładki to zwykłe napisy, przyciski kart w trybie `preview`.
export default function DashboardPreviewBody() {
  const toReview = toReviewCount(DEMO_REPORTS);
  return (
    // Pomniejszenie jak na makiecie (zoom zmienia też szerokość układu, więc karty układają się jak na komputerze).
    <div className="flex gap-3.5 [zoom:0.5] sm:[zoom:0.6] lg:[zoom:0.66]">
      {/* Pasek boczny panelu w miniaturze - te same ikony co w aplikacji. */}
      <div className="hidden w-12 shrink-0 flex-col items-center gap-3 pt-2 md:flex">
        <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-lg font-extrabold">
          u<span className="text-accent">.</span>
        </span>
        {NAV_ITEMS.map((item, index) => {
          const Icon = item.icon;
          return (
            <span
              key={item.href}
              className={`flex h-9 w-9 items-center justify-center rounded-full ${
                index === 0 ? 'bg-accent-fill text-white' : 'border border-border text-muted'
              }`}
            >
              <Icon size={16} strokeWidth={2} />
            </span>
          );
        })}
      </div>
      <div className="min-w-0 flex-1 space-y-4 py-2 pr-1 text-left">
        <p className="flex items-baseline gap-4">
          <span className="text-[34px] font-extrabold tracking-[-0.02em] text-ink">Dashboard</span>
          <span className="text-sm text-muted">
            {formatDateLong(`${DEMO_TODAY}T12:00:00.000Z`, DEFAULT_TIMEZONE)}, {DEMO_SUMMARY.people} {plural(DEMO_SUMMARY.people, 'osoba', 'osoby', 'osób')},{' '}
            {DEMO_SUMMARY.departmentsCount} {plural(DEMO_SUMMARY.departmentsCount, 'dział', 'działy', 'działów')}
          </span>
        </p>
        {/* Zakładki jak w panelu (DashboardTabs), ale jako napisy - podgląd nie prowadzi do panelu. */}
        <ul className="flex gap-x-7 overflow-hidden whitespace-nowrap border-b border-border">
          {DASHBOARD_TABS.map((tab, index) => (
            <li
              key={tab.id}
              className={`-mb-px flex items-center gap-2 border-b-[3px] px-0.5 pb-3 text-sm font-bold ${
                index === 0 ? 'border-accent text-ink' : 'border-transparent text-muted'
              }`}
            >
              {tab.label}
              {tab.id === 'zgloszenia' && toReview > 0 && (
                <span className="rounded-full bg-danger-soft px-1.5 text-[11px] font-bold leading-[18px] text-danger-ink">{toReview}</span>
              )}
            </li>
          ))}
        </ul>
        {/* Pierwszy wiersz Przeglądu w kolejności z komputera (ryzyko | co zrobić | czeka); na telefonie jedna kolumna od ryzyka. */}
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1.05fr)_minmax(0,1.25fr)_minmax(0,0.9fr)] sm:items-start">
          <OverviewRiskCard risk={DEMO_RISK} today={DEMO_TODAY} />
          <Recommendations items={DEMO_SUMMARY.recommendations} compact preview />
          <WaitingCard reports={DEMO_REPORTS} management={null} timezone={DEFAULT_TIMEZONE} preview />
        </div>
        <OverviewKpis summary={DEMO_SUMMARY} />
        {/* Drugi wiersz (działy, moduły) - rama ma stałą wysokość, dół zanika w tło strony; bez adresów = bez linków. */}
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] sm:items-start">
          <OverviewDepartments risk={DEMO_RISK} league={DEMO_LEAGUE} />
          <OverviewModules modules={DEMO_SUMMARY.modules} />
        </div>
      </div>
    </div>
  );
}
