// Na podstawie Tremor CategoryBar [v0.0.3] - https://github.com/tremorlabs/tremor (commit ca4d588f47), Copyright Tremor Labs, Inc.,
// Apache License 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Zmienione na potrzeby Unfooly (D-259): przedziały z podpisami pod paskiem
// (zamiast sum narastających), osobne zaokrąglone odcinki, kolory z tokenów, znacznik bez dymka (Radix), skala 0..max. Ozdoba (aria-hidden) -
// wartość i poziom podaje tekst obok.

export interface CategoryBarSegment {
  /** Początek przedziału (koniec = początek następnego albo `max`). */
  from: number;
  /** Klasa tła odcinka, np. `bg-success`. */
  className: string;
  /** Podpis pod początkiem przedziału, np. „34 umiarkowane”. */
  label: string;
}

export default function CategoryBar({
  segments,
  max = 100,
  marker,
  className = '',
}: {
  segments: CategoryBarSegment[];
  max?: number;
  marker?: number;
  className?: string;
}) {
  const percent = (value: number) => (Math.min(max, Math.max(0, value)) / max) * 100;
  return (
    // print-color-adjust: tła odcinków i znacznika drukują się (przeglądarki domyślnie pomijają tła CSS na wydruku).
    <div className={`[-webkit-print-color-adjust:exact] [print-color-adjust:exact] ${className}`} aria-hidden="true" data-category-bar>
      <div className="relative h-2 w-full">
        {/* Odcinki pozycjonowane w % pełnej szerokości (jak podpisy i znacznik), odstęp 4 px odjęty z prawej strony odcinka - granice
            kolorów są dokładnie pod podpisami progów. */}
        {segments.map((segment, index) => {
          const end = segments[index + 1]?.from ?? max;
          const last = index === segments.length - 1;
          return (
            <div
              key={segment.from}
              data-category-bar-segment
              className={`absolute inset-y-0 rounded-full ${segment.className}`}
              style={{
                left: `${percent(segment.from)}%`,
                width: last ? `${percent(end) - percent(segment.from)}%` : `calc(${percent(end) - percent(segment.from)}% - 4px)`,
              }}
            />
          );
        })}
        {marker !== undefined && (
          <div className="absolute top-1/2 w-2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${percent(marker)}%` }} data-category-bar-marker>
            <div className="mx-auto h-4 w-1 rounded-full bg-ink ring-2 ring-surface" />
          </div>
        )}
      </div>
      <div className="relative mt-2 h-4 text-xs text-muted [font-variant-numeric:tabular-nums]">
        {segments.map((segment, index) => (
          <span key={segment.from} className="absolute whitespace-nowrap" style={index === 0 ? { left: 0 } : { left: `${percent(segment.from)}%` }}>
            {segment.label}
          </span>
        ))}
        {/* Na najwęższych ekranach koniec skali zderzałby się z podpisem ostatniego progu - ukryty (skala 0-max jest w opisie wskaźnika). */}
        <span className="absolute right-0 hidden min-[400px]:inline">{max}</span>
      </div>
    </div>
  );
}
