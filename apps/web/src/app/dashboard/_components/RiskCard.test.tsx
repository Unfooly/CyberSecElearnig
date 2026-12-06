import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { DEMO_RISK, DEMO_TODAY } from '@/lib/dashboard-demo-data';
import RiskCard from './RiskCard';

// jsdom nie liczy layoutu - ResponsiveContainer nic nie rysuje; asercje po tekście i tabeli dla czytnika.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return { ...actual, ResponsiveContainer: () => null };
});

afterEach(cleanup);

describe('RiskCard (wygląd „fiolet”, D-259)', () => {
  it('wynik, poziom, zmiana z tekstem dla czytnika, pasek poziomów ze znacznikiem jako ozdoba, trend w tabeli', () => {
    render(<RiskCard risk={DEMO_RISK} days={90} today={DEMO_TODAY} />);
    const card = screen.getByRole('region', { name: /Ryzyko ludzkie/ });
    expect(within(card).getByText('Średnie ryzyko')).toBeInTheDocument();
    expect(card.textContent).toContain('46/100');
    // Zmiana od początku okresu: ikona + tekst + pełne zdanie sr-only (nie sam kolor).
    expect(within(card).getByText(/od początku okresu$/, { selector: '.sr-only' })).toBeInTheDocument();
    const bar = card.querySelector('[data-category-bar]');
    expect(bar).toHaveAttribute('aria-hidden', 'true');
    expect(card.querySelector<HTMLElement>('[data-category-bar-marker]')?.style.left).toBe('46%');
    expect(within(card).getByRole('table', { hidden: false })).toHaveTextContent('Wskaźnik ryzyka, średnia miesięczna');
    // Składowe zostają.
    for (const label of ['Szkolenia', 'Phishing', 'Zgłaszanie']) expect(within(card).getByText(label)).toBeInTheDocument();
  });

  it('bez wyniku - zdanie zamiast liczby, bez paska poziomów', () => {
    const risk = { ...DEMO_RISK, organization: { ...DEMO_RISK.organization, score: null, level: null } };
    render(<RiskCard risk={risk} days={90} today={DEMO_TODAY} />);
    expect(screen.getByText(/Za mało danych/)).toBeInTheDocument();
    expect(document.querySelector('[data-category-bar]')).toBeNull();
  });
});
