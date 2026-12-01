import { useId } from 'react';

// Półokrągły wskaźnik ryzyka 0-100 (D-238): tor w kolorze linii, wypełnienie z gradientem mięta -> bursztyn -> koral wzdłuż skali i znacznik
// na wartości. Ozdoba (aria-hidden) - liczbę i poziom podaje tekst obok.
const RADIUS = 80;
const CENTER_X = 100;
const CENTER_Y = 96;
const ARC = Math.PI * RADIUS;

export default function RiskGauge({ score }: { score: number }) {
  const gradientId = useId();
  const clamped = Math.min(100, Math.max(0, score));
  const angle = Math.PI * (1 - clamped / 100);
  const markerX = CENTER_X + RADIUS * Math.cos(angle);
  const markerY = CENTER_Y - RADIUS * Math.sin(angle);
  const path = `M${CENTER_X - RADIUS} ${CENTER_Y} A${RADIUS} ${RADIUS} 0 0 1 ${CENTER_X + RADIUS} ${CENTER_Y}`;
  return (
    <svg viewBox="0 0 200 108" className="h-auto w-full max-w-[220px]" aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="rgb(var(--c-success))" />
          <stop offset="55%" stopColor="rgb(var(--c-warning))" />
          <stop offset="100%" stopColor="rgb(var(--c-danger))" />
        </linearGradient>
      </defs>
      <path d={path} fill="none" className="stroke-border" strokeWidth={14} strokeLinecap="round" />
      <path
        d={path}
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth={14}
        strokeLinecap="round"
        strokeDasharray={`${(ARC * clamped) / 100} ${ARC}`}
        data-gauge-fill
      />
      <circle cx={markerX} cy={markerY} r={9} className="fill-surface stroke-ink" strokeWidth={3} />
    </svg>
  );
}
