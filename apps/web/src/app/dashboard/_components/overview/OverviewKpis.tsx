import type { ReactNode } from 'react';
import { delta, type Delta } from '@/lib/dashboard-format';
import { plural } from '@/lib/plural';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import { DeltaBadge } from '../KpiTile';
import { formatDuration, num, pct } from './overview-format';

// Pięć kafelków Przeglądu (przebudowa 2026-12-07, makieta `dashboard-przeglad`): bez mini wykresów, liczba z jednostką, pasek z celem tam,
// gdzie cel jest (ukończenie 90%, zgłaszalność - cel organizacji), krótki podpis. Zmiana względem poprzedniego okresu tylko, gdy jest z czym
// porównać - bez „brak porównania”. Nazwy: „Osoby z zaległym szkoleniem” (ludzie) i „zaległe szkolenia” (przypisania) to różne liczby.

/** Cel ukończenia szkoleń obowiązkowych na kafelku (znacznik na pasku). */
export const COMPLETION_TARGET = 90;
const NO_PHISHING = 'Pojawi się po kampanii, która dotrze do co najmniej 3 osób.';

function Tile({
  label,
  value,
  unit,
  spoken,
  valueTone = '',
  change,
  bar,
  note,
  emptyText,
}: {
  label: string;
  value: string | null;
  unit?: string | null;
  /** Pełna wartość dla czytnika, gdy wizualnie jest skrócona (np. „3 godz. 23” + „min”). */
  spoken?: string;
  valueTone?: string;
  change?: Delta | null;
  bar?: { value: number; target: number; tone: string };
  note?: ReactNode;
  emptyText: string;
}) {
  const headingId = `overview-kpi-${label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div role="group" aria-labelledby={headingId} className="card-surface flex min-w-0 flex-col gap-1 rounded-card border border-border bg-surface px-4 py-3 sm:px-[18px]">
      <h3 id={headingId} className="text-[13px] leading-snug text-muted">
        {label}
      </h3>
      {value === null ? (
        <p className="text-sm text-muted">{emptyText}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className={`text-[28px] font-extrabold leading-tight tracking-[-0.02em] [font-variant-numeric:tabular-nums] ${valueTone}`}>
              <span aria-hidden={spoken ? true : undefined}>{value}</span>
              {unit && (
                <span aria-hidden={spoken ? true : undefined} className="ml-1 text-[13px] font-semibold tracking-normal text-muted">
                  {unit}
                </span>
              )}
              {spoken && <span className="sr-only">{spoken}</span>}
            </p>
            {change && <DeltaBadge delta={change} pill />}
          </div>
          {bar && (
            <span className="relative mt-1 block h-[5px] rounded-full bg-border [-webkit-print-color-adjust:exact] [print-color-adjust:exact]" aria-hidden="true">
              <span className={`block h-full rounded-full ${bar.tone}`} style={{ width: `${Math.min(100, Math.max(bar.value, 2))}%` }} />
              <span className="absolute -top-[3px] h-[11px] w-0.5 bg-ink" style={{ left: `${bar.target}%` }} />
            </span>
          )}
          {note && <p className="mt-auto text-xs text-muted">{note}</p>}
        </>
      )}
    </div>
  );
}

export default function OverviewKpis({ summary }: { summary: DashboardSummary }) {
  const { mandatoryCompletion, overdue, clickRate, reportRate, medianReportMinutes } = summary.kpis;
  const duration = medianReportMinutes.value === null ? null : formatDuration(medianReportMinutes.value);
  // Tylko obowiązkowe (D-280) - ta sama populacja co rekomendacja „N osób ma zaległe szkolenie obowiązkowe”.
  const mandatoryOverdue = overdue.mandatory ?? null;
  return (
    <section aria-labelledby="overview-kpi-heading" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
      <h2 id="overview-kpi-heading" className="sr-only">
        Najważniejsze liczby
      </h2>
      <Tile
        label="Ukończone szkolenia obowiązkowe"
        value={mandatoryCompletion.value === null ? null : num(mandatoryCompletion.value)}
        unit="%"
        change={delta(mandatoryCompletion.value, mandatoryCompletion.previous, 'pp', 'up')}
        bar={
          mandatoryCompletion.value === null
            ? undefined
            : { value: mandatoryCompletion.value, target: COMPLETION_TARGET, tone: mandatoryCompletion.value >= COMPLETION_TARGET ? 'bg-success' : 'bg-warning' }
        }
        note={`cel ${COMPLETION_TARGET}%`}
        emptyText="Pojawi się po przypisaniu szkoleń obowiązkowych."
      />
      <Tile
        label="Osoby z zaległym szkoleniem obowiązkowym"
        value={overdue.value === null || mandatoryOverdue === null ? null : String(mandatoryOverdue.people)}
        unit={`z ${summary.people}`}
        valueTone={mandatoryOverdue?.people ? 'text-danger-ink' : ''}
        note={
          !mandatoryOverdue || mandatoryOverdue.count === 0
            ? 'nic po terminie'
            : `${mandatoryOverdue.count} ${plural(mandatoryOverdue.count, 'zaległe szkolenie', 'zaległe szkolenia', 'zaległych szkoleń')}${
                mandatoryOverdue.oldestDays !== null
                  ? `, najstarsze ${mandatoryOverdue.oldestDays} ${plural(mandatoryOverdue.oldestDays, 'dzień', 'dni', 'dni')}`
                  : ''
              }`
        }
        emptyText="Pojawi się po ustawieniu terminów szkoleń."
      />
      <Tile
        label="Kliknięcia w symulacji"
        value={clickRate.value === null ? null : num(clickRate.value)}
        unit="%"
        change={delta(clickRate.value, clickRate.previous, 'pp', 'down')}
        note={clickRate.submitRate !== null ? `hasło wpisało ${pct(clickRate.submitRate)}` : undefined}
        emptyText={NO_PHISHING}
      />
      <Tile
        label="Zgłoszone symulacje"
        value={reportRate.value === null ? null : num(reportRate.value)}
        unit="%"
        change={delta(reportRate.value, reportRate.previous, 'pp', 'up')}
        bar={
          reportRate.value === null
            ? undefined
            : {
                value: reportRate.value,
                target: reportRate.target,
                tone: reportRate.value >= reportRate.target ? 'bg-success' : reportRate.value >= reportRate.target / 2 ? 'bg-warning' : 'bg-danger',
              }
        }
        note={`cel ${reportRate.target}%`}
        emptyText={NO_PHISHING}
      />
      <Tile
        label="Czas do pierwszego zgłoszenia"
        value={duration?.value ?? null}
        unit={duration?.unit}
        spoken={duration?.spoken}
        change={delta(medianReportMinutes.value, medianReportMinutes.previous, 'min', 'down')}
        note="mediana od dostarczenia maila"
        emptyText="Pojawi się po co najmniej 3 zgłoszeniach symulacji w tym okresie."
      />
    </section>
  );
}
