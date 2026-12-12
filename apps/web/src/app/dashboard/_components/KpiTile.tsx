import InfoTip from '@/components/ui/InfoTip';
import { TONE_FILL, TONE_TRACK, type Tone } from './tone';

// Kafelek liczby dashboardu (D-299, styl D-314 wg makiety „new desig” Przegląd): bez koła z ikoną - etykieta, duża liczba, pod nią krótki
// szary opis (np. „43/44 aktywnych · cel 90%”), opcjonalnie cienki pasek postępu albo mała kropka statusu w rogu. Brak danych - kreska,
// a kiedy liczba się pojawi - w dymku „i”.
export default function KpiTile({
  label,
  value,
  detail,
  info,
  emptyText,
  progress,
  status,
}: {
  label: string;
  /** Gotowy tekst liczby z jednostką („69%”, „24 osoby”, „203 min”); null = brak danych. */
  value: string | null;
  /** Krótki opis lub cel pod liczbą, z jednostkami („41 zaległych przypisań · najstarsze 59 dni”). */
  detail?: string | null;
  /** Dymek „i” przy etykiecie - jedno zdanie, czym liczba różni się od podobnej (ukończenie kontra zgodność, D-305). */
  info?: string;
  emptyText: string;
  /** Cienki pasek pod opisem: wartość 0-100 i kolor oceny. */
  progress?: { value: number; tone: Tone } | null;
  /** Kropka statusu w prawym górnym rogu (np. zaległości) - z opisem dla czytnika. */
  status?: { tone: Tone; label: string } | null;
}) {
  const empty = value === null;
  return (
    <div
      role="group"
      aria-label={label}
      className="card-surface flex min-h-[112px] min-w-0 flex-col rounded-card border border-border bg-surface px-5 py-4 shadow-card print:break-inside-avoid"
    >
      <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
        <span className="truncate">{label}</span>
        {empty && <InfoTip label={`${label}: kiedy pojawi się liczba`}>{emptyText}</InfoTip>}
        {!empty && info && <InfoTip label={`${label}: co oznacza liczba`}>{info}</InfoTip>}
        {!empty && status && (
          <span className="ml-auto flex shrink-0 items-center" data-kpi-status={status.tone}>
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${TONE_FILL[status.tone]}`} />
            <span className="sr-only">{status.label}</span>
          </span>
        )}
      </p>
      <p className="mt-2 text-[26px] font-bold leading-none tracking-[-0.02em] [font-variant-numeric:tabular-nums]">
        {value ?? (
          <>
            <span aria-hidden="true">–</span>
            <span className="sr-only">brak danych</span>
          </>
        )}
      </p>
      {!empty && detail && <p className="mt-2 text-[12.5px] leading-snug text-muted [font-variant-numeric:tabular-nums]">{detail}</p>}
      {!empty && progress && (
        <span aria-hidden="true" className="mt-auto block pt-3" data-kpi-progress>
          <span className={`block h-1 overflow-hidden rounded-full ${TONE_TRACK[progress.tone]}`}>
            <span className={`block h-full rounded-full ${TONE_FILL[progress.tone]}`} style={{ width: `${Math.max(0, Math.min(100, progress.value))}%` }} />
          </span>
        </span>
      )}
    </div>
  );
}
