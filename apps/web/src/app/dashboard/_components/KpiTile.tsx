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
      className="card-surface flex min-h-[104px] min-w-0 flex-col rounded-card border border-border bg-surface px-4 py-4 shadow-card print:break-inside-avoid sm:px-5"
    >
      <p className="flex min-w-0 items-start gap-1.5 text-[13px] leading-snug text-muted">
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
      <p className="pt-3 text-[26px] font-bold leading-none tracking-[-0.02em] [font-variant-numeric:tabular-nums]">
        {value ?? (
          <>
            <span aria-hidden="true">–</span>
            <span className="sr-only">brak danych</span>
          </>
        )}
      </p>
      {!empty && detail && <p className="mt-2 text-[12.5px] leading-snug text-muted [font-variant-numeric:tabular-nums]">{detail}</p>}
    </div>
  );
}
