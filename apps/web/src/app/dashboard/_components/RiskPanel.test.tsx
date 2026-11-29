import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import RiskPanel, { driverText } from './RiskPanel';
import type { RiskOverview } from '@/lib/dashboard-types';

const risk: RiskOverview = {
  organization: { people: 40, score: 58, level: 'MEDIUM', trainingScore: 40, phishingScore: 70, drivers: [{ code: 'CLICKS', value: 32.5 }] },
  departments: [
    { kind: 'DEPARTMENT', departmentId: 's', name: 'Sprzedaż', people: 12, score: 81, level: 'HIGH', trainingScore: 60, phishingScore: 95, drivers: [{ code: 'SUBMITS', value: 16.7 }] },
    { kind: 'DEPARTMENT', departmentId: 'i', name: 'IT', people: 8, score: 12, level: 'LOW', trainingScore: 10, phishingScore: 13, drivers: [] },
    { kind: 'OTHER', departmentId: null, name: 'Pozostałe działy', people: 6, score: null, level: null, trainingScore: null, phishingScore: null, drivers: [] },
  ],
  recommendations: [{ departmentName: 'Sprzedaż', driver: { code: 'SUBMITS', value: 16.7 } }],
  minDepartmentSize: 5,
  phishingWindowDays: 90,
};

describe('RiskPanel (D-228)', () => {
  it('wynik organizacji z poziomem i składowymi, podpowiedź z odnośnikiem, działy od najbardziej narażonych', () => {
    render(<RiskPanel risk={risk} />);

    expect(screen.getByRole('heading', { name: 'Ryzyko ludzkie' })).toBeInTheDocument();
    expect(screen.getByText('58')).toBeInTheDocument();
    expect(screen.getByText('Średnie ryzyko')).toBeInTheDocument();
    expect(screen.getByText('Phishing (90 dni)').nextSibling).toHaveTextContent('70 / 100');

    expect(screen.getByRole('heading', { name: 'Co zrobić najpierw' })).toBeInTheDocument();
    // Ten sam czynnik w podpowiedzi i w wierszu działu.
    expect(screen.getAllByText(/16,7% wpisało dane na fałszywej stronie/)).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Zobacz wyniki kampanii/ })).toHaveAttribute('href', '/dashboard/phishing/campaigns');

    const departments = within(screen.getByRole('heading', { name: 'Działy od najbardziej narażonych' }).parentElement as HTMLElement).getAllByRole('listitem');
    expect(departments.map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^Sprzedaż12 osób.*81/),
      expect.stringMatching(/^IT8 osób.*Bez wyraźnych słabych punktów.*12/),
      expect.stringMatching(/^Pozostałe działy6 osób.*Za mało danych/),
    ]);
  });

  it('bez danych: komunikat zamiast wyniku i informacja o progu działów', () => {
    render(
      <RiskPanel
        risk={{ ...risk, organization: { people: 3, score: null, level: null, trainingScore: null, phishingScore: null, drivers: [] }, departments: [], recommendations: [] }}
      />,
    );
    expect(screen.getByText(/Za mało danych. Wskaźnik pojawi się/)).toBeInTheDocument();
    expect(screen.getByText(/co najmniej jeden dział będzie miał 5 lub więcej osób/)).toBeInTheDocument();
    expect(screen.queryByText('Co zrobić najpierw')).not.toBeInTheDocument();
  });

  it('driverText: odmiana i przecinek dziesiętny', () => {
    expect(driverText({ code: 'OVERDUE', value: 1 })).toBe('1 zaległe szkolenie');
    expect(driverText({ code: 'OVERDUE', value: 3 })).toBe('3 zaległe szkolenia');
    expect(driverText({ code: 'OVERDUE', value: 12 })).toBe('12 zaległych szkoleń');
    expect(driverText({ code: 'LOW_REPORTING', value: 7.5 })).toBe('tylko 7,5% zgłosiło symulację jako podejrzaną');
  });
});
