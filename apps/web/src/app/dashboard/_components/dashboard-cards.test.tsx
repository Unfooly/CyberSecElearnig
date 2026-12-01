import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { RiskOverview, RiskRow } from '@/lib/dashboard-types';
import DepartmentsRiskTable from './DepartmentsRiskTable';
import Recommendations, { recommendationCopy } from './Recommendations';
import ModulesCard from './ModulesCard';
import { PhishingTrendChart, phishingAxis, TrainingProgressChart } from './TrendCharts';
import KpiTile from './KpiTile';
import KpiGrid from './KpiGrid';
import { monthlyRisk, scoreAtPeriodStart } from './risk-trend';

// jsdom nie liczy layoutu - ResponsiveContainer nic nie rysuje; asercje po tekstowym odpowiedniku (tabele sr-only) i pustych stanach.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return { ...actual, ResponsiveContainer: () => null };
});

afterEach(cleanup);

const row = (overrides: Partial<RiskRow>): RiskRow => ({
  kind: 'DEPARTMENT',
  departmentId: 'd',
  name: 'Finanse',
  people: 9,
  score: 71,
  level: 'HIGH',
  trainingScore: 40,
  phishingScore: 88,
  drivers: [],
  completionRate: 72,
  clickRate: 22.2,
  reportRate: 31,
  ...overrides,
});

const risk = (departments: RiskRow[]): RiskOverview => ({
  organization: { people: 20, score: 40, level: 'MEDIUM', trainingScore: 40, phishingScore: null, drivers: [] },
  departments,
  recommendations: [],
  history: [],
  minDepartmentSize: 5,
  phishingWindowDays: 90,
});

describe('DepartmentsRiskTable - progi prywatności (D-238)', () => {
  it('phishing poniżej progu (null z API) - „za mało danych”, nigdy liczba; procenty z przecinkiem', () => {
    render(<DepartmentsRiskTable risk={risk([row({}), row({ departmentId: 'z', name: 'Zarząd', people: 5, clickRate: null, reportRate: null, score: null, level: null })])} />);
    const zarzad = screen.getByRole('row', { name: /Zarząd/ });
    expect(within(zarzad).getAllByText('za mało danych')).toHaveLength(3);
    const finanse = screen.getByRole('row', { name: /Finanse/ });
    expect(within(finanse).getByText('22,2%')).toBeInTheDocument();
    expect(within(finanse).getByText(/wysokie · 71/)).toBeInTheDocument();
  });

  it('brak działów od progu - opis, kiedy porównanie się pojawi; tabela przewija się we własnej karcie', () => {
    const { rerender } = render(<DepartmentsRiskTable risk={risk([])} />);
    expect(screen.getByText(/Porównanie działów pojawi się, gdy co najmniej jeden dział będzie miał 5 osób/)).toBeInTheDocument();
    rerender(<DepartmentsRiskTable risk={risk([row({})])} />);
    expect(screen.getByRole('group', { name: /przewiń w bok/ })).toHaveClass('overflow-x-auto');
  });
});

describe('wykresy 12-miesięczne', () => {
  it('postęp szkoleń: tabela dla czytnika z każdym miesiącem; brak danych - opis zamiast pustej siatki', () => {
    const { rerender } = render(<TrainingProgressChart points={[{ month: '2026-10', completionRate: null }, { month: '2026-11', completionRate: 78 }]} />);
    expect(screen.getByText('78%')).toBeInTheDocument();
    expect(screen.getByText('brak danych')).toBeInTheDocument();
    expect(screen.getByText(/cel 90%/)).toBeInTheDocument();
    rerender(<TrainingProgressChart points={[{ month: '2026-11', completionRate: null }]} />);
    expect(screen.getByText('Wykres pojawi się po pierwszym przypisaniu szkolenia obowiązkowego.')).toBeInTheDocument();
  });

  it('phishing: legenda dwóch serii, obie wartości w tabeli; poniżej progu w każdym miesiącu - opis', () => {
    const { rerender } = render(<PhishingTrendChart points={[{ month: '2026-11', clickRate: 12.4, reportRate: 38 }]} />);
    expect(screen.getByRole('list', { name: 'Legenda' })).toHaveTextContent(/Kliknięcia\s*Zgłoszenia/);
    expect(screen.getByText('12,4%')).toBeInTheDocument();
    expect(screen.getByText('38%')).toBeInTheDocument();
    rerender(<PhishingTrendChart points={[{ month: '2026-11', clickRate: null, reportRate: null }]} />);
    expect(screen.getByText(/Wykres pojawi się po kampanii, która dotrze do co najmniej 3 osób/)).toBeInTheDocument();
  });

  it('oś Y phishingu: kreski kończą się dokładnie na szczycie', () => {
    expect(phishingAxis(12)).toEqual({ top: 50, ticks: [0, 10, 20, 30, 40, 50] });
    expect(phishingAxis(64)).toEqual({ top: 80, ticks: [0, 20, 40, 60, 80] });
    expect(phishingAxis(51)).toEqual({ top: 60, ticks: [0, 20, 40, 60] });
    expect(phishingAxis(100)).toEqual({ top: 100, ticks: [0, 20, 40, 60, 80, 100] });
  });
});

