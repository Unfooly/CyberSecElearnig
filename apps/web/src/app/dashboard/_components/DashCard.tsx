import type { ReactNode } from 'react';
import Card from '@/components/ui/Card';
import { TONE_FILL, TONE_GRADIENT, TONE_TRACK, type Tone } from './tone';

// Karta dashboardu (D-299, styl D-314): ramka 1 px, promień 12 px, odstęp wewnętrzny 20/24 px, tytuł 16 px półgruby bez ikony, opcjonalny
// szary podtytuł pod tytułem, po prawej akcja (neutralny link albo przycisk) albo nic. Karta to `section` nazwana tytułem - tytuły kart są
// na stronie różne.
export default function DashCard({
  title,
  titleId,
  subtitle,
  badge,
  action,
  children,
  className = '',
}: {
  title: ReactNode;
  titleId: string;
  subtitle?: ReactNode;
  /** Mała pigułka obok tytułu (poza nagłówkiem - nie zmienia nazwy regionu), np. „3 do oceny”. */
  badge?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={`flex min-w-0 flex-col p-5 sm:p-6 print:break-inside-avoid ${className}`}>
      <section aria-labelledby={titleId} className="flex min-w-0 flex-1 flex-col">
        {/* Tytuł ma bazę 12rem: akcja stoi w jednej linii z tytułem, a spada pod niego dopiero, gdy obok nie zmieści się 12rem tytułu. */}
        <div className="mb-5 flex min-h-6 flex-wrap items-start gap-x-4 gap-y-2">
          <div className="min-w-0 flex-[1_1_12rem]">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 id={titleId} className="text-lg font-semibold leading-tight tracking-[-0.01em]">
                {title}
              </h2>
              {badge}
            </div>
            {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
          </div>
          {action && <div className="ml-auto flex shrink-0 items-center gap-3">{action}</div>}
        </div>
        {children}
      </section>
    </Card>
  );
}

/**
 * Link akcji w karcie (np. „Jak liczymy?”, „Skrzynka zgłoszeń”, „→ Przypisz kurs”): tekst 14 px, fioletowy (D-342 - prośba właściciela;
 * zastępuje neutralne linki z D-314), podkreślenie pod kursorem; cel dotyku 44 px. Pełny fiolet (tło) dalej tylko w jednym CTA ekranu.
 */
export const CARD_LINK =
  '-my-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-accent-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded';

/** Fioletowy link do innej strony (makieta „new desig” 1:1: „Skrzynka zgłoszeń →”, „Pokaż wszystkich pracowników →”). */
export const ACCENT_LINK =
  '-my-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-accent-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded';

/** Mały przycisk (np. „Pokaż osoby”, „Wskaż ścieżkę”): neutralny z ramką 1 px (D-314), 34 px wysokości wizualnie, 44 px celu dotyku. */
export const SOFT_BUTTON =
  'inline-flex min-h-[34px] items-center justify-center rounded-lg border border-border bg-surface px-3.5 text-[13px] font-semibold text-ink hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent [@media(pointer:coarse)]:min-h-11';

/** Pasek składowej ryzyka (D-349): 8 px, szary tor, wypełnienie od żółci do koloru poziomu. Liczba stoi obok - pasek tylko dla oka. */
export function RiskBar({ value, tone }: { value: number; tone: Tone }) {
  return (
    <span aria-hidden="true" data-tone={tone} className="block h-2 overflow-hidden rounded-full bg-border">
      <span className={`block h-full rounded-full ${TONE_GRADIENT[tone]}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </span>
  );
}

/** Pasek postępu z makiety, 6 px, `value` 0-100. Bez `tone` - fiolet marki; z `tone` - kolor oceny (D-299: zieleń/pomarańcz/czerwień). */
export function Bar({ value, tone, className = '' }: { value: number; tone?: Tone; className?: string }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <span aria-hidden="true" data-tone={tone} className={`block h-1.5 overflow-hidden rounded-full ${tone ? TONE_TRACK[tone] : 'bg-accent/20'} ${className}`}>
      <span className={`block h-full rounded-full ${tone ? TONE_FILL[tone] : 'bg-accent'}`} style={{ width: `${width}%` }} />
    </span>
  );
}
