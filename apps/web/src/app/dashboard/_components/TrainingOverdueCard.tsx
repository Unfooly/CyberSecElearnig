import Link from 'next/link';
import { Clock } from 'lucide-react';
import Card from '@/components/ui/Card';
import { FOCUS_RING } from '@/components/ui/Button';
import { plural } from '@/lib/plural';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import InfoTip from './InfoTip';

// „Zaległości” w zakładce Szkolenia (D-281): te same liczby co kafelek Przeglądu i rekomendacja OVERDUE (`kpis.overdue.mandatory`,
// stan na teraz, tylko obowiązkowe). Nazewnictwo rozróżnia „osoby z zaległym szkoleniem” (każda raz) i „zaległe szkolenia” (przypisania).
// Lista osób jest w Statusie pracowników (zakładka Działy i ludzie, za bramką wyników osobowych D-279) - tu tylko odnośnik.

const daysWord = (count: number) => plural(count, 'dzień', 'dni', 'dni');

export default function TrainingOverdueCard({ overdue, listHref }: { overdue: DashboardSummary['kpis']['overdue'] | null; listHref: string }) {
  const mandatory = overdue?.mandatory;
  return (
    <Card role="region" aria-labelledby="training-overdue-heading" className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Clock size={20} className="mt-0.5 text-accent" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-1.5">
              <h2 id="training-overdue-heading" className="text-lg font-bold tracking-[-0.01em]">
                Zaległości
              </h2>
              <InfoTip label="Jak liczymy zaległości" icon>
                Zaległe szkolenie to przypisanie obowiązkowe nieukończone po terminie, stan na teraz, niezależnie od wybranego okresu. Osobę z kilkoma
                zaległymi szkoleniami liczymy raz.
              </InfoTip>
            </div>
            <p className="text-xs text-muted">Szkolenia obowiązkowe po terminie</p>
          </div>
        </div>
        {mandatory && mandatory.count > 0 && (
          <Link href={listHref} className={`shrink-0 rounded text-sm font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
            Zobacz osoby →
          </Link>
        )}
      </div>
      {overdue === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać zaległości. Odśwież stronę za chwilę.</p>
      ) : !mandatory ? (
        // Starsze API bez `mandatory` (D-280): tylko liczba zaległych szkoleń z wybranego okresu (dymek mówi o stanie na teraz - stąd dopisek).
        <p className="text-sm">
          Zaległe szkolenia w wybranym okresie: <strong className="[font-variant-numeric:tabular-nums]">{overdue.value ?? 0}</strong>
        </p>
      ) : mandatory.count === 0 ? (
        <p className="text-sm text-muted">Nikt nie ma zaległego szkolenia obowiązkowego.</p>
      ) : (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-btn border border-border bg-raised px-3.5 py-3">
            <dt className="text-xs font-semibold text-muted">Osoby z zaległym szkoleniem</dt>
            <dd className="text-2xl font-extrabold leading-tight text-warning-ink [font-variant-numeric:tabular-nums]">{mandatory.people}</dd>
          </div>
          <div className="rounded-btn border border-border bg-raised px-3.5 py-3">
            <dt className="text-xs font-semibold text-muted">Zaległe szkolenia</dt>
            <dd className="text-2xl font-extrabold leading-tight [font-variant-numeric:tabular-nums]">{mandatory.count}</dd>
          </div>
          <div className="rounded-btn border border-border bg-raised px-3.5 py-3">
            <dt className="text-xs font-semibold text-muted">Najstarsze po terminie</dt>
            <dd className="text-2xl font-extrabold leading-tight [font-variant-numeric:tabular-nums]">
              {mandatory.oldestDays === null ? '—' : `${mandatory.oldestDays} ${daysWord(mandatory.oldestDays)}`}
            </dd>
          </div>
        </dl>
      )}
    </Card>
  );
}
