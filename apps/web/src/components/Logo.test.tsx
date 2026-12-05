import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import Logo from './Logo';

describe('Logo', () => {
  it('ma dostępną nazwę "Unfooly" i domyślnie 26 px wysokości', () => {
    render(<Logo />);
    expect(screen.getByRole('img', { name: 'Unfooly' })).toHaveStyle({ height: '26px' });
  });

  it('kropka jest w kolorze akcentu marki (#8B5CF6, D-257) w wariantach dark, white i theme', () => {
    const { container, rerender } = render(<Logo variant="dark" />);
    expect(container.querySelector('circle[fill="#8B5CF6"]')).not.toBeNull();
    rerender(<Logo variant="white" />);
    expect(container.querySelector('circle[fill="#8B5CF6"]')).not.toBeNull();
    rerender(<Logo variant="theme" />);
    expect(container.querySelector('circle[fill="#8B5CF6"]')).not.toBeNull();
    expect(container.querySelector('[fill="#6C5CE7"]')).toBeNull();
  });

  it('wariant mono dziedziczy kolor przez currentColor (bez fioletu)', () => {
    const { container } = render(<Logo variant="mono" />);
    expect(container.querySelector('[fill="#8B5CF6"]')).toBeNull();
    expect(container.querySelector('circle[fill="currentColor"]')).not.toBeNull();
  });
});
