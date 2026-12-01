import { sparkPoints, sparklineSegments } from '@/lib/dashboard-format';

// Mini wykres kafelka KPI (D-238): sam kształt trendu, bez osi - liczba i zmiana obok niosą informację, więc wykres jest aria-hidden.
// Jeden kolor neutralny (akcent) - kolor nie ocenia trendu (ocenę niesie strzałka zmiany z ikoną i tekstem).
// Pojedyncza wartość między przerwami (null) to kropka, nie znika.
export default function Sparkline({ values, label }: { values: (number | null)[]; label?: string }) {
  const segments = sparklineSegments(values, 64, 24);
  if (segments.length === 0) return null;
  return (
    <svg viewBox="0 0 64 24" className="h-6 w-16 shrink-0 overflow-visible" aria-hidden="true" data-sparkline={label}>
      {segments.map((segment) =>
        segment.length === 1 ? (
          <circle key={sparkPoints(segment)} cx={segment[0].x} cy={segment[0].y} r={1.75} className="fill-accent" />
        ) : (
          <polyline
            key={sparkPoints(segment)}
            points={sparkPoints(segment)}
            fill="none"
            className="stroke-accent"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ),
      )}
    </svg>
  );
}
