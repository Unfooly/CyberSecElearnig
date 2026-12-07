import Link from 'next/link';
import { FOCUS_RING } from '@/components/ui/Button';
import { PERIODS } from '@/lib/dashboard-format';
import type { SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import { dashboardHref, type DashboardTab } from '@/lib/dashboard-tabs';

// Przełącznik okresu (D-238): zwykłe linki z ?days= (strona renderuje się na serwerze), bieżący okres oznaczony aria-current.
// `basePath` - strona, do której prowadzą linki (dashboard albo pakiet dowodów, D-240).
// `tab` - zakładka dashboardu (`?widok=`), którą zmiana okresu zachowuje.
export default function PeriodSwitch({ value, basePath = '/dashboard', tab }: { value: SummaryPeriodDays; basePath?: string; tab?: DashboardTab }) {
  return (
    // Na telefonie pełna szerokość w osobnym wierszu (basis-full), przyciski po równo; od sm - naturalna szerokość obok CSV i raportu.
    <nav
      aria-label="Okres danych"
      className="flex h-8 basis-full items-center rounded-btn border border-border bg-surface p-0.5 sm:inline-flex sm:basis-auto [@media(pointer:coarse)]:h-11 [&>a]:flex-1 sm:[&>a]:flex-none"
    >
      {PERIODS.map((period) => {
        const active = period.days === value;
        return (
          <Link
            key={period.days}
            href={tab ? dashboardHref(tab, period.days, basePath) : `${basePath}?days=${period.days}`}
            scroll={false}
            aria-current={active ? 'page' : undefined}
            className={`flex h-full items-center justify-center whitespace-nowrap rounded-[8px] px-3 text-[13px] font-semibold ${FOCUS_RING} ${
              active ? 'bg-raised text-ink' : 'text-muted hover:text-ink'
            }`}
          >
            {period.label}
          </Link>
        );
      })}
    </nav>
  );
}
