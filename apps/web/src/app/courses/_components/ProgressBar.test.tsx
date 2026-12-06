import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ProgressBar, { blocksCaption } from './ProgressBar';

describe('ProgressBar', () => {
  it('nie renderuje niczego, gdy totalBlocks=0 (nie da się wyliczyć procentu)', () => {
    const { container } = render(<ProgressBar currentBlockIndex={0} totalBlocks={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('wylicza procent z currentBlockIndex/totalBlocks i pokazuje liczbę bloków', () => {
    render(<ProgressBar currentBlockIndex={2} totalBlocks={4} />);

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByText('2 / 4 bloków')).toBeInTheDocument();
  });

  it('caption={false} - sam pasek bez podpisu (karta modułu pokazuje podpis w wierszu wyżej, D-260); thick - 8 px', () => {
    const { container } = render(<ProgressBar currentBlockIndex={1} totalBlocks={4} caption={false} thick />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
    expect(screen.getByRole('progressbar')).toHaveClass('h-2');
    expect(container.querySelector('p')).toBeNull();
    expect(blocksCaption(1, 4)).toBe('1 / 4 bloków');
  });

  it('nie przekracza 100%, gdy currentBlockIndex >= totalBlocks', () => {
    render(<ProgressBar currentBlockIndex={5} totalBlocks={4} />);

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });
});
