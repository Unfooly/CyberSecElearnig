// Kolory ocen na dashboardzie (D-299, prośba właściciela 2026-12-11): czerwień - pomarańcz - zieleń zamiast samego fioletu. Kolor zawsze
// idzie w parze z liczbą albo słowem (WCAG 1.4.1 - nie tylko kolor). Progi w jednym miejscu, żeby karta, zegar i wykres mówiły to samo.

export type Tone = 'good' | 'warn' | 'bad';

/** Wynik „im wyżej, tym lepiej” (ukończenie szkoleń, zgodność z normą) - progi jak skala ISO z referencji właściciela: do 60, 61-80, od 81. */
export const SCORE_BANDS = [
  { to: 60, tone: 'bad' },
  { to: 80, tone: 'warn' },
  { to: 100, tone: 'good' },
] as const satisfies readonly { to: number; tone: Tone }[];

/** Ryzyko 0-100 (wyżej = gorzej) - poziomy jak w API (D-228): poniżej 34 niskie, 34-66 średnie, od 67 wysokie. */
export const RISK_BANDS = [
  { to: 34, tone: 'good' },
  { to: 67, tone: 'warn' },
  { to: 100, tone: 'bad' },
] as const satisfies readonly { to: number; tone: Tone }[];

export function scoreTone(value: number): Tone {
  return value <= 60 ? 'bad' : value <= 80 ? 'warn' : 'good';
}

export function riskTone(value: number): Tone {
  return value < 34 ? 'good' : value < 67 ? 'warn' : 'bad';
}

/** Odsetek kliknięć w symulacji: do 10% dobrze, do 20% uwaga, powyżej źle (typowe progi branżowe dla kampanii średniej trudności). */
export function clickTone(rate: number): Tone {
  return rate <= 10 ? 'good' : rate <= 20 ? 'warn' : 'bad';
}

export const TONE_FILL: Record<Tone, string> = { good: 'bg-success', warn: 'bg-warning', bad: 'bg-danger' };
export const TONE_TRACK: Record<Tone, string> = { good: 'bg-success/20', warn: 'bg-warning/20', bad: 'bg-danger/20' };
export const TONE_TEXT: Record<Tone, string> = { good: 'text-success-ink', warn: 'text-warning-ink', bad: 'text-danger-ink' };
export const TONE_CHIP: Record<Tone, string> = {
  good: 'bg-success-soft text-success-ink',
  warn: 'bg-warning-soft text-warning-ink',
  bad: 'bg-danger-soft text-danger-ink',
};
/** Wypełnienie paska ryzyka (D-349): od żółci do koloru poziomu - kolor końca paska mówi to samo co liczba obok. */
export const TONE_GRADIENT: Record<Tone, string> = {
  good: 'bg-gradient-to-r from-caution to-success',
  warn: 'bg-gradient-to-r from-caution to-warning',
  bad: 'bg-gradient-to-r from-caution via-warning to-danger',
};
/** Wypełnienie kształtu SVG w kolorze oceny (kółko na zegarze). */
export const TONE_SVG_FILL: Record<Tone, string> = { good: 'fill-success', warn: 'fill-warning', bad: 'fill-danger' };
export const TONE_STROKE: Record<Tone, string> = { good: 'stroke-success', warn: 'stroke-warning', bad: 'stroke-danger' };
