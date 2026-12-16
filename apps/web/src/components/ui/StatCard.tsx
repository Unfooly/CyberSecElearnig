import type { ReactNode } from 'react';
import type { IconComponent } from '@/components/icons';

/**
 * Liczba nad listą (makiety „new desig” z 2026-12-16, D-351; wcześniej komórka wspólnego paska, D-343): osobna karta z małą ikoną przy
 * etykiecie, dużą liczbą (`tabular-nums`), opcjonalną pigułką obok, paskiem (`extra`), krótkim opisem i akcją w prawym górnym rogu. `value`
 * null = jeszcze nie wczytano (kreska, dla czytnika „brak danych”). Grupa z nazwą = etykieta, więc czytnik ogłasza „Aktywni, 41, 93,2%”.
 */
export default function StatCard({
  label,
  icon: Icon,
  value,
  badge,
  extra,
  detail,
  action,
}: {
  label: string;
  icon: IconComponent;
  value: ReactNode | null;
  badge?: ReactNode;
  /** Element pod liczbą, np. pasek postępu. */
  extra?: ReactNode;
  detail?: ReactNode;
  /** Link albo przycisk w prawym górnym rogu, np. „Zarządzaj →”. */
  action?: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-col rounded-card border border-border bg-surface px-4 py-4 sm:px-5 sm:py-5 2xl:px-6">
      <div className="flex min-h-6 items-start justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 text-sm leading-snug text-muted">
          <Icon size={16} aria-hidden="true" className="shrink-0 text-muted" />
          <span className="min-w-0">{label}</span>
        </p>
        {action}
      </div>
      <p className="flex flex-wrap items-center gap-2.5 pt-2">
        <span className="text-[28px] font-bold leading-none tracking-[-0.02em] [font-variant-numeric:tabular-nums]">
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
      {detail && <p className="mt-2 line-clamp-2 text-[13px] leading-snug text-muted">{detail}</p>}
    </div>
  );
}

const GRID_COLUMNS = {
  // Cztery: na telefonie dwie w rzędzie (cztery jedna pod drugą zajmowały cały pierwszy ekran), od lg cztery.
  4: 'grid-cols-2 lg:grid-cols-4',
  // Trzy (Szablony, D-334): na telefonie jedna pod drugą (dwie w rzędzie zostawiałyby trzecią samotną), od sm trzy.
  3: 'grid-cols-1 sm:grid-cols-3',
} as const;

const GRID = 'mb-6 grid gap-3 sm:gap-5';

/** Rząd kart z liczbami nad listą. */
export function StatGrid({ label, columns = 4, children }: { label: string; columns?: keyof typeof GRID_COLUMNS; children: ReactNode }) {
  return (
    <section aria-label={label} className={`${GRID} ${GRID_COLUMNS[columns]}`}>
      {children}
    </section>
  );
}

/**
 * Szkielet kart na czas ładowania strony (`loading.tsx`): ten sam układ co `StatGrid`, wysokość karty z liczbą i jednolinijkowym opisem
 * (ramka 2 + odstępy 32/40 + etykieta 24 + 8 + liczba 28 + 8 + opis 18 = 120/128 px). Opis zawinięty do dwóch linii (wąski telefon)
 * zostawia drobny przeskok po wczytaniu. Ozdobny (`aria-hidden`), pulsuje tylko bez prefers-reduced-motion.
 */
export function StatGridSkeleton({ columns = 4 }: { columns?: keyof typeof GRID_COLUMNS }) {
  return (
    <div aria-hidden="true" data-stat-skeleton className={`${GRID} ${GRID_COLUMNS[columns]}`}>
      {Array.from({ length: columns }, (_, index) => (
        <div key={index} className="flex h-[120px] flex-col justify-center gap-3 rounded-card border border-border bg-surface px-4 sm:h-[128px] sm:px-6">
          <span className="h-3 w-24 rounded bg-hover motion-safe:animate-pulse" />
          <span className="h-6 w-12 rounded bg-hover motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}
