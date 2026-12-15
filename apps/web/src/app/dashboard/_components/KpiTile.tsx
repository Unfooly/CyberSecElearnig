import type { ReactNode } from 'react';
import { AlertTriangle } from '@/components/icons';
import InfoTip from '@/components/ui/InfoTip';
import { TONE_CHIP, TONE_TEXT, type Tone } from './tone';

// Kafelek liczby dashboardu (D-349, makieta „new desig” Przegląd): etykieta, duża liczba z kolorową plakietką obok (zmiana albo to, co
// wymaga uwagi), pod nią jedna linia szarego opisu z separatorem „·”, opcjonalnie trójkąt ostrzeżenia w rogu. Bez pasków postępu. Brak
// danych - kreska, a kiedy liczba się pojawi - w dymku „i”.
export default function KpiTile({
  label,
  value,
  chip,
  detail,
  info,
  emptyText,
  status,
}: {
  label: string;
  /** Gotowy tekst liczby z jednostką („69%”, „24 osoby”); null = brak danych. */
  value: string | null;
  /** Plakietka obok liczby, np. „↑ +4 pp vs poprz. 30 dni”. Kolor nie jest jedynym sygnałem - treść mówi to samo. */
  chip?: { tone: Tone; content: ReactNode } | null;
  /** Krótki opis lub cel pod liczbą, z jednostkami („43/44 aktywnych · Cel: 90%”). */
  detail?: ReactNode;
  /** Dymek „i” przy etykiecie: czym liczba różni się od podobnej (D-305) albo szczegóły niemieszczące się w kafelku. */
  info?: ReactNode;
  emptyText: string;
  /** Trójkąt ostrzeżenia w prawym górnym rogu (np. zaległości) - z opisem dla czytnika. */
  status?: { tone: Tone; label: string } | null;
}) {
  const empty = value === null;
  return (
    <div
      role="group"
      aria-label={label}
      className="card-surface flex min-h-[132px] min-w-0 flex-col gap-3 rounded-card border border-border bg-surface p-5 shadow-card print:break-inside-avoid"
    >
      {/* Stała wysokość wiersza etykiety (dymek „i” jest wyższy niż tekst) - liczby w rzędzie stoją w jednej linii. */}
      <p className="flex min-h-6 min-w-0 items-start gap-1.5 text-sm font-medium leading-snug text-muted">
        <span className="min-w-0">{label}</span>
        {empty && <InfoTip label={`${label}: kiedy pojawi się liczba`}>{emptyText}</InfoTip>}
        {!empty && info && <InfoTip label={`${label}: co oznacza liczba`}>{info}</InfoTip>}
        {!empty && status && (
          <span className={`ml-auto flex h-[1.375em] shrink-0 items-center ${TONE_TEXT[status.tone]}`} data-kpi-status={status.tone}>
            <AlertTriangle aria-hidden="true" size={17} strokeWidth={2} />
            <span className="sr-only">{status.label}</span>
          </span>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-3xl font-bold leading-none tracking-tight tabular-nums">
          {value ?? (
            <>
              <span aria-hidden="true">–</span>
              <span className="sr-only">brak danych</span>
            </>
          )}
        </p>
        {!empty && chip && (
          <p data-kpi-chip={chip.tone} className={`rounded-md px-2 py-0.5 text-xs font-medium tabular-nums ${TONE_CHIP[chip.tone]}`}>
            {chip.content}
          </p>
        )}
      </div>
      {!empty && detail && <p className="text-xs leading-relaxed text-muted tabular-nums">{detail}</p>}
    </div>
  );
}
