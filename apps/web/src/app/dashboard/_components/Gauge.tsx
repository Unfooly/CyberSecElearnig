import { useId, type ReactNode } from 'react';
import { TONE_STROKE, TONE_SVG_FILL, type Tone } from './tone';

// Zegar (D-299, referencja właściciela „ISO Scoring”): łuk 240° podzielony na pasma w kolorach ocen, kółko na bieżącej wartości, w środku
// liczba (treść HTML - czytnik ją odczytuje, rysunek jest `aria-hidden`). Brak wartości - szary łuk bez kółka.

const START = 150; // stopnie, zgodnie ze wskazówkami zegara od osi X (SVG)
const SWEEP = 240;
const R = 40;
const STROKE = 7;
// Przerwa między pasmami w stopniach: zaokrąglone końce dwóch pasm zajmują razem grubość linii (jednostki rysunku), do tego 2 jednostki
// widocznej przerwy - przeliczone na stopnie łuku o promieniu R.
const GAP = ((STROKE + 2) * 180) / (Math.PI * R);

function point(angle: number) {
  const rad = (angle * Math.PI) / 180;
  return { x: 50 + R * Math.cos(rad), y: 50 + R * Math.sin(rad) };
}

function arc(from: number, to: number) {
  const a = point(from);
  const b = point(to);
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${R} ${R} 0 ${to - from > 180 ? 1 : 0} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

/**
 * Pierścień (D-314, makieta „new desig” Zgodność): pełny szary tor i łuk od góry zgodnie ze wskazówkami zegara do wartości 0-100, w kolorze
 * `tone`; w środku treść HTML (liczba). Rysunek ukryty dla czytnika - liczba jest tekstem.
 */
export function Ring({ value, tone, size, children }: { value: number | null; tone: Tone | null; size: number; children?: ReactNode }) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const filled = value === null ? 0 : (Math.max(0, Math.min(100, value)) / 100) * circumference;
  return (
    <span className="relative mx-auto block" style={{ width: size, height: size, maxWidth: '100%' }}>
      <svg viewBox="0 0 100 100" className="block h-full w-full -rotate-90" aria-hidden="true" data-ring="">
        <circle cx={50} cy={50} r={radius} fill="none" strokeWidth={8} className="stroke-border" />
        {tone && filled > 0 && (
          <circle
            cx={50}
            cy={50}
            r={radius}
            fill="none"
            strokeWidth={8}
            strokeLinecap="round"
            strokeDasharray={`${filled} ${circumference}`}
            data-tone={tone}
            className={TONE_STROKE[tone]}
          />
        )}
      </svg>
      {children && <span className="absolute inset-0 flex items-center justify-center text-center">{children}</span>}
    </span>
  );
}

const angleOf = (value: number) => START + (SWEEP * Math.max(0, Math.min(100, value))) / 100;

export default function Gauge({
  value,
  bands,
  size,
  ends = false,
  blend = false,
  children,
}: {
  value: number | null;
  bands: readonly { to: number; tone: Tone }[];
  /**
   * Łuk ciągły (D-349, makieta „new desig” Przegląd): te same pasma bez przerw, środkowe przechodzi od żółci do pomarańczy, a kółko ma
   * kolor poziomu wartości. Granice pasm bez zmian. Bez - pasma rozdzielone przerwą.
   */
  blend?: boolean;
  /** Szerokość w px (wysokość wynika z łuku). */
  size: number;
  /** Podpisy 0 i 100 przy końcach łuku. */
  ends?: boolean;
  children?: ReactNode;
}) {
  // React 18 daje „:r1:” - dwukropki w `url(#…)` nie są pewne we wszystkich silnikach SVG.
  const gradientId = useId().replace(/:/g, '');
  const gap = blend ? 0 : GAP;
  let from = 0;
  const segments = bands.map((band, index) => {
    const segment = {
      tone: band.tone,
      start: angleOf(from) + (index === 0 ? 0 : gap / 2),
      end: angleOf(band.to) - (index === bands.length - 1 ? 0 : gap / 2),
    };
    from = band.to;
    return segment;
  });
  const knob = value === null ? null : point(angleOf(value));
  const valueTone = value === null ? null : (bands.find((band) => value < band.to) ?? bands[bands.length - 1]).tone;
  const last = segments.length - 1;

  return (
    // Same `span` (blokowe przez klasy): zegar bywa wewnątrz <button> (normy w „Zgodności”), gdzie wolno tylko treść frazową.
    <span className="relative mx-auto block" style={{ width: size, maxWidth: '100%' }}>
      <svg viewBox="0 0 100 84" className="block w-full" aria-hidden="true" data-gauge="">
        {value === null ? (
          <path d={arc(START, START + SWEEP)} fill="none" strokeWidth={STROKE} strokeLinecap="round" className="stroke-border" />
        ) : blend ? (
          <>
            {segments.map((segment, index) => {
              const middle = index > 0 && index < last;
              const a = point(segment.start);
              const b = point(segment.end);
              return (
                <g key={index}>
                  {middle && (
                    <linearGradient id={`${gradientId}-${index}`} gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={b.x} y2={b.y}>
                      <stop offset="0%" stopColor="rgb(var(--c-caution))" />
                      <stop offset="100%" stopColor="rgb(var(--c-warning))" />
                    </linearGradient>
                  )}
                  {/* Końce proste na granicach pasm; zaokrąglone tylko krańce skali (kółka niżej). */}
                  <path
                    d={arc(segment.start, segment.end)}
                    fill="none"
                    strokeWidth={STROKE}
                    data-tone={segment.tone}
                    {...(middle ? { stroke: `url(#${gradientId}-${index})` } : { className: TONE_STROKE[segment.tone] })}
                  />
                </g>
              );
            })}
            {[0, last].map((index) => {
              const end = point(index === 0 ? START : START + SWEEP);
              return <circle key={index} cx={end.x} cy={end.y} r={STROKE / 2} className={TONE_SVG_FILL[segments[index].tone]} />;
            })}
          </>
        ) : (
          segments.map((segment, index) => (
            <path
              key={index}
              d={arc(segment.start, segment.end)}
              fill="none"
              strokeWidth={STROKE}
              strokeLinecap="round"
              data-tone={segment.tone}
              className={TONE_STROKE[segment.tone]}
            />
          ))
        )}
        {knob && (
          <circle
            cx={knob.x}
            cy={knob.y}
            r={5}
            strokeWidth={2.5}
            className={`${blend && valueTone ? TONE_SVG_FILL[valueTone] : 'fill-surface'} stroke-ink`}
            data-knob=""
          />
        )}
        {ends && (
          <>
            <text x={point(START).x} y={83} textAnchor="middle" className="fill-muted" fontSize={7}>
              0
            </text>
            <text x={point(START + SWEEP).x} y={83} textAnchor="middle" className="fill-muted" fontSize={7}>
              100
            </text>
          </>
        )}
      </svg>
      {/* Środek okręgu łuku leży na 50/84 wysokości rysunku - treść wyśrodkowana dokładnie tam, wewnątrz łuku. */}
      {children && (
        <span className="absolute inset-x-0 top-[59.5%] flex -translate-y-1/2 flex-col items-center text-center">{children}</span>
      )}
    </span>
  );
}
