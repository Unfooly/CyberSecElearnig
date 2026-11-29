import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import RiskTrend, { trendSummary } from './RiskTrend';

const point = (day: string, score: number | null) => ({ day, score, trainingScore: score, phishingScore: null });

describe('RiskTrend (D-229)', () => {
  it('za mało punktów z wynikiem: informacja zamiast wykresu', () => {
    render(<RiskTrend points={[point('2026-11-28', null), point('2026-11-29', 40)]} />);
    expect(screen.getByText(/Trend pojawi się po kilku dniach/)).toBeInTheDocument();
  });

  it('opis zmiany od pierwszego dnia z wynikiem: spadek to poprawa, wzrost to pogorszenie', () => {
    expect(trendSummary([point('2026-11-01', 60), point('2026-11-15', null), point('2026-11-29', 48)])).toBe('Spadek o 12 pkt od 01.11.2026 - jest lepiej.');
    expect(trendSummary([point('2026-11-01', 30), point('2026-11-29', 35)])).toBe('Wzrost o 5 pkt od 01.11.2026 - jest gorzej.');
    expect(trendSummary([point('2026-11-01', 30), point('2026-11-29', 30)])).toBe('Bez zmian od 01.11.2026.');
  });
});
