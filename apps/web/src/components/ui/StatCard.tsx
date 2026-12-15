import type { ReactNode } from 'react';
import type { IconComponent } from '@/components/icons';

/**
 * Liczba nad listą (makiety „new desig” Zespół i Szkolenia, D-329; układ D-343): etykieta z małą neutralną ikoną, liczba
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
    // D-343 etap 2: komórka wspólnego paska (`StatGrid`), nie osobna karta - bez własnej ramki, promienia i stałej wysokości; mała ikona
    // przy etykiecie zamiast ozdobnika w rogu.
    <div role="group" aria-label={label} className="flex min-w-0 flex-col bg-surface px-4 py-3.5 sm:px-5 sm:py-4">
      <p className="flex items-center gap-1.5 text-[13px] leading-snug text-muted">
        <Icon size={15} aria-hidden="true" className="shrink-0 text-muted" />
        <span className="min-w-0">{label}</span>
      </p>
      <p className="flex flex-wrap items-center gap-2.5 pt-2">
        <span className="text-[22px] font-semibold leading-none tracking-[-0.02em] [font-variant-numeric:tabular-nums]">
          {value ?? (
            <>
              <span aria-hidden="true">–</span>
              <span className="sr-only">brak danych</span>
            </>
          )}
        </span>
        {badge}
      </p>
      {extra && <div className="mt-2.5">{extra}</div>}
      {detail && <p className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-muted">{detail}</p>}
    </div>
  );
}

const GRID_COLUMNS = {
  // Cztery: na telefonie dwie w rzędzie (cztery jedna pod drugą zajmowały cały pierwszy ekran), od lg cztery.
  4: 'grid-cols-2 lg:grid-cols-4',
  // Trzy (Szablony, D-334): na telefonie jedna pod drugą (dwie w rzędzie zostawiałyby trzecią samotną), od sm trzy.
  3: 'grid-cols-1 sm:grid-cols-3',
} as const;

// Linie to tło `border` widoczne w odstępach siatki (`gap-px`); `print-color-adjust` - przeglądarka domyślnie nie drukuje teł, więc bez
// tego linie między liczbami znikałyby z wydruku.
const STRIP = 'mb-6 grid gap-px overflow-hidden rounded-card border border-border bg-border print:[-webkit-print-color-adjust:exact] print:[print-color-adjust:exact]';

/**
 * Pasek liczb nad listą (D-343 etap 2; wcześniej osobne karty): jedna ramka, komórki rozdzielone linią 1 px. UWAGA: liczba komórek musi
 * równać się `columns` (stała, bez warunkowego ukrywania) - pusty slot siatki pokazałby się jako szary blok w kolorze linii.
 */
export function StatGrid({ label, columns = 4, children }: { label: string; columns?: keyof typeof GRID_COLUMNS; children: ReactNode }) {
  return (
    <section aria-label={label} className={`${STRIP} ${GRID_COLUMNS[columns]}`}>
      {children}
    </section>
  );
}

/**
 * Szkielet paska na czas ładowania strony (`loading.tsx`): ta sama ramka i linie co `StatGrid`, wysokość komórki z liczbą i jednolinijkowym
 * opisem (odstępy 28/32 + etykieta 18 + 8 + liczba 22 + 6 + opis 18 = 100/104 px). Opis zawinięty do dwóch linii (wąski telefon) zostawia
 * drobny przeskok po wczytaniu. Ozdobny (`aria-hidden`), pulsuje tylko bez prefers-reduced-motion.
 */
export function StatGridSkeleton({ columns = 4 }: { columns?: keyof typeof GRID_COLUMNS }) {
  return (
    <div aria-hidden="true" data-stat-skeleton className={`${STRIP} ${GRID_COLUMNS[columns]}`}>
      {Array.from({ length: columns }, (_, index) => (
        <div key={index} className="flex h-[100px] flex-col justify-center gap-2 bg-surface px-4 sm:h-[104px] sm:px-5">
          <span className="h-3 w-24 rounded bg-hover motion-safe:animate-pulse" />
          <span className="h-5 w-12 rounded bg-hover motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}
