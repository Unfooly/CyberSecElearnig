import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { Delta } from '@/lib/dashboard-format';
import Sparkline from './Sparkline';

// Kafelek KPI dashboardu (D-238): etykieta, liczba z jednostką, krótka notka, zmiana względem poprzedniego okresu (ikona + tekst, nie sam
// kolor) i mini wykres. Brak danych - jedno zdanie, kiedy liczba się pojawi, zamiast zera.
export default function KpiTile({
  label,
  value,
  unit,
  note,
  delta,
  series,
  emptyText,
}: {
  label: string;
  value: string | null;
  unit?: string;
  note?: ReactNode;
  delta?: Delta | null;
  series?: (number | null)[];
  /** Tekst zamiast liczby, gdy `value` = null. */
  emptyText: string;
}) {
  // Kafelek to grupa (nie osobny landmark) nazwana nagłówkiem; etykiety kafelków na stronie są różne, więc id z etykiety jest unikalne.
  const headingId = `kpi-${label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div role="group" aria-labelledby={headingId} className="card-surface flex min-h-[148px] min-w-0 flex-col gap-2 rounded-card border border-border bg-surface p-4 sm:p-5">
      <h3 id={headingId} className="text-[13px] font-semibold leading-snug text-muted">
        {label}
      </h3>
      {value === null ? (
        <p className="mt-1 text-sm text-muted">{emptyText}</p>
      ) : (
        <>
          <p className="text-[30px] font-extrabold leading-none tracking-[-0.03em] [font-variant-numeric:tabular-nums]">
            {value}
            {unit && <span className="ml-1 text-sm font-semibold tracking-normal text-muted">{unit}</span>}
          </p>
          {note && <p className="text-xs text-muted">{note}</p>}
          <div className="mt-auto flex items-end justify-between gap-2 pt-1">
            {delta ? <DeltaBadge delta={delta} /> : <span className="text-xs text-muted">brak porównania</span>}
            {series && <Sparkline values={series} label={label} />}
          </div>
        </>
      )}
    </div>
  );
}

export function DeltaBadge({ delta }: { delta: Delta }) {
  const Icon = delta.direction === 'up' ? ArrowUpRight : delta.direction === 'down' ? ArrowDownRight : Minus;
  const tone = delta.improved === null ? 'text-muted' : delta.improved ? 'text-success-ink' : 'text-danger-ink';
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-bold [font-variant-numeric:tabular-nums] ${tone}`}>
      <Icon size={14} strokeWidth={2.4} aria-hidden="true" />
      <span aria-hidden="true">{delta.text}</span>
      <span className="sr-only">{delta.spoken}</span>
    </span>
  );
}
