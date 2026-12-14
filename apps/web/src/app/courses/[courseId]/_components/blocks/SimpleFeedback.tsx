'use client';

import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Lightbulb } from '@/components/icons';

// Tryb prosty (D-132): ocena kliknięcia od razu - „Dobrze”/„Nie tym razem” i jedno zdanie z treści (z odpowiedzi /check). Region `status`:
// czytnik ekranu ogłasza werdykt bez przenoszenia fokusu. Podpowiedź po 2 błędach (SWIPE_SORT; pytanie quizu od D-204 bez podpowiedzi)
// zostaje widoczna do końca bloku (nie znika po kilku
// sekundach jak dymek podpowiedzi powłoki).

export function SimpleFeedback({
  result,
  text,
  about,
  srNote,
  variant = 'card',
}: {
  result: 'good' | 'bad' | null;
  text?: string;
  about?: string;
  /** Dopisek tylko dla czytnika (D-277): po złej odpowiedzi - która jest poprawna (zdanie zaznaczonej jest w ramce, ✓ widać tylko okiem). */
  srNote?: ReactNode;
  /**
   * 'plain' - karta quizu (D-271, makieta modul-3): werdykt w kolorze wyniku i zdanie w ramce o kolorze wyniku pod odpowiedziami; bez
   * rezerwy wysokości (karta na telefonie jest mała).
   */
  variant?: 'card' | 'plain';
}) {
  if (variant === 'plain') {
    return (
      <div role="status" aria-live="polite" data-testid="simple-feedback" data-result={result ?? undefined}>
        {result && (
          <p
            className={`rounded-btn border px-4 py-3 text-base leading-snug text-ink ${
              result === 'good' ? 'border-success/40 bg-success-soft' : 'border-danger/40 bg-danger-soft'
            }`}
          >
            {/* Werdykt to napis interfejsu (polski), zdanie po nim - z treści (język treści). */}
            <span lang="pl" className={`font-bold ${result === 'good' ? 'text-success-ink' : 'text-danger-ink'}`}>
              {result === 'good' ? 'Dobrze. ' : 'Nie tym razem. '}
            </span>
            {text}
            {srNote && (
              <span data-testid="simple-feedback-sr" className="sr-only">
                {' '}
                {srNote}
              </span>
            )}
          </p>
        )}
      </div>
    );
  }
  return (
    <div role="status" aria-live="polite" data-testid="simple-feedback" data-result={result ?? undefined} className="min-h-[3.5rem]">
      {result && (
        <p
          className={`flex items-start gap-2 rounded-card border px-4 py-3 text-base ${
            result === 'good' ? 'border-success/40 bg-success/10 text-ink' : 'border-danger/40 bg-danger/10 text-ink'
          }`}
        >
          {result === 'good' ? (
            <CircleCheck aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-success" />
          ) : (
            <CircleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          )}
          <span>
            {/* Kontekst oceny (SWIPE_SORT): zdanie dotyczy poprzedniej karty, a pod spodem jest już następna. */}
            {about && <span className="block text-muted">{about}</span>}
            <span className="font-bold">{result === 'good' ? 'Dobrze! ' : 'Nie tym razem. '}</span>
            {text}
          </span>
        </p>
      )}
    </div>
  );
}

export function SimpleHint({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <p data-testid="simple-hint" className="flex items-start gap-2 rounded-card border border-accent/40 bg-accent-soft px-4 py-3 text-base text-ink">
      <Lightbulb aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
      <span>
        <span className="font-bold">Podpowiedź: </span>
        {text}
      </span>
    </p>
  );
}

export function SimpleError({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="alert" className="text-base text-danger">
      {text}
    </p>
  );
}
