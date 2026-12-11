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

  it('brak wartości - szary łuk bez kółka i bez kolorów', () => {
    const { container } = render(<Gauge value={null} bands={SCORE_BANDS} size={150} />);
    const paths = container.querySelectorAll('path');
    expect(paths).toHaveLength(1);
    expect(paths[0]).toHaveAttribute('class', 'stroke-border');
    expect(container.querySelector('[data-knob]')).toBeNull();
  });
});
