import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import type { RiskOverview } from '@/lib/dashboard-types';
import TrainingOverdueCard from './TrainingOverdueCard';
import RiskTrendCard from './RiskTrendCard';
import RecentCampaignsCard from './RecentCampaignsCard';
import ActiveTabIntoView from './ActiveTabIntoView';
import { countWithData, fromFirstData, lastWithData } from './chart-range';
import { isUniform } from './ComplianceCard';
import type { DashboardCompliance } from '@/lib/dashboard-standing-types';

// Zakładki dashboardu, część 4 (D-281): zaległości w Szkoleniach, trend od pierwszego miesiąca z danymi, skrót kampanii, przewijanie zakładek.

// Testy przewijania nadpisują wymiary i metody przewijania na HTMLElement.prototype - przywracamy je po każdym teście.
const PATCHED = ['scrollWidth', 'clientWidth', 'offsetLeft', 'offsetWidth', 'scrollTo', 'scrollIntoView'] as const;
const original = new Map(PATCHED.map((key) => [key, Object.getOwnPropertyDescriptor(HTMLElement.prototype, key)]));

afterEach(() => {
  cleanup();
  window.location.hash = '';
  for (const key of PATCHED) {
    const descriptor = original.get(key);
    if (descriptor) Object.defineProperty(HTMLElement.prototype, key, descriptor);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[key];
  }
  vi.restoreAllMocks();
});

const overdue = (mandatory?: { count: number; people: number; oldestDays: number | null }): DashboardSummary['kpis']['overdue'] => ({
  value: 7,
  previous: 5,
  series: [],
  oldestDays: 40,
  ...(mandatory ? { mandatory } : {}),
});

describe('Zaległości (zakładka Szkolenia)', () => {
  it('rozróżnia „osoby z zaległym szkoleniem” i „zaległe szkolenia”; najstarsze w dniach; link do listy osób', () => {
    render(<TrainingOverdueCard overdue={overdue({ count: 12, people: 4, oldestDays: 1 })} listHref="/dashboard?widok=dzialy#status-pracownikow" />);
    const card = screen.getByRole('region', { name: 'Zaległości' });
    expect(card).toHaveTextContent(/Osoby z zaległym szkoleniem\s*4/);
    expect(card).toHaveTextContent(/Zaległe szkolenia\s*12/);
    expect(card).toHaveTextContent(/Najstarsze po terminie\s*1 dzień/);
    expect(within(card).getByRole('link', { name: 'Zobacz osoby →' })).toHaveAttribute('href', '/dashboard?widok=dzialy#status-pracownikow');
    fireEvent.click(within(card).getByRole('button', { name: 'Jak liczymy zaległości' }));
    expect(within(card).getByText(/Osobę z kilkoma zaległymi szkoleniami liczymy raz/)).toBeVisible();
  });

  it('nikt nie ma zaległości - zdanie, bez linku; błąd API - komunikat', () => {
    render(<TrainingOverdueCard overdue={overdue({ count: 0, people: 0, oldestDays: null })} listHref="/x" />);
    expect(screen.getByText('Nikt nie ma zaległego szkolenia obowiązkowego.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Zobacz osoby →' })).toBeNull();
    cleanup();
    render(<TrainingOverdueCard overdue={null} listHref="/x" />);
    expect(screen.getByText(/Nie udało się wczytać zaległości/)).toBeInTheDocument();
  });
});

describe('Wykresy w czasie - zakres od pierwszego miesiąca z danymi', () => {
  const has = (point: { v: number | null }) => point.v !== null;
  it('ucina początek bez danych, zostawia dziury w środku; liczy punkty i ostatni z danymi', () => {
    const points = [{ v: null }, { v: null }, { v: 3 }, { v: null }, { v: 5 }, { v: null }];
    expect(fromFirstData(points, has)).toEqual([{ v: 3 }, { v: null }, { v: 5 }, { v: null }]);
    expect(countWithData(points, has)).toBe(2);
    expect(lastWithData(points, has)).toEqual({ v: 5 });
    expect(fromFirstData([{ v: null }], has)).toEqual([]);
    expect(lastWithData([{ v: null }], has)).toBeNull();
  });

  const riskWith = (history: RiskOverview['history']): RiskOverview => ({
    organization: { people: 4, score: 40, level: 'MEDIUM', trainingScore: 40, phishingScore: null, drivers: [] },
    departments: [],
    recommendations: [],
    history,
    minDepartmentSize: 5,
    phishingWindowDays: 90,
  });

  it('trend ryzyka: jeden miesiąc z wynikiem - zdanie zamiast wykresu', () => {
    render(<RiskTrendCard risk={riskWith([{ day: '2026-11-30', score: 44, trainingScore: 44, phishingScore: null }])} days={90} today="2026-12-01" />);
    expect(document.querySelector('[data-single-point]')).toHaveTextContent('Wykres pojawi się, gdy wskaźnik będzie z co najmniej dwóch miesięcy.');
    expect(screen.queryByRole('figure')).toBeNull();
  });
});

