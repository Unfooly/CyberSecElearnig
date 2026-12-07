import Link from 'next/link';
import Card from '@/components/ui/Card';
import { FOCUS_RING } from '@/components/ui/Button';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import { COMPLETION_OK, pct } from './overview-format';

// „Moduły” na Przeglądzie (przebudowa 2026-12-07): do 5 kursów z największą liczbą przypisań (kolejność API) - „ukończyło X z Y”, pasek, %.
// Szczegóły (typowy czas, najtrudniejsze pytanie) w zakładce Szkolenia.

const MAX_MODULES = 5;

/** `detailsHref` - zakładka Szkolenia; bez adresu (podgląd na stronie głównej, D-282) - bez linku. */
export default function OverviewModules({ modules, detailsHref }: { modules: DashboardSummary['modules'] | null; detailsHref?: string }) {
  const shown = (modules ?? []).slice(0, MAX_MODULES);
  return (
    <Card role="region" aria-labelledby="overview-modules-heading" className="flex min-w-0 flex-col gap-3 px-5 py-4">
      <div className="flex items-baseline gap-2.5">
        <h2 id="overview-modules-heading" className="text-base font-extrabold">
          Moduły
        </h2>
        {detailsHref && (
          <Link href={detailsHref} className={`ml-auto rounded text-[13px] font-bold text-accent-ink hover:underline ${FOCUS_RING}`}>
            Szczegóły<span className="sr-only"> modułów</span>
          </Link>
        )}
      </div>
      {modules === null ? (
        <p role="alert" className="text-sm text-muted">
          Nie udało się wczytać modułów. Odśwież stronę za chwilę.
        </p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted">Pojawią się po przypisaniu pierwszego kursu.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {shown.map((module) => (
            <li
              key={module.courseId}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-1.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto_8.5rem]"
            >
              <span className="min-w-0 truncate text-sm font-bold">{module.title}</span>
              <span className="whitespace-nowrap text-right text-xs text-muted sm:text-sm [font-variant-numeric:tabular-nums]">
                ukończyło {module.completed} z {module.assigned}
              </span>
              <span className="col-span-2 flex items-center justify-end gap-2.5 sm:col-span-1">
                <span className="h-[5px] flex-1 rounded-full bg-border sm:w-[70px] sm:flex-none" aria-hidden="true">
                  <span
                    className={`block h-full rounded-full ${module.completionRate !== null && module.completionRate >= COMPLETION_OK ? 'bg-accent' : 'bg-warning'}`}
                    style={{ width: `${Math.max(module.completionRate ?? 0, 2)}%` }}
                  />
                </span>
                <span className="w-11 text-right text-sm font-bold [font-variant-numeric:tabular-nums]">
                  {module.completionRate === null ? '—' : pct(module.completionRate)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
