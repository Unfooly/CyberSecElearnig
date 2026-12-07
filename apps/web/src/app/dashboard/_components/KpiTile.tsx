import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { Delta } from '@/lib/dashboard-format';

// Plakietka zmiany wskaźnika względem poprzedniego okresu (D-238): ikona + tekst (nie sam kolor); `pill` - z tłem jak na makiecie „fiolet”
// (D-259). Używają jej kafelki Przeglądu i trend ryzyka. Dawny kafelek KPI z mini wykresem (KpiGrid) zniknął razem ze starym układem (D-282).
const PILL_TONE = { up: 'bg-success-soft', down: 'bg-danger-soft', flat: 'bg-raised' } as const;

export function DeltaBadge({ delta, pill = false }: { delta: Delta; pill?: boolean }) {
  const Icon = delta.direction === 'up' ? ArrowUpRight : delta.direction === 'down' ? ArrowDownRight : Minus;
  const tone = delta.improved === null ? 'text-muted' : delta.improved ? 'text-success-ink' : 'text-danger-ink';
  const background = pill ? ` rounded-full px-2 py-0.5 ${PILL_TONE[delta.improved === null ? 'flat' : delta.improved ? 'up' : 'down']}` : '';
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-bold [font-variant-numeric:tabular-nums] ${tone}${background}`}>
      <Icon size={14} strokeWidth={2.4} aria-hidden="true" />
      <span aria-hidden="true">{delta.text}</span>
      <span className="sr-only">{delta.spoken}</span>
    </span>
  );
}
