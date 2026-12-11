import type { ReactNode } from 'react';
import Card from '@/components/ui/Card';
import { TONE_FILL, TONE_TRACK, type Tone } from './tone';

// Karta dashboardu wg makiety `dashboard-pelny` (D-299): promień 12 px, odstęp wewnętrzny 26/26/22 px, tytuł 19 px pogrubiony bez ikony,
// po prawej link akcji (13,5 px, fiolet) albo nic. Karta to `section` nazwana tytułem - tytuły kart są na stronie różne.
export default function DashCard({
  title,
  titleId,
  action,
  children,
  className = '',
}: {
  title: ReactNode;
  titleId: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={`flex min-w-0 flex-col px-5 pb-5 pt-5 sm:px-[26px] sm:pb-[22px] sm:pt-[26px] print:break-inside-avoid ${className}`}>
      <section aria-labelledby={titleId} className="flex min-w-0 flex-1 flex-col">
        <div className="mb-[22px] flex min-h-6 flex-wrap items-center gap-x-4 gap-y-2">
          <h2 id={titleId} className="text-[19px] font-bold leading-tight tracking-[-0.01em]">
            {title}
          </h2>
          {action && <div className="ml-auto flex items-center gap-3">{action}</div>}
        </div>
        {children}
      </section>
    </Card>
  );
}

/** Link akcji w nagłówku karty (np. „Jak liczymy?”, „Zaplanuj kampanię”): tekst 13,5 px fioletowy, cel dotyku 44 px. */
export const CARD_LINK =
  '-my-3 inline-flex min-h-11 items-center text-[13.5px] font-bold text-accent-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded';

/** Mały przycisk z tłem lila (np. „Pokaż osoby”): 34 px wysokości wizualnie, 44 px celu dotyku. */
export const SOFT_BUTTON =
  'inline-flex min-h-[34px] items-center justify-center rounded-lg bg-accent-soft px-3.5 text-[13px] font-bold text-accent-ink hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent [@media(pointer:coarse)]:min-h-11';

/** Pasek postępu z makiety, 6 px, `value` 0-100. Bez `tone` - fiolet marki; z `tone` - kolor oceny (D-299: zieleń/pomarańcz/czerwień). */
export function Bar({ value, tone, className = '' }: { value: number; tone?: Tone; className?: string }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <span aria-hidden="true" data-tone={tone} className={`block h-1.5 overflow-hidden rounded-full ${tone ? TONE_TRACK[tone] : 'bg-accent/20'} ${className}`}>
      <span className={`block h-full rounded-full ${tone ? TONE_FILL[tone] : 'bg-accent'}`} style={{ width: `${width}%` }} />
    </span>
  );
}
