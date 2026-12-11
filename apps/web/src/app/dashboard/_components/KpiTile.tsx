import type { LucideIcon } from 'lucide-react';
import InfoTip from '@/components/ui/InfoTip';

// Kafelek liczby dashboardu wg makiety `dashboard-pelny` (D-299): ikona w kole 58 px (na zmianę lila i czarna), liczba 23 px z etykietą,
// po prawej opcjonalna liczba dodatkowa z podpisem (np. „57 dni / najstarsze”). Bez zmiany względem okresu, mini wykresu i zdań pod
// liczbą (decyzja właściciela: „bez dopisków”). Brak danych - kreska, a kiedy liczba się pojawi - w dymku „i”.
export default function KpiTile({
  label,
  value,
  icon: Icon,
  dark = false,
  side,
  detail,
  info,
  emptyText,
}: {
  label: string;
  /** Gotowy tekst liczby z jednostką („69%”, „43/44”, „203 min”); null = brak danych. */
  value: string | null;
  icon: LucideIcon;
  /** Koło czarne (w ciemnym motywie białe) zamiast lila - co drugi kafelek jak na makiecie. */
  dark?: boolean;
  side?: { value: string; label: string } | null;
  /** Wartość dodatkowa pod etykietą, z jednostką (zaległe: „45 zaległych przypisań” przy liczbie osób, D-305). */
  detail?: string | null;
  /** Dymek „i” przy liczbie - jedno zdanie, czym liczba różni się od podobnej (ukończenie kontra zgodność, D-305). */
  info?: string;
  emptyText: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="card-surface flex min-h-[112px] min-w-0 items-center gap-4 rounded-card border border-border bg-surface px-5 py-4 shadow-card sm:gap-[22px] sm:px-[26px] print:break-inside-avoid"
    >
      <span
        aria-hidden="true"
        className={`grid h-12 w-12 shrink-0 place-items-center rounded-full sm:h-[58px] sm:w-[58px] ${dark ? 'bg-ink text-surface' : 'bg-accent-soft text-accent-ink'}`}
      >
        <Icon size={24} strokeWidth={2.4} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[23px] font-extrabold leading-[1.2] [font-variant-numeric:tabular-nums]">
          {value ?? (
            <>
              <span aria-hidden="true">–</span>
              <span className="sr-only">brak danych</span>
            </>
          )}
        </p>
        <p className="flex items-center gap-1.5 text-[15px] leading-snug text-muted">
          {label}
          {value === null && <InfoTip label={`${label}: kiedy pojawi się liczba`}>{emptyText}</InfoTip>}
          {value !== null && info && <InfoTip label={`${label}: co oznacza liczba`}>{info}</InfoTip>}
        </p>
        {value !== null && detail && <p className="text-[12.5px] leading-snug text-muted [font-variant-numeric:tabular-nums]">{detail}</p>}
      </div>
      {value !== null && side && (
        <p className="shrink-0 self-start pt-1 text-right text-[12.5px] leading-[2.2] text-muted">
          <b className="block text-[15px] font-extrabold leading-normal text-ink [font-variant-numeric:tabular-nums]">{side.value}</b>
          {side.label}
        </p>
      )}
    </div>
  );
}
