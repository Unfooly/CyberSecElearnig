import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DEMO_RISK, DEMO_TODAY } from '@/lib/dashboard-demo-data';
import RiskCard, { RiskProgressCard } from './RiskCard';

// jsdom nie liczy layoutu - ResponsiveContainer nic nie rysuje; asercje po tekście i opisach dla czytnika.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return { ...actual, ResponsiveContainer: () => null };
});

afterEach(cleanup);

const entry = (day: string, score: number) => ({ day, score, trainingScore: null, phishingScore: null });

describe('RiskCard (makieta „dashboard-pelny”, D-299)', () => {
  it('wynik /100 i poziom w zegarze (ozdoba), pasma i składowe w kolorach poziomu; bez zmiany względem okresu', () => {
    render(<RiskCard risk={DEMO_RISK} today={DEMO_TODAY} />);
    const card = screen.getByRole('region', { name: 'Ryzyko ludzkie' });
    expect(within(card).getByText('Średnie ryzyko')).toHaveClass('text-warning-ink');
    expect(card.textContent).toContain('46/100');
    // Zegar (D-299): rysunek ukryty dla czytnika (wynik i poziom są tekstem), pasma 0-34 / 34-67 / 67-100 w kolorach ocen, kółko na wyniku.
    const gauge = card.querySelector('svg[data-gauge]');
    expect(gauge).toHaveAttribute('aria-hidden', 'true');
    expect(Array.from(gauge!.querySelectorAll('path[data-tone]')).map((path) => path.getAttribute('data-tone'))).toEqual(['good', 'warn', 'bad']);
    expect(gauge!.querySelector('[data-knob]')).not.toBeNull();
    // Składowe: Szkolenia 32 (niskie - zieleń), Phishing 54, Zgłaszanie = 100 - 38 = 62 (średnie - pomarańcz).
    expect(card).toHaveTextContent(/Szkolenia\s*32/);
    expect(card).toHaveTextContent(/Phishing\s*54/);
    expect(card).toHaveTextContent(/Zgłaszanie\s*62/);
    expect(Array.from(card.querySelectorAll('span[data-tone]')).map((bar) => bar.getAttribute('data-tone'))).toEqual(['good', 'warn', 'warn']);
    // Zmiana od początku okresu i 12-miesięczny wykres usunięte (makieta).
    expect(within(card).queryByText(/od początku okresu/)).toBeNull();
    expect(within(card).queryByRole('table')).toBeNull();
  });

  it('trend: dwa ostatnie miesiące (wynik na koniec miesiąca), bieżący = wynik z zegara (D-305), pełne zdanie dla czytnika', () => {
    // API dokłada dzisiejszy punkt z bieżącego wyniku (risk.service) - tu 2026-12-15 = 46, jak w zegarze DEMO_RISK.
    const risk = {
      ...DEMO_RISK,
      history: [entry('2026-09-10', 90), entry('2026-11-05', 80), entry('2026-11-20', 86), entry('2026-12-02', 70), entry('2026-12-15', DEMO_RISK.organization.score!)],
    };
    render(<RiskCard risk={risk} today="2026-12-15" />);
    const card = screen.getByRole('region', { name: 'Ryzyko ludzkie' });
    expect(within(card).getByText('lis 86, gru 46')).toBeInTheDocument();
    expect(card).not.toHaveTextContent('wrz 90');
    const sentence = within(card).getByText(/^Trend, wynik na koniec miesiąca:/);
    expect(sentence).toHaveClass('sr-only');
    expect(sentence).toHaveTextContent('Trend, wynik na koniec miesiąca: lis 2026 86 na 100, gru 2026 46 na 100.');
    expect(card.textContent).toContain('46/100');
  });

  it('bez wyniku na dziś bieżący miesiąc nie bierze starszego zapisu (zegar „Za mało danych” obok „gru 70”)', () => {
    const risk = {
      ...DEMO_RISK,
      organization: { ...DEMO_RISK.organization, score: null },
      history: [entry('2026-11-20', 86), entry('2026-12-02', 70), { day: '2026-12-15', score: null, trainingScore: null, phishingScore: null }],
    };
    render(<RiskCard risk={risk} today="2026-12-15" />);
    const card = screen.getByRole('region', { name: 'Ryzyko ludzkie' });
    expect(within(card).getByText('lis 86')).toBeInTheDocument();
    expect(card).not.toHaveTextContent('gru 70');
  });

  it('trend bez historii - kreska i „Trend: brak danych.” dla czytnika; składowa bez danych - „brak danych”', () => {
    const risk = { ...DEMO_RISK, history: [], organization: { ...DEMO_RISK.organization, phishingScore: null, reportRate: null } };
    render(<RiskCard risk={risk} today={DEMO_TODAY} />);
    const card = screen.getByRole('region', { name: 'Ryzyko ludzkie' });
    expect(within(card).getByText('Trend: brak danych.')).toHaveClass('sr-only');
    expect(within(card).getAllByText('brak danych')).toHaveLength(2);
    expect(card).toHaveTextContent(/Phishing\s*brak danych\s*–/);
  });

  it('„Jak liczymy?” - rozwijane szczegóły w nagłówku z wagami i progiem działów', () => {
    render(<RiskCard risk={DEMO_RISK} today={DEMO_TODAY} />);
    const summary = screen.getByText('Jak liczymy?');
    expect(summary.tagName).toBe('SUMMARY');
    const details = summary.closest('details')!;
    expect(details).not.toHaveAttribute('open');
    fireEvent.click(summary);
    expect(details).toHaveAttribute('open');
    expect(details).toHaveTextContent('Phishing waży 60%, szkolenia 40%.');
    expect(details).toHaveTextContent('ostatnich 90 dni');
    expect(details).toHaveTextContent('Działy mniejsze niż 5 osób pokazujemy razem');
  });

  it('bez wyniku - zdanie zamiast liczby, bez skali poziomów', () => {
    const risk = { ...DEMO_RISK, organization: { ...DEMO_RISK.organization, score: null, level: null } };
    render(<RiskCard risk={risk} today={DEMO_TODAY} />);
    expect(screen.getByText(/Za mało danych/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Ryzyko ludzkie' })).not.toHaveTextContent('/100');
    expect(document.querySelector('u[style]')).toBeNull();
  });

  it('osoby najbardziej narażone: nagłówek, dymek i przycisk „Pokaż osoby” (bez pobierania przed kliknięciem)', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<RiskCard risk={DEMO_RISK} today={DEMO_TODAY} />);
    const people = screen.getByRole('region', { name: 'Osoby najbardziej narażone' });
    expect(within(people).getByRole('heading', { level: 3, name: 'Osoby najbardziej narażone' })).toBeInTheDocument();
    expect(within(people).getByRole('button', { name: 'Pokaż osoby' })).toBeInTheDocument();
    expect(people).not.toHaveTextContent('dzienniku');
    fireEvent.click(within(people).getByRole('button', { name: 'Osoby najbardziej narażone: zasady' }));
    expect(within(people).getByRole('tooltip')).toHaveTextContent('Każdy wgląd zapisuje się w dzienniku.');
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('RiskProgressCard - osoby najbardziej narażone (D-314 PR 7; wgląd w dzienniku D-230/D-279)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const people = { people: [{ userId: 'u1', name: 'Ola Nowa', email: null, departmentName: 'IT', score: 71, level: 'HIGH', drivers: [], simulations: { delivered: 3, clicked: 2, submitted: 1, reported: 0 } }], totalScored: 1 };

  it('bez pobierania przed kliknięciem; jedno pobranie, wynik pod kartą z fokusem na nagłówku; ponowne kliknięcie nie robi drugiego wglądu', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => people });
    vi.stubGlobal('fetch', fetchMock);
    render(<RiskProgressCard risk={DEMO_RISK} today={DEMO_TODAY} trainingChart={null} />);
    const trigger = screen.getByRole('button', { name: 'Osoby najbardziej narażone' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(document.getElementById('risk-people-results')).toBeEmptyDOMElement();

    fireEvent.click(trigger);
    const heading = await screen.findByRole('heading', { level: 3, name: 'Osoby najbardziej narażone' });
    expect(await screen.findByText('Ola Nowa')).toBeInTheDocument();
    expect(document.getElementById('risk-people-results')).toContainElement(heading);
    expect(heading).toHaveFocus();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/dashboard/risk/people');

    // Przycisk zostaje fokusowalny (aria-disabled), ale nie pobiera drugi raz.
    expect(trigger).toHaveAttribute('aria-disabled', 'true');
    expect(trigger).not.toBeDisabled();
    fireEvent.click(trigger);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('wyłączone wyniki osobowe (403) - stan z linkiem do ustawień; przycisk można kliknąć ponownie', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ code: 'PERSONAL_RESULTS_DISABLED' }) }));
    render(<RiskProgressCard risk={DEMO_RISK} today={DEMO_TODAY} trainingChart={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Osoby najbardziej narażone' }));
    expect(await screen.findByRole('link', { name: 'Włącz je w ustawieniach' })).toHaveAttribute('href', '/dashboard/settings?sekcja=prywatnosc');
    expect(screen.getByRole('button', { name: 'Osoby najbardziej narażone' })).not.toHaveAttribute('aria-disabled');
  });
});
