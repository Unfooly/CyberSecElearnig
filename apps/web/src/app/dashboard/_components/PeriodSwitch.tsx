import Link from 'next/link';
import { FOCUS_RING } from '@/components/ui/Button';
import { PERIODS } from '@/lib/dashboard-format';
import type { SummaryPeriodDays } from '@/lib/dashboard-summary-types';

// Przełącznik okresu (D-238): zwykłe linki z ?days= (strona renderuje się na serwerze), bieżący okres oznaczony aria-current.
// `basePath` - strona, do której prowadzą linki (dashboard albo pakiet dowodów, D-240); `tab` - zakładka dashboardu do zachowania (D-314).
// Wygląd D-343: szary tor z promieniem przycisku, aktywny okres biały z ramką `border-strong`, tekst `ink` półgruby.
export default function PeriodSwitch({ value, basePath = '/dashboard', tab }: { value: SummaryPeriodDays; basePath?: string; tab?: string }) {
  return (
    // Na telefonie pełna szerokość w osobnym wierszu (basis-full), przyciski po równo; od sm - naturalna szerokość obok CSV i raportu.
    <nav
      aria-label="Okres danych"
      // Wysokość jak `Button size="sm"` obok (32 px z myszą, 44 px na dotyku) - jeden wiersz nagłówka bez schodków. Odstęp 2 px, nie 4 px
      // z opisu: przy 4 px pozycja miałaby 22 px wysokości (cel kliknięcia poniżej 24 px, WCAG 2.5.8), przy 2 px - 26 px.
      className="flex h-8 basis-full items-center gap-0.5 rounded-btn border border-border bg-hover p-0.5 sm:inline-flex sm:basis-auto [@media(pointer:coarse)]:h-11 [&>a]:flex-1 sm:[&>a]:flex-none"
    >
      {PERIODS.map((period) => {
        const active = period.days === value;
        return (
          <Link
            key={period.days}
            href={`${basePath}?${tab ? `tab=${tab}&` : ''}days=${period.days}`}
            scroll={false}
            aria-current={active ? 'page' : undefined}
            className={`flex h-full items-center justify-center whitespace-nowrap rounded border px-3 text-sm tabular-nums ${FOCUS_RING} ${
              // Przełącznik segmentowy: szary tor, aktywny okres biały z wyraźną ramką (`border-strong`, ~4,4:1 na torze) - stan widać
              // bez koloru marki. Nieaktywne mają przezroczystą ramkę, żeby szerokość nie skakała.
              active ? 'border-border-strong bg-surface font-semibold text-ink' : 'border-transparent font-medium text-muted hover:text-ink'
            }`}
          >
            {period.label}
          </Link>
        );
      })}
    </nav>
  );
}
