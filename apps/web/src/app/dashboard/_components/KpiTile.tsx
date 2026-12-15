import type { ReactNode } from 'react';
import InfoTip from '@/components/ui/InfoTip';
import { TONE_FILL, type Tone } from './tone';

// Kafelek liczby dashboardu (D-299, styl D-314 1:1 z makietą „new desig” Przegląd): etykieta, duża liczba, pod nią jedna linia szarego
// opisu z separatorem „•” (np. „43/44 aktywnych • Cel: 90%”), opcjonalnie mała kropka statusu w rogu. Bez pasków postępu i ikon. Brak
// danych - kreska, a kiedy liczba się pojawi - w dymku „i”.
export default function KpiTile({
  label,
  value,
  detail,
  info,
  emptyText,
  status,
}: {
  label: string;
  /** Gotowy tekst liczby z jednostką („69%”, „24 osoby”, „203 min”); null = brak danych. */
  value: string | null;
  /** Krótki opis lub cel pod liczbą, z jednostkami („41 zaległych przypisań • najstarsze 59 dni”), może zawierać zmianę z kolorem. */
  detail?: ReactNode;
  /** Dymek „i” przy etykiecie - jedno zdanie, czym liczba różni się od podobnej (ukończenie kontra zgodność, D-305). */
  info?: string;
  emptyText: string;
  /** Kropka statusu w prawym górnym rogu (np. zaległości) - z opisem dla czytnika. */
  status?: { tone: Tone; label: string } | null;
}) {
  const empty = value === null;
  return (
    <div
      role="group"
      aria-label={label}
      className="card-surface flex min-h-[132px] min-w-0 flex-col justify-between gap-2 rounded-card border border-border bg-surface p-5 shadow-card print:break-inside-avoid"
    >
      {/* Skala D-342: etykieta `text-sm font-medium`, liczba `text-3xl`, opis `text-xs` (w panelu saas 13 px) z luźną interlinią. */}
      <p className="flex min-w-0 items-start gap-1.5 text-sm font-medium leading-snug text-muted">
        <span className="min-w-0">{label}</span>
        {empty && <InfoTip label={`${label}: kiedy pojawi się liczba`}>{emptyText}</InfoTip>}
        {!empty && info && <InfoTip label={`${label}: co oznacza liczba`}>{info}</InfoTip>}
        {!empty && status && (
          <span className="ml-auto flex h-[1.375em] shrink-0 items-center" data-kpi-status={status.tone}>
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${TONE_FILL[status.tone]}`} />
            <span className="sr-only">{status.label}</span>
          </span>
        )}
      </p>
      <p className="text-3xl font-bold leading-none tracking-tight tabular-nums">
        {value ?? (
          <>
            <span aria-hidden="true">–</span>
            <span className="sr-only">brak danych</span>
          </>
        )}
      </p>
      {!empty && detail ? <p className="text-xs leading-relaxed text-muted tabular-nums">{detail}</p> : <span aria-hidden="true" />}
    </div>
  );
}
