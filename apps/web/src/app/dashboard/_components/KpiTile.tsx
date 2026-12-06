import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { Delta } from '@/lib/dashboard-format';
import SparkAreaChart from '@/components/charts/SparkAreaChart';
import type { ChartTone } from '@/components/charts/chart-tones';

// Kafelek KPI dashboardu (D-238): etykieta, liczba z jednostką, krótka notka, zmiana względem poprzedniego okresu (ikona + tekst, nie sam
// kolor) i mini wykres. Brak danych - jedno zdanie, kiedy liczba się pojawi, zamiast zera.
export default function KpiTile({
  label,
  value,
  unit,
  note,
  delta,
  series,
  tone = 'accent',
  emptyText,
}: {
  /** Kolor mini wykresu: `bad`/`good` dla pary kliknięcia / zgłoszenia (D-238), reszta akcent. */
  tone?: ChartTone;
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
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <p className="text-[30px] font-extrabold leading-none tracking-[-0.03em] [font-variant-numeric:tabular-nums]">
              {value}
              {unit && <span className="ml-1 text-sm font-semibold tracking-normal text-muted">{unit}</span>}
            </p>
            {delta ? <DeltaBadge delta={delta} pill /> : <span className="text-xs text-muted">brak porównania</span>}
          </div>
          {note && <p className="text-xs text-muted">{note}</p>}
          {series && <SparkAreaChart values={series} tone={tone} label={label} className="mt-auto h-12 w-full pt-1" />}
        </>
      )}
    </div>
  );
}

// Plakietka zmiany: ikona + tekst (nie sam kolor); `pill` - z tłem jak na makiecie „fiolet” (D-259).
const PILL_TONE = { up: 'bg-success-soft', down: 'bg-danger-soft', flat: 'bg-raised' } as const;

export function DeltaBadge({ delta, pill = false }: { delta: Delta; pill?: boolean }) {
  const Icon = delta.direction === 'up' ? ArrowUpRight : delta.direction === 'down' ? ArrowDownRight : Minus;
  const tone = delta.improved === null ? 'text-muted' : delta.improved ? 'text-success-ink' : 'text-danger-ink';
  const background = pill ? ` rounded-full px-2 py-0.5 ${PILL_TONE[delta.improved === null ? 'flat' : delta.improved ? 'up' : 'down']}` : '';
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-bold [font-variant-numeric:tabular-nums] ${tone}${background}`}>
      <Icon size={14} strokeWidth={2.4} aria-hidden="true" />
      <span aria-hidden="true">{delta.text}</span>
      <span className="sr-only">{delta.spoken}</span>
    </span>
  );
}