describe('Ostatnie kampanie (zakładka Symulacje)', () => {
  it('brak kampanii - zdanie (bez drugiego „Zaplanuj” - jest w kalendarzu); błąd - komunikat', () => {
    render(<RecentCampaignsCard campaigns={[]} timezone="Europe/Warsaw" />);
    expect(screen.getByText('Nie ma jeszcze żadnej kampanii.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Zaplanuj/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Wszystkie kampanie →' })).toHaveAttribute('href', '/dashboard/phishing/campaigns');
    cleanup();
    render(<RecentCampaignsCard campaigns={null} timezone="Europe/Warsaw" />);
    expect(screen.getByText(/Nie udało się wczytać kampanii/)).toBeInTheDocument();
  });
});

describe('Aktywna zakładka w widoku (B-215)', () => {
  function renderNav(hash = '') {
    window.location.hash = hash;
    render(
      <nav id="tabs-test">
        <a href="#a">A</a>
        <a href="#b" aria-current="page">
          B
        </a>
        <ActiveTabIntoView navId="tabs-test" active="b" />
      </nav>,
    );
    const nav = document.getElementById('tabs-test') as HTMLElement;
    const current = nav.querySelector('[aria-current="page"]') as HTMLElement;
    return { nav, current };
  }

  it('pasek szerszy niż ekran: przewija sam pasek do aktywnej pigułki, nie stronę, gdy pasek jest widoczny', () => {
    const scrollTo = vi.fn();
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get: () => 600 });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 300 });
    Object.defineProperty(HTMLElement.prototype, 'offsetLeft', { configurable: true, get: () => 400 });
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 100 });
    HTMLElement.prototype.scrollTo = scrollTo;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    renderNav();
    // 400 - (300 - 100) / 2 = 300: aktywna pigułka na środku paska.
    expect(scrollTo).toHaveBeenCalledWith({ left: 300 });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('pasek nad ekranem: przewija stronę do zakładek, chyba że adres ma kotwicę (wtedy przewija FocusOnHash)', () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: -200 } as DOMRect);
    renderNav();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    cleanup();
    scrollIntoView.mockClear();
    renderNav('#status-pracownikow');
    expect(scrollIntoView).not.toHaveBeenCalled();
    rect.mockRestore();
  });

  it('zmiana samego okresu (ta sama zakładka) nie przewija strony ponownie', () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: -200 } as DOMRect);
    const view = (key: string) => (
      <nav id="tabs-test" data-key={key}>
        <a href="#b" aria-current="page">
          B
        </a>
        <ActiveTabIntoView navId="tabs-test" active="b" />
      </nav>
    );
    const { rerender } = render(view('30'));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    rerender(view('90'));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });
});

describe('Dowody - jeden pasek tylko przy wyniku równym pasekowi organizacji', () => {
  const compliance = (rate: number | null, normRates: (number | null)[]) =>
    ({ rate, norms: normRates.map((normRate, index) => ({ code: ['NIS2', 'RODO', 'ISO27001'][index], rate: normRate })) }) as unknown as DashboardCompliance;
  it('normy równe sobie i paskowi - tak; równe sobie, ale inne niż pasek - nie; brak norm - nie', () => {
    expect(isUniform(compliance(77, [77, 77, 77]))).toBe(true);
    expect(isUniform(compliance(77, [70, 70, 70]))).toBe(false);
    expect(isUniform(compliance(77, [77, 70, 77]))).toBe(false);
    expect(isUniform(compliance(null, []))).toBe(false);
  });
});
