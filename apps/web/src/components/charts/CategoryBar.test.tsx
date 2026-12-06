import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import CategoryBar from './CategoryBar';

afterEach(cleanup);

const SEGMENTS = [
  { from: 0, className: 'bg-success', label: '0 niskie' },
  { from: 34, className: 'bg-warning', label: '34 średnie' },
  { from: 67, className: 'bg-danger', label: '67 wysokie' },
];

const marker = () => document.querySelector<HTMLElement>('[data-category-bar-marker]');

describe('CategoryBar', () => {
  it('odcinki od progów w % pełnej skali (odstęp odjęty z prawej, ostatni do końca); ozdoba aria-hidden', () => {
    render(<CategoryBar segments={SEGMENTS} marker={46} />);
    const bar = document.querySelector('[data-category-bar]');
    expect(bar).toHaveAttribute('aria-hidden', 'true');
    const segments = [...document.querySelectorAll<HTMLElement>('[data-category-bar-segment]')];
    expect(segments.map((segment) => segment.style.left)).toEqual(['0%', '34%', '67%']);
    expect(segments.map((segment) => segment.style.width)).toEqual(['calc(34% - 4px)', 'calc(33% - 4px)', '33%']);
    expect(segments.map((segment) => segment.className)).toEqual([
      expect.stringContaining('bg-success'),
      expect.stringContaining('bg-warning'),
      expect.stringContaining('bg-danger'),
    ]);
  });

  it('znacznik na wartości; poza skalą przycięty do 0..max', () => {
    const { rerender } = render(<CategoryBar segments={SEGMENTS} marker={46} />);
    expect(marker()?.style.left).toBe('46%');
    rerender(<CategoryBar segments={SEGMENTS} marker={-5} />);
    expect(marker()?.style.left).toBe('0%');
    rerender(<CategoryBar segments={SEGMENTS} marker={140} />);
    expect(marker()?.style.left).toBe('100%');
    rerender(<CategoryBar segments={SEGMENTS} />);
    expect(marker()).toBeNull();
  });

  it('podpisy progów i końca skali', () => {
    const { container } = render(<CategoryBar segments={SEGMENTS} max={100} />);
    expect(container.textContent).toContain('0 niskie');
    expect(container.textContent).toContain('34 średnie');
    expect(container.textContent).toContain('67 wysokie');
    expect(container.textContent).toContain('100');
  });
});
