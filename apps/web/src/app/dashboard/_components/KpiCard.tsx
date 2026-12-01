import type { ReactNode } from 'react';
import Link from 'next/link';
import { FOCUS_RING } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import ProgressBar, { type ProgressTone } from '@/components/ui/ProgressBar';

interface KpiCardProps {
  label: string;
  value: string;
  // Jednostka / mianownik obok liczby, np. "%" albo "/ 52".
  unit?: string;
  progress?: { value: number; tone?: ProgressTone };
  hint?: ReactNode;
  // Kolor podpisu tylko dla prawdziwego statusu; opis bez oceny jest neutralny (B-190: wszystkie podpisy były zielone).
  hintTone?: 'ok' | 'warn' | 'muted';
  // Liczba wymagająca reakcji (np. zaległe > 0) - wartość w kolorze ostrzeżenia.
  valueTone?: 'default' | 'warn';
  // Karta prowadzi do listy, z której liczba pochodzi (D-223) - cała karta jest linkiem.
  href?: string;
  // Metryki, których dziś po prostu nie ma (phishing) - tło paper, przerywany
  // border i pill "Moduł wkrótce" zamiast samego "Brak danych" (BRAND.md).
  placeholder?: boolean;
  // Pill pod tekstem placeholdera; null = bez pilla (np. brak danych, a nie brak modułu).
  placeholderPill?: string | null;
  // Mniejsza wersja (np. podgląd dashboardu na stronie głównej).
  compact?: boolean;
}

const HINT_TONES = { ok: 'text-success-ink', warn: 'text-warning-ink', muted: 'text-muted' } as const;

export default function KpiCard({
  label,
  value,
  unit,
  progress,
  hint,
  hintTone = 'muted',
  valueTone = 'default',
  href,
  placeholder = false,
  placeholderPill = 'Moduł wkrótce',
  compact = false,
}: KpiCardProps) {
  if (placeholder) {
    return (
      <div className="flex min-h-[136px] flex-col gap-2.5 rounded-card border border-dashed border-border bg-paper px-[22px] py-5">
        <p className="text-[13px] font-semibold text-muted">{label}</p>
        <p className="text-sm font-semibold text-muted">{value}</p>
        {placeholderPill && (
          <div>
            <Pill tone="off">{placeholderPill}</Pill>
          </div>
        )}
      </div>
    );
  }

  const body = (
    <>
      <p className="text-[13px] font-semibold text-muted">{label}</p>
      <p
        className={`${compact ? 'text-[26px]' : 'text-[32px]'} font-extrabold leading-none tracking-[-0.03em] [font-variant-numeric:tabular-nums] ${
          valueTone === 'warn' ? 'text-warning-ink' : ''
        }`}
      >
        {value}
        {unit && <small className="ml-1 text-base font-semibold tracking-normal text-muted">{unit}</small>}
      </p>
      {progress && <ProgressBar value={progress.value} tone={progress.tone} label={label} />}
      {hint && <p className={`text-xs font-semibold ${HINT_TONES[hintTone]}`}>{hint}</p>}
    </>
  );
  const layout = compact ? 'flex flex-col gap-2 px-4 py-3.5' : 'flex min-h-[136px] flex-col gap-2.5 px-[22px] py-5';

  if (href) {
    const classes = `${layout} rounded-card border border-border bg-surface shadow-card transition-colors duration-fast hover:border-accent ${FOCUS_RING}`;
    // Kotwica na tej samej stronie: zwykłe <a> (przeglądarka przenosi też fokus na cel z tabIndex), inna strona - next/link.
    return href.startsWith('#') ? (
      <a href={href} className={classes}>
        {body}
      </a>
    ) : (
      <Link href={href} className={classes}>
        {body}
      </Link>
    );
  }
  return <Card className={layout}>{body}</Card>;
}
