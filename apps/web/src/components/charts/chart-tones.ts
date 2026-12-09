// Kolory serii wykresów „fiolet” (D-259) jako klasy Tailwinda - pełne nazwy klas (JIT nie widzi sklejanych stringów) - i jako wartość
// `color` dla atrybutów SVG tam, gdzie recharts nie przenosi klasy na rysowany element (np. ReferenceDot: klasa trafia na otaczające <g>,
// a <circle> ma własne domyślne fill/stroke). Wartości z tokenów motywu, więc ten sam wykres jest poprawny w ciemnym panelu i na jasnym
// wydruku. `bad`/`good` to para kliknięcia / zgłoszenia z D-238: kolor mówi, CO to za miara (jak legenda wykresu phishingu), a nie czy trend
// jest dobry - ocenę niesie plakietka zmiany z ikoną i tekstem.
export type ChartTone = 'accent' | 'bad' | 'good';

export const CHART_TONE: Record<ChartTone, { stroke: string; text: string; fill: string; color: string }> = {
  // `text` = kolor serii przez currentColor (gradient, próbka w podpowiedzi) - wprost token `accent`, bo klasa `text-accent` daje odcień
  // TEKSTOWY `accent-ink` (D-290), a seria ma mieć kolor linii.
  accent: { stroke: 'stroke-accent', text: 'text-[rgb(var(--c-accent))]', fill: 'fill-accent', color: 'rgb(var(--c-accent))' },
  bad: {
    stroke: 'stroke-[rgb(var(--c-series-bad))]',
    text: 'text-[rgb(var(--c-series-bad))]',
    fill: 'fill-[rgb(var(--c-series-bad))]',
    color: 'rgb(var(--c-series-bad))',
  },
  good: {
    stroke: 'stroke-[rgb(var(--c-series-good))]',
    text: 'text-[rgb(var(--c-series-good))]',
    fill: 'fill-[rgb(var(--c-series-good))]',
    color: 'rgb(var(--c-series-good))',
  },
};
