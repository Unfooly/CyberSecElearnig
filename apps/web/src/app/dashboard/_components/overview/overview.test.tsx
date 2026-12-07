import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { RiskOverview, RiskRow } from '@/lib/dashboard-types';
import { formatDuration } from './overview-format';
import OverviewRiskCard, { riskTrendPoints } from './OverviewRiskCard';
import OverviewDepartments, { sortedDepartments } from './OverviewDepartments';
import WaitingCard, { waitingItems } from './WaitingCard';
import OverviewKpis from './OverviewKpis';
import InfoTip from '../InfoTip';
import { DEMO_LEAGUE, DEMO_REPORTS, DEMO_RISK, DEMO_SUMMARY, DEMO_TODAY } from '@/lib/dashboard-demo-data';
import OverviewModules from './OverviewModules';

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return { ...actual, ResponsiveContainer: () => null };
});

const org = (over: Partial<RiskOverview['organization']> = {}): RiskOverview['organization'] => ({
  people: 44,
  score: 43,
  level: 'MEDIUM',
  trainingScore: 44,
  phishingScore: 42,
  drivers: [],
  completionRate: 68,
  clickRate: 25,
  reportRate: 24,
  ...over,
});

const risk = (over: Partial<RiskOverview> = {}): RiskOverview => ({
  organization: org(),
  departments: [],
  recommendations: [],
  history: [],
  minDepartmentSize: 5,
  phishingWindowDays: 90,
  ...over,
});

const row = (over: Partial<RiskRow>): RiskRow => ({
  kind: 'DEPARTMENT',
  departmentId: 'd',
  name: 'Dział',
  people: 6,
  score: 30,
  level: 'LOW',
  trainingScore: 30,
  phishingScore: 30,
  drivers: [],
  completionRate: 70,
  clickRate: 10,
  reportRate: 20,
  ...over,
});

