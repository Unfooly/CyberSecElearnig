import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DidYouKnowCard, { FACTS } from './DidYouKnowCard';

describe('DidYouKnowCard - „Czy wiesz, że...?” (D-340)', () => {
  it('pierwsza ciekawostka i licznik; „Następna ciekawostka” przewija w kółko', () => {
    render(<DidYouKnowCard />);

    expect(screen.getByRole('region', { name: 'Czy wiesz, że...?' })).toBeInTheDocument();
    expect(screen.getByText(FACTS[0])).toBeInTheDocument();
    expect(screen.getByText(`1 / ${FACTS.length}`, { exact: false })).toBeInTheDocument();

    const next = screen.getByRole('button', { name: 'Następna ciekawostka' });
    fireEvent.click(next);
    expect(screen.getByText(FACTS[1])).toBeInTheDocument();
    expect(screen.getByText(`2 / ${FACTS.length}`, { exact: false })).toBeInTheDocument();

    for (let step = 1; step < FACTS.length; step += 1) fireEvent.click(next);
    // Po ostatniej - znów pierwsza.
    expect(screen.getByText(FACTS[0])).toBeInTheDocument();
  });

  it('nowa ciekawostka ogłaszana czytnikowi (aria-live); bez dawnych liczb bez źródła', () => {
    render(<DidYouKnowCard />);
    expect(screen.getByText(FACTS[0])).toHaveAttribute('aria-live', 'polite');
    expect(FACTS.join(' ')).not.toMatch(/39 sekund|7,7 miliona/);
  });
});
