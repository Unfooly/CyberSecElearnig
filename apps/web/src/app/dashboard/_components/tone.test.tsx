import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import Gauge from './Gauge';
import { clickTone, riskTone, SCORE_BANDS, scoreTone } from './tone';

afterEach(cleanup);

describe('kolory ocen (D-299)', () => {
  it('wynik „im wyżej, tym lepiej”: do 60 czerwień, 61-80 pomarańcz, od 81 zieleń', () => {
    expect([0, 60, 61, 80, 81, 100].map(scoreTone)).toEqual(['bad', 'bad', 'warn', 'warn', 'good', 'good']);
  });

  it('ryzyko (wyżej = gorzej) jak poziomy API: poniżej 34, 34-66, od 67', () => {
    expect([0, 33, 34, 66, 67, 100].map(riskTone)).toEqual(['good', 'good', 'warn', 'warn', 'bad', 'bad']);
  });

  it('kliknięcia: do 10% dobrze, do 20% uwaga, powyżej źle', () => {
    expect([0, 10, 10.1, 20, 20.1].map(clickTone)).toEqual(['good', 'good', 'warn', 'warn', 'bad']);
  });
});

describe('Gauge', () => {
  it('pasma w kolejności i kolorach, kółko na wartości, treść w środku dostępna dla czytnika', () => {
    const { container, getByText } = render(
      <Gauge value={77} bands={SCORE_BANDS} size={150}>
        <b>77%</b>
      </Gauge>,
    );
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(Array.from(svg.querySelectorAll('path')).map((path) => path.getAttribute('class'))).toEqual(['stroke-danger', 'stroke-warning', 'stroke-success']);
    expect(svg.querySelector('[data-knob]')).not.toBeNull();
    expect(getByText('77%').closest('[aria-hidden]')).toBeNull();
  });

  it('blend (D-349): środkowe pasmo przechodzi gradientem, każdy wskaźnik ma własny identyfikator gradientu', () => {
    const { container } = render(
      <>
        <Gauge value={48} bands={SCORE_BANDS} size={150} blend />
        <Gauge value={20} bands={SCORE_BANDS} size={150} blend />
      </>,
    );
    const ids = Array.from(container.querySelectorAll('linearGradient')).map((gradient) => gradient.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(container.querySelector(`[stroke="url(#${id})"]`)).not.toBeNull();
  });

  it('geometria: 0 i 100 na końcach łuku (dół po bokach), 50 na szczycie; wartości spoza 0-100 przycięte', () => {
    const knobAt = (value: number) => {
      const { container } = render(<Gauge value={value} bands={SCORE_BANDS} size={150} />);
      const knob = container.querySelector('[data-knob]')!;
      const position = [Number(knob.getAttribute('cx')).toFixed(2), Number(knob.getAttribute('cy')).toFixed(2)];
      cleanup();
      return position;
    };
    expect(knobAt(0)).toEqual(['15.36', '70.00']);
    expect(knobAt(50)).toEqual(['50.00', '10.00']);
    expect(knobAt(100)).toEqual(['84.64', '70.00']);
    expect(knobAt(130)).toEqual(knobAt(100));
  });

  it('wewnątrz przycisku tylko treść frazowa (bez div)', () => {
    const { container } = render(
      <button type="button">
        <Gauge value={40} bands={SCORE_BANDS} size={150}>
          <b>40%</b>
        </Gauge>
      </button>,
    );
    expect(container.querySelector('button div')).toBeNull();
  });

  it('brak wartości - szary łuk bez kółka i bez kolorów', () => {
    const { container } = render(<Gauge value={null} bands={SCORE_BANDS} size={150} />);
    const paths = container.querySelectorAll('path');
    expect(paths).toHaveLength(1);
    expect(paths[0]).toHaveAttribute('class', 'stroke-border');
    expect(container.querySelector('[data-knob]')).toBeNull();
  });
});