describe('Przegląd dashboardu', () => {
  it('formatDuration: do 90 min w minutach, powyżej godziny i minuty', () => {
    expect(formatDuration(45)).toEqual({ value: '45', unit: 'min', spoken: '45 min' });
    expect(formatDuration(90)).toEqual({ value: '90', unit: 'min', spoken: '90 min' });
    expect(formatDuration(203)).toEqual({ value: '3 godz. 23', unit: 'min', spoken: '3 godz. 23 min' });
    expect(formatDuration(180)).toEqual({ value: '3 godz.', unit: null, spoken: '3 godz.' });
  });

  it('trend ryzyka dopiero od 2 pełnych miesięcy danych, od pierwszego miesiąca z danymi', () => {
    const day = (d: string, score: number) => ({ day: d, score, trainingScore: score, phishingScore: null });
    // Tylko bieżący miesiąc i jeden pełny - bez trendu.
    expect(riskTrendPoints([day('2026-11-20', 40), day('2026-12-01', 42)], '2026-12-07')).toBeNull();
    const points = riskTrendPoints([day('2026-10-15', 50), day('2026-11-20', 40), day('2026-12-01', 42)], '2026-12-07');
    expect(points?.map((point) => point.month)).toEqual(['2026-10', '2026-11', '2026-12']);
  });

  it('karta ryzyka: ile brakuje do niskiego, składowe z liczbą, wysoka strefa z czerwonym obrysem, strefa niska', () => {
    const { unmount } = render(<OverviewRiskCard risk={risk({ organization: org({ reportRate: 24 }) })} today="2026-12-07" />);
    const card = screen.getByRole('region', { name: 'Ryzyko ludzkie' });
    expect(card).toHaveTextContent('Do niskiego ryzyka brakuje 10 punktów.');
    expect(card).toHaveTextContent('68% ukończyło');
    expect(card).toHaveTextContent('25% klika');
    expect(card).toHaveTextContent('zgłasza 24%');
    // Zgłaszanie 76 - strefa wysoka.
    expect(within(card).getByText('strefa wysokiego ryzyka', { exact: false }).closest('div')).toHaveClass('border-danger');
    unmount();

    render(<OverviewRiskCard risk={risk({ organization: org({ score: 20, level: 'LOW' }) })} today="2026-12-07" />);
    expect(screen.getByRole('region', { name: 'Ryzyko ludzkie' })).toHaveTextContent('Jesteś w strefie niskiego ryzyka.');
  });

  it('„Jak liczymy”: dymek otwiera przycisk, Escape zamyka i oddaje fokus', () => {
    render(<OverviewRiskCard risk={risk()} today="2026-12-07" />);
    const button = screen.getByRole('button', { name: 'Jak liczymy' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    button.focus();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Phishing waży 60%/)).toBeVisible();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(button);
  });

  it('działy od najwyższego ryzyka (bez wyniku na końcu), punkty na osobę z ligi', () => {
    const rows = [row({ name: 'A', score: 20 }), row({ name: 'B', score: null, level: null }), row({ name: 'C', score: 45, level: 'MEDIUM', departmentId: 'c' })];
    expect(sortedDepartments(rows).map((entry) => entry.name)).toEqual(['C', 'A', 'B']);

    render(
      <OverviewDepartments
        risk={risk({ departments: rows })}
        league={{
          quarter: { label: 'Q4', year: 2026, from: '', to: '' },
          enabled: true,
          minDepartmentSize: 5,
          minDepartments: 2,
          departments: [{ departmentId: 'c', name: 'C', people: 6, pointsPerPerson: 250 }],
          totals: { achievements: 0, easterEggs: 0, streaks: null },
        }}
        allHref="/dashboard?widok=dzialy"
      />,
    );
    const table = screen.getByRole('table');
    const first = within(table).getAllByRole('row')[1];
    expect(first).toHaveTextContent('C');
    expect(first).toHaveTextContent('250');
    expect(first).toHaveTextContent('średnie 45');
    expect(screen.getByRole('link', { name: 'Wszystkie działy i osoby' })).toHaveAttribute('href', '/dashboard?widok=dzialy');
  });

  it('„Czeka na Ciebie”: do 2 zgłoszeń do oceny, luka ścieżki zarządu, pusto gdy nic', () => {
    const report = (id: string, status: 'TO_REVIEW' | 'SAFE') => ({ id, subject: id, contentPurged: false, createdAt: '2026-12-05T10:00:00.000Z', status });
    const reports = { total: 4, realThreats: 0, awaitingReview: 3, recent: [report('a', 'TO_REVIEW'), report('b', 'SAFE'), report('c', 'TO_REVIEW'), report('d', 'TO_REVIEW')] };
    const items = waitingItems(reports, { boardPath: null, people: 0, completed: 0 }, 'Europe/Warsaw');
    expect(items.map((item) => item.key)).toEqual(['report-a', 'report-c', 'board-path']);
    expect(waitingItems(reports, { boardPath: { id: 'p', name: 'NIS2' }, people: 0, completed: 0 }, 'Europe/Warsaw').at(-1)?.key).toBe('management');
    expect(waitingItems({ ...reports, recent: [] }, { boardPath: { id: 'p', name: 'NIS2' }, people: 3, completed: 1 }, 'Europe/Warsaw')).toEqual([]);
  });

  it('„Czeka na Ciebie”: do oceny tylko starsze zgłoszenia (spoza 4 najnowszych) - liczba z linkiem, bez „Nic nie czeka” i „Jeszcze”', () => {
    const safe = (id: string) => ({ id, subject: id, contentPurged: false, createdAt: '2026-12-05T10:00:00.000Z', status: 'SAFE' as const });
    render(
      <WaitingCard
        reports={{ total: 6, realThreats: 0, awaitingReview: 2, recent: [safe('a'), safe('b'), safe('c'), safe('d')] }}
        management={{ boardPath: { id: 'p', name: 'NIS2' }, people: 3, completed: 1 }}
        timezone="Europe/Warsaw"
        reportsHref="/dashboard?widok=zgloszenia"
      />,
    );
    const card = screen.getByRole('region', { name: 'Czeka na Ciebie' });
    expect(card).not.toHaveTextContent('Nic nie czeka');
    expect(card).not.toHaveTextContent('Jeszcze');
    expect(within(card).getByRole('link', { name: '2 zgłoszenia czekają na ocenę' })).toHaveAttribute('href', '/dashboard?widok=zgloszenia');
  });

  it('„Czeka na Ciebie”: zgłoszenie z usuniętą treścią ma czytelną nazwę przycisku', () => {
    const items = waitingItems(
      { total: 1, realThreats: 0, awaitingReview: 1, recent: [{ id: 'x', subject: null, contentPurged: true, createdAt: '2026-12-05T10:00:00.000Z', status: 'TO_REVIEW' }] },
      null,
      'Europe/Warsaw',
    );
    expect(items[0].action.name).toMatch(/^Oceń zgłoszenie \(.+\)$/);
  });

  it('InfoTip: klik poza dymkiem i wyjście fokusem zamykają', () => {
    render(
      <>
        <InfoTip label="Jak liczymy">Opis</InfoTip>
        <button type="button">Inny</button>
      </>,
    );
    const button = screen.getByRole('button', { name: 'Jak liczymy' });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.pointerDown(document.body);
    expect(button).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(button);
    fireEvent.blur(button, { relatedTarget: screen.getByRole('button', { name: 'Inny' }) });
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('kafelki: osoby z zaległym szkoleniem „X z Y” i liczba zaległych, hasło wpisało, czas w godzinach', () => {
    const summary = {
      ...DEMO_SUMMARY,
      kpis: { ...DEMO_SUMMARY.kpis, medianReportMinutes: { value: 203, previous: null, series: [] } },
    };
    render(<OverviewKpis summary={summary} />);
    const overdue = screen.getByRole('group', { name: 'Osoby z zaległym szkoleniem obowiązkowym' });
    expect(overdue).toHaveTextContent(`4z ${DEMO_SUMMARY.people}`);
    expect(overdue).toHaveTextContent('5 zaległych szkoleń, najstarsze 12 dni');
    expect(screen.getByRole('group', { name: 'Kliknięcia w symulacji' })).toHaveTextContent('hasło wpisało 4,1%');
    const time = screen.getByRole('group', { name: 'Czas do pierwszego zgłoszenia' });
    expect(time).toHaveTextContent('3 godz. 23 min');
    // Bez poprzedniej wartości nie ma zmiany ani „brak porównania”.
    expect(time).not.toHaveTextContent('porówn');
  });

  it('kafelki: starsze API bez overdue.mandatory - kafelek osób pokazuje tekst zastępczy', () => {
    const { mandatory: _mandatory, ...overdueWithoutMandatory } = DEMO_SUMMARY.kpis.overdue;
    render(<OverviewKpis summary={{ ...DEMO_SUMMARY, kpis: { ...DEMO_SUMMARY.kpis, overdue: overdueWithoutMandatory } }} />);
    expect(screen.getByRole('group', { name: 'Osoby z zaległym szkoleniem obowiązkowym' })).toHaveTextContent('Pojawi się po ustawieniu terminów szkoleń.');
  });

  it('„Czeka na Ciebie”: najdłużej czekające niezależnie od okresu (toReviewNow), licznik z toReviewNow', () => {
    const waiting = (id: string, createdAt: string) => ({ id, subject: id, contentPurged: false, createdAt, status: 'TO_REVIEW' as const });
    render(
      <WaitingCard
        reports={{
          total: 0,
          realThreats: 0,
          awaitingReview: 0,
          recent: [],
          toReviewNow: { count: 3, oldest: [waiting('stare', '2026-09-01T10:00:00.000Z'), waiting('nowsze', '2026-10-01T10:00:00.000Z')] },
        }}
        management={null}
        timezone="Europe/Warsaw"
        reportsHref="/dashboard?widok=zgloszenia"
      />,
    );
    const card = screen.getByRole('region', { name: 'Czeka na Ciebie' });
    expect(within(card).getAllByRole('link', { name: /^Oceń/ }).map((link) => link.getAttribute('href'))).toEqual(['/reports/stare', '/reports/nowsze']);
    expect(within(card).getByRole('link', { name: 'Jeszcze 1 zgłoszenie do oceny' })).toBeInTheDocument();
  });

  it('ryzyko bez wyniku: zdanie zamiast liczby i paska stref, bez trendu', () => {
    render(<OverviewRiskCard risk={risk({ organization: org({ score: null, level: null }) })} today="2026-12-07" />);
    const card = screen.getByRole('region', { name: /Ryzyko ludzkie/ });
    expect(card).toHaveTextContent('Wskaźnik pojawi się po przypisaniu szkoleń obowiązkowych albo po pierwszej kampanii phishingowej.');
    expect(card.querySelector('[data-category-bar]')).toBeNull();
    expect(card.querySelector('[data-sparkline]')).toBeNull();
  });

  it('ryzyko z trendem (dane demo): mały wykres i tabela miesięcy dla czytnika', () => {
    render(<OverviewRiskCard risk={DEMO_RISK} today={DEMO_TODAY} />);
    expect(document.querySelector('[data-sparkline="Trend wskaźnika ryzyka"]')).not.toBeNull();
    const table = screen.getByRole('table', { name: 'Wskaźnik ryzyka, średnia miesięczna' });
    expect(table.closest('table')).toHaveClass('sr-only');
    expect(within(table).getAllByRole('row').length).toBeGreaterThanOrEqual(2);
    expect(table).toHaveTextContent(/\d+ na 100/);
  });

  it('działy i moduły bez adresu (podgląd na stronie głównej) - bez linku', () => {
    render(
      <>
        <OverviewDepartments risk={DEMO_RISK} league={DEMO_LEAGUE} />
        <OverviewModules modules={DEMO_SUMMARY.modules} />
      </>,
    );
    expect(screen.getByRole('region', { name: 'Działy' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Moduły' })).toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('„Czeka na Ciebie” w podglądzie na stronie głównej: te same pozycje, bez żadnego linku', () => {
    render(<WaitingCard reports={{ ...DEMO_REPORTS, toReviewNow: { ...DEMO_REPORTS.toReviewNow!, count: 5 } }} management={null} timezone="Europe/Warsaw" preview />);
    const card = screen.getByRole('region', { name: 'Czeka na Ciebie' });
    expect(within(card).getAllByText('Oceń')).toHaveLength(2);
    expect(within(card).queryAllByRole('link')).toHaveLength(0);
  });
});
