import { useId } from 'react';

// Medale z makiety „Ranking firmowy” (D-346): złoty, srebrny i brązowy ze wstążką i numerem miejsca. SVG zamiast grafiki, bo przy remisie
// ten sam medal (numer i kolor) dostaje więcej niż jedna osoba. Od 4. miejsca zwykłe kółko z numerem. Kolory wprost - medal wygląda tak
// samo w obu motywach; cyfra na metalu ma kontrast >= 4.5:1.
const METAL = {
  1: { light: '#FFE58A', mid: '#F9C62F', dark: '#DE9B0C', ribbon: ['#F2B824', '#D48F0B'], ink: '#7A4300' },
  2: { light: '#EEF0F4', mid: '#C5CAD3', dark: '#949BA8', ribbon: ['#B6BCC7', '#8A919F'], ink: '#3B4250' },
  3: { light: '#F6C9A0', mid: '#DE9257', dark: '#B4632B', ribbon: ['#CF7F45', '#A35520'], ink: '#552406' },
} as const;

export default function Medal({ rank, size = 'md' }: { rank: number; size?: 'md' | 'lg' }) {
  const id = useId();
  const label = <span className="sr-only">Miejsce {rank}</span>;
  if (rank !== 1 && rank !== 2 && rank !== 3) {
    return (
      <span className="flex h-11 min-w-11 shrink-0 items-center justify-center rounded-full border-2 border-border px-1.5 text-sm font-bold tabular-nums text-ink" data-testid="medal" data-place={rank}>
        {label}
        <span aria-hidden="true">#{rank}</span>
      </span>
    );
  }
  const metal = METAL[rank];
  return (
    <span className="shrink-0" data-testid="medal" data-place={rank}>
      {label}
      <svg viewBox="0 0 100 120" aria-hidden="true" className={size === 'lg' ? 'h-[92px] w-auto' : 'h-[60px] w-auto'}>
        <defs>
          <linearGradient id={`${id}-face`} x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0" stopColor={metal.light} />
            <stop offset="0.55" stopColor={metal.mid} />
            <stop offset="1" stopColor={metal.dark} />
          </linearGradient>
          <linearGradient id={`${id}-rim`} x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0" stopColor={metal.mid} />
            <stop offset="1" stopColor={metal.dark} />
          </linearGradient>
        </defs>
        {/* Wstążka: dwa pasy w „V”, każdy z ciemniejszą krawędzią. */}
        <path d="M17 0h26l16 30H33z" fill={metal.ribbon[0]} />
        <path d="M25 0h7l16 30h-7z" fill={metal.ribbon[1]} />
        <path d="M83 0H57L41 30h26z" fill={metal.ribbon[0]} />
        <path d="M75 0h-7L52 30h7z" fill={metal.ribbon[1]} />
        <circle cx="50" cy="69" r="49" fill={`url(#${id}-rim)`} />
        <circle cx="50" cy="69" r="46" fill={`url(#${id}-face)`} />
        <circle cx="50" cy="69" r="38" fill="none" stroke={metal.dark} strokeOpacity="0.55" strokeWidth="2" />
        <circle cx="50" cy="70.5" r="38" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.5" />
        {rank === 1 && <path d="M38 54l-3-12 8 5 7-9 7 9 8-5-3 12z" fill={metal.dark} />}
        <text x="50" y={rank === 1 ? 84 : 79} textAnchor="middle" fontSize="28" fontWeight="800" fill={metal.ink} style={{ fontFamily: 'inherit' }}>
          #{rank}
        </text>
      </svg>
    </span>
  );
}
