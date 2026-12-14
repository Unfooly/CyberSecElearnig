import type { ReactNode } from 'react';
import type { IconComponent } from '@/components/icons';

/**
 * Karta liczby nad listą (makiety „new desig” Zespół i Szkolenia, D-329): etykieta z neutralną ikoną w prawym rogu, duża liczba
 * (`tabular-nums`), obok opcjonalna pigułka, pod spodem opcjonalnie pasek (`extra`) i krótki opis. `value` null = jeszcze nie wczytano
 * (kreska, dla czytnika „brak danych”). Grupa z nazwą = etykieta, więc czytnik ogłasza „Aktywni, 41, 93,2% wszystkich”.
 */
export default function StatCard({
  label,
  icon: Icon,
  value,
  badge,
  extra,
  detail,
}: {
  label: string;
  icon: IconComponent;
  value: ReactNode | null;
  badge?: ReactNode;
  /** Element pod liczbą, np. pasek postępu. */
  extra?: ReactNode;
  detail?: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="card-surface flex min-h-[112px] min-w-0 flex-col rounded-card border border-border bg-surface p-4 shadow-card sm:min-h-[124px] sm:p-5">
      <p className="flex items-start justify-between gap-3 text-[13px] leading-snug text-muted">
        <span className="min-w-0">{label}</span>
        <Icon size={18} aria-hidden="true" className="shrink-0 text-muted" />
      </p>
      <p className="flex flex-wrap items-center gap-2.5 pt-3">
        <span className="text-[26px] font-bold leading-none tracking-[-0.02em] [font-variant-numeric:tabular-nums]">
          {value ?? (
            <>
              <span aria-hidden="true">–</span>
              <span className="sr-only">brak danych</span>
            </>
          )}
        </span>
        {badge}
      </p>
      {extra && <div className="mt-3">{extra}</div>}
      {detail && <p className="mt-2.5 line-clamp-2 text-[13px] leading-snug text-muted">{detail}</p>}
    </div>
  );
}

const GRID_COLUMNS = {
  // Cztery: na telefonie dwie w rzędzie (cztery jedna pod drugą zajmowały cały pierwszy ekran), od lg cztery.
  4: 'grid-cols-2 lg:grid-cols-4',
  // Trzy (Szablony, D-334): na telefonie jedna pod drugą (dwie w rzędzie zostawiałyby trzecią samotną), od sm trzy.
  3: 'grid-cols-1 sm:grid-cols-3',
} as const;

/** Siatka kart nad listą. */
export function StatGrid({ label, columns = 4, children }: { label: string; columns?: keyof typeof GRID_COLUMNS; children: ReactNode }) {
  return (
    <section aria-label={label} className={`mb-6 grid gap-3 sm:gap-4 ${GRID_COLUMNS[columns]}`}>
      {children}
    </section>
  );
}
