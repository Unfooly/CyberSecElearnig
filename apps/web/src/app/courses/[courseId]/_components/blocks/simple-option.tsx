import { useEffect, useRef } from 'react';
import { Check, X } from '@/components/icons';
import type { CheckedOption, SimpleCheck } from '@/lib/courses-types';

// Wygląd odpowiedzi quizu w monitorze (szablon modułu, D-164) - wspólny dla pojedynczego i wielokrotnego wyboru: ≥ 44 px, litera w kółku;
// po ocenie kolor (zielony/czerwony) i ✓/✕ w kółku po prawej (D-277; wcześniej zamiast litery) - nie sam kolor. `relative` - schowane pole wyboru (sr-only, absolute) ma
// pozycję względem odpowiedzi, nie dalszego przodka.
// Karta quizu (D-271, makieta modul-2/3): odpowiedź to wiersz ciemniejszy od karty (`bg-paper`) z obrysem, litera w zaokrąglonym
// kwadracie; po ocenie obrys i tło w kolorze wyniku. Zaznaczenie przed „Sprawdź” - akcent.
export const OPTION =
  'relative flex min-h-[44px] w-full items-center gap-3 rounded-btn px-4 py-2.5 text-left text-base font-semibold leading-snug';

export function optionTone(state: 'good' | 'bad' | null, locked: boolean, selected = false): string {
  if (state === 'good') return 'border border-success bg-success-soft text-ink';
  if (state === 'bad') return 'border border-danger bg-danger-soft text-ink';
  if (selected) return 'border border-accent bg-accent-soft text-ink';
  return `border border-border bg-paper text-ink ${locked ? '' : 'hover:border-accent hover:bg-hover'}`;
}

/** Przycisk „Sprawdź” karty quizu - przycisk główny (fiolet z poświatą, pigułka), jak „Dalej” w pasku. */
export const CHECK_BUTTON =
  'inline-flex min-h-[44px] items-center rounded-pill bg-accent-solid px-6 text-base font-bold text-white shadow-glow hover:bg-accent-hover disabled:cursor-default disabled:opacity-40 disabled:shadow-none disabled:hover:bg-accent-solid aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:shadow-none aria-disabled:hover:bg-accent-solid';

export function OptionMark({ index, state, selected = false }: { index: number; state: 'good' | 'bad' | null; selected?: boolean }) {
  // Biel/ciemny tekst na kolorze wyniku: `text-surface` - biały w jasnym motywie, prawie czarny na mięcie i koralu w ciemnym.
  const tone =
    state === 'good'
      ? 'bg-success text-surface'
      : state === 'bad'
        ? 'bg-danger text-surface'
        : selected
          ? 'bg-accent-solid text-white'
          : 'bg-raised text-accent-ink';
  // Makieta `kursy layout` (D-277): litera zostaje także po ocenie (w kolorze wyniku), znak wyniku - kółko po prawej (OptionResultIcon).
  return (
    <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-sm font-extrabold ${tone}`}>
      {String.fromCharCode(65 + index)}
    </span>
  );
}

/** Znak wyniku po prawej stronie odpowiedzi (D-277): ✓ w miętowym albo ✕ w koralowym kółku - wynik nie tylko kolorem. */
export function OptionResultIcon({ state }: { state: 'good' | 'bad' | null }) {
  if (!state) return null;
  return (
    <span
      aria-hidden="true"
      data-testid="option-result-icon"
      data-result={state}
      className={`ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-surface ${state === 'good' ? 'bg-success' : 'bg-danger'}`}
    >
      {state === 'good' ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : <X className="h-3.5 w-3.5" strokeWidth={3} />}
    </span>
  );
}

/**
 * Oceny odpowiedzi po „Sprawdź” (D-204): rozstrzyga pierwsza próba - zaznaczone (dobre i złe) oraz poprawne niezaznaczone, każda ze zdaniem
 * z treści. Starsza odpowiedź serwera bez `options` (pojedynczy wybór sprzed D-204) - tylko zaznaczona odpowiedź z werdyktem bloku.
 */
export function decidedMarks(decided: SimpleCheck | undefined): Map<number, CheckedOption> {
  if (!decided) return new Map();
  if (decided.options) return new Map(decided.options.map((entry) => [entry.option, entry]));
  return typeof decided.item === 'number'
    ? new Map([[decided.item, { option: decided.item, result: decided.result, feedback: decided.feedback, picked: true }]])
    : new Map();
}

/** Zdanie pod odpowiedzią po ocenie; czytnik słyszy też, czy to zaznaczona odpowiedź, czy poprawna, której zabrakło. */
export function OptionFeedback({ mark, testId }: { mark: CheckedOption; testId: string }) {
  const missed = mark.picked === false;
  return (
    <span data-testid={testId} className="text-base font-normal">
      <span lang="pl" className={missed ? 'font-semibold' : 'sr-only'}>
        {missed ? 'Poprawna odpowiedź. ' : mark.result === 'good' ? 'Dobra odpowiedź: ' : 'Zła odpowiedź: '}
      </span>
      {mark.feedback}
    </span>
  );
}

/**
 * Po każdej nowej ocenie ekran monitora przewija się do zdania z werdyktem (ekran bywa niższy niż treść, np. 1366×768 z czterema
 * odpowiedziami) - osoba widząca nie musi szukać werdyktu pod krawędzią ekranu. Bez przenoszenia fokusu (zostaje na odpowiedzi).
 */
export function useRevealOnCheck(checkCount: number) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (checkCount === 0) return;
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    ref.current?.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }, [checkCount]);
  return ref;
}