describe('KpiTile', () => {
  it('brak wartości - zdanie zamiast zera; zmiana z ikoną i tekstem dla czytnika', () => {
    const { rerender } = render(<KpiTile label="Zgłaszalność" value={null} emptyText="Pojawi się później." />);
    expect(screen.getByText('Pojawi się później.')).toBeInTheDocument();
    rerender(
      <KpiTile
        label="Zgłaszalność"
        value="38"
        unit="%"
        emptyText="-"
        delta={{ text: '11 pp', direction: 'up', improved: true, spoken: 'wzrost o 11 pp względem poprzedniego okresu' }}
        series={[20, 30, 38]}
      />,
    );
    expect(screen.getByText('wzrost o 11 pp względem poprzedniego okresu')).toHaveClass('sr-only');
    expect(document.querySelector('[data-sparkline="Zgłaszalność"]')).not.toBeNull();
  });
});

describe('KpiGrid', () => {
  const kpi = (value: number | null) => ({ value, previous: null, series: [] });
  const kpis = (overdueValue: number, oldestDays: number | null) => ({
    mandatoryCompletion: kpi(80),
    activeUsers: { ...kpi(3), total: 5 },
    overdue: { ...kpi(overdueValue), oldestDays },
    clickRate: { ...kpi(null), submitRate: null },
    reportRate: { ...kpi(null), target: 50 },
    medianReportMinutes: kpi(null),
  });

  it('sekcja z ukrytym nagłówkiem h2, kafelki to grupy nazwane nagłówkiem h3', () => {
    render(<KpiGrid kpis={kpis(0, null)} />);
    expect(screen.getByRole('region', { name: 'Najważniejsze liczby' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Najważniejsze liczby' })).toHaveClass('sr-only');
    expect(screen.getByRole('group', { name: 'Zaległe szkolenia' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Zaległe szkolenia' })).toBeInTheDocument();
    expect(screen.getByText('nic po terminie')).toBeInTheDocument();
  });

  it('zaległe bez znanego terminu (stary status OVERDUE) - „po terminie”, nie „nic po terminie”', () => {
    render(<KpiGrid kpis={kpis(2, null)} />);
    expect(screen.getByText('po terminie')).toBeInTheDocument();
    expect(screen.queryByText('nic po terminie')).not.toBeInTheDocument();
  });
});

describe('Recommendations', () => {
  it('teksty z odmianą i przyciski do istniejących ekranów; brak rekomendacji - zielona pozycja bez przycisku', () => {
    expect(recommendationCopy({ kind: 'REPEAT_CLICKERS', priority: 1, value: 2, detailValue: null }).title).toBe('2 osoby kliknęły w symulację co najmniej dwa razy');
    expect(recommendationCopy({ kind: 'OVERDUE', priority: 2, value: 5, detailValue: 1 }).detail).toContain('1 dzień po terminie');
    expect(recommendationCopy({ kind: 'NO_RECENT_SIMULATION', priority: 2, value: null, detailValue: null }).action?.href).toBe('/dashboard/phishing/campaigns/new');

    const { rerender } = render(<Recommendations items={[{ kind: 'REPEAT_CLICKERS', priority: 1, value: 2, detailValue: null }]} />);
    expect(screen.getByRole('link', { name: 'Przypisz kurs' })).toHaveAttribute('href', '/dashboard/assignments');
    expect(screen.getByText('Priorytet 1:')).toHaveClass('sr-only');
    rerender(<Recommendations items={[{ kind: 'ALL_GOOD', priority: 3, value: null, detailValue: null }]} />);
    expect(screen.getByText('Nic pilnego na dziś')).toBeInTheDocument();
    expect(screen.getByText('Nowe rekomendacje pojawią się tutaj, gdy coś będzie wymagało uwagi.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('brak obowiązkowych przypisań - zachęta z przyciskiem do Przypisań', () => {
    render(<Recommendations items={[{ kind: 'NO_MANDATORY_TRAINING', priority: 2, value: null, detailValue: null }]} />);
    expect(screen.getByText('Nikt nie ma jeszcze przypisanych szkoleń obowiązkowych')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Przypisz szkolenia' })).toHaveAttribute('href', '/dashboard/assignments');
  });

  it('odmiana czasownika przy dniach od ostatniej symulacji; zaległe bez obietnicy automatycznych przypomnień', () => {
    const since = (value: number) => recommendationCopy({ kind: 'NO_RECENT_SIMULATION', priority: 2, value, detailValue: null }).title;
    expect(since(1)).toBe('Od ostatniej symulacji minął 1 dzień');
    expect(since(62)).toBe('Od ostatniej symulacji minęły 62 dni');
    expect(since(65)).toBe('Od ostatniej symulacji minęło 65 dni');
    expect(since(112)).toBe('Od ostatniej symulacji minęło 112 dni');
    expect(recommendationCopy({ kind: 'OVERDUE', priority: 2, value: 1, detailValue: 3 }).detail).not.toMatch(/automatycznie/);
  });
});

describe('ModulesCard', () => {
  it('moduły z ukończeniem i czasem, bez wyników quizów; najtrudniejsze pytanie albo opis, kiedy się pojawi', () => {
    const modules = [{ courseId: 'm', title: 'Na skróty', category: 'X', assigned: 38, completed: 14, completionRate: 37, medianMinutes: 9 }];
    const { rerender } = render(<ModulesCard modules={modules} hardest={{ courseTitle: 'Na skróty', prompt: 'Co teraz?', correctRate: 40 }} />);
    expect(screen.getByText('14 z 38 ukończyło')).toBeInTheDocument();
    expect(screen.getByText('9 min')).toBeInTheDocument();
    expect(screen.queryByText('wynik')).not.toBeInTheDocument();
    expect(screen.getByText(/Wyników quizów nie pokazujemy/)).toBeInTheDocument();
    expect(screen.getByText(/około 40% poprawnych odpowiedzi/)).toBeInTheDocument();
    rerender(<ModulesCard modules={modules} hardest={null} />);
    expect(screen.getByText(/gdy któreś pytanie dostanie co najmniej 5 odpowiedzi/)).toBeInTheDocument();
  });
});

describe('trend ryzyka', () => {
  const history = [
    { day: '2026-09-02', score: 60, trainingScore: null, phishingScore: null },
    { day: '2026-09-20', score: 50, trainingScore: null, phishingScore: null },
    { day: '2026-11-30', score: 46, trainingScore: null, phishingScore: null },
  ];

  it('12 miesięcy kończących się bieżącym, średnia dni z wynikiem, miesiąc bez zapisów = null', () => {
    const months = monthlyRisk(history, '2026-12-01');
    expect(months).toHaveLength(12);
    expect(months[11]).toEqual({ month: '2026-12', score: null });
    expect(months.find((point) => point.month === '2026-09')?.score).toBe(55);
    expect(months.find((point) => point.month === '2026-10')?.score).toBeNull();
  });

  it('wynik na początku okresu - tylko zapis z pierwszych 7 dni okresu', () => {
    expect(scoreAtPeriodStart(history, '2026-12-01', 90)).toBe(60); // start 2026-09-02
    // 30 dni: start 2026-11-01, a najbliższy zapis dopiero 2026-11-30 - to nie jest początek okresu.
    expect(scoreAtPeriodStart(history, '2026-12-01', 30)).toBeNull();
    expect(scoreAtPeriodStart([{ day: '2026-11-07', score: 52, trainingScore: null, phishingScore: null }, ...history], '2026-12-01', 30)).toBe(52);
    expect(scoreAtPeriodStart([{ day: '2026-11-08', score: 52, trainingScore: null, phishingScore: null }], '2026-12-01', 30)).toBeNull();
    expect(scoreAtPeriodStart([], '2026-12-01', 30)).toBeNull();
  });

  it('historia krótsza niż okres (pierwszy zapis po początku okresu) - null', () => {
    expect(scoreAtPeriodStart(history, '2026-12-01', 365)).toBeNull(); // start 2025-12-01, pierwszy zapis 2026-09-02
  });
});
