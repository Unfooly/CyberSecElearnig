import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { RiskOverview, RiskRow } from '@/lib/dashboard-types';
import DepartmentsRiskTable from './DepartmentsRiskTable';
import { saveDifficultyChanges } from './DepartmentDifficultyDialog';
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

const refreshMock = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock, push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refreshMock.mockReset();
});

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
    expect(within(finanse).getByText(/wysokie 71/)).toBeInTheDocument();
  });

  it('od najwyższego ryzyka; punkty na osobę z ligi (D-281) - działy poza ligą „—”, ranking wyłączony - bez kolumny', () => {
    const rows = [row({ departmentId: 'a', name: 'Administracja', score: 30, level: 'MEDIUM' }), row({ departmentId: 'f', name: 'Finanse', score: 71 })];
    const league = {
      quarter: { label: 'Q4', year: 2026, from: '2026-09-30T22:00:00.000Z', to: '2026-12-31T23:00:00.000Z' },
      enabled: true,
      minDepartmentSize: 5,
      minDepartments: 2,
      departments: [{ departmentId: 'f', name: 'Finanse', people: 9, pointsPerPerson: 64 }],
      totals: { achievements: 0, easterEggs: 0, streaks: null },
    };
    const { rerender } = render(<DepartmentsRiskTable risk={risk(rows)} league={league} />);
    const bodyRows = screen.getAllByRole('row').slice(1);
    expect(bodyRows[0]).toHaveTextContent('Finanse');
    expect(bodyRows[1]).toHaveTextContent('Administracja');
    expect(screen.getByRole('columnheader', { name: 'Punkty na osobę' })).toBeInTheDocument();
    expect(within(bodyRows[0]).getByText('64')).toBeInTheDocument();
    expect(within(bodyRows[1]).getByText('brak')).toHaveClass('sr-only');
    rerender(<DepartmentsRiskTable risk={risk(rows)} league={{ ...league, enabled: false, departments: [] }} />);
    expect(screen.queryByRole('columnheader', { name: 'Punkty na osobę' })).not.toBeInTheDocument();
  });

  it('brak działów od progu - opis, kiedy porównanie się pojawi; tabela przewija się we własnej karcie', () => {
    const { rerender } = render(<DepartmentsRiskTable risk={risk([])} />);
    expect(screen.getByText(/Porównanie działów pojawi się, gdy co najmniej jeden dział będzie miał 5 osób/)).toBeInTheDocument();
    rerender(<DepartmentsRiskTable risk={risk([row({})])} />);
    expect(screen.getByRole('group', { name: /przewiń w bok/ })).toHaveClass('overflow-x-auto');
  });
});

describe('DepartmentsRiskTable - trudność symulacji (D-242)', () => {
  it('kolumna między „Zgłoszenia” i „Ryzyko”: miernik (wypełnione segmenty = poziom) z tekstem; wiersze zbiorcze - „—”', () => {
    render(
      <DepartmentsRiskTable
        risk={risk([
          row({ simulationDifficulty: 'HARD' }),
          row({ departmentId: 'it', name: 'IT', simulationDifficulty: 'EASY' }),
          row({ kind: 'OTHER', departmentId: null, name: 'Pozostałe działy', simulationDifficulty: null }),
        ])}
      />,
    );
    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    // Nazwy jak na Przeglądzie (D-281): „Ukończone”, „Klika”, „Zgłasza”.
    expect(headers.slice(0, 5)).toEqual(['Dział', 'Osoby', 'Ukończone', 'Klika', 'Zgłasza']);
    expect(headers.indexOf('Trudność symulacji')).toBe(headers.indexOf('Zgłasza') + 1);
    expect(headers.indexOf('Ryzyko')).toBe(headers.indexOf('Trudność symulacji') + 1);

    const finanse = screen.getByRole('row', { name: /Finanse/ });
    expect(within(finanse).getByText('Trudność symulacji:', { exact: false })).toHaveClass('sr-only');
    expect(finanse).toHaveTextContent('Trudność symulacji: Trudna');
    const filled = (rowElement: HTMLElement) => Array.from(within(rowElement).getByTestId('difficulty-meter').children).map((segment) => segment.getAttribute('data-filled'));
    expect(filled(finanse)).toEqual(['true', 'true', 'true', 'false']);
    expect(filled(screen.getByRole('row', { name: /IT/ }))).toEqual(['true', 'false', 'false', 'false']);
    // Kształt, nie tylko kolor: pusty segment to sam obrys.
    expect(within(finanse).getByTestId('difficulty-meter').lastElementChild).toHaveClass('border');

    const other = screen.getByRole('row', { name: /Pozostałe/ });
    expect(within(other).queryByTestId('difficulty-meter')).toBeNull();
    expect(other).toHaveTextContent('—');
  });

  const departments = [
    { id: 'd1', name: 'Finanse', simulationDifficulty: 'HARD' as const },
    { id: 'd2', name: 'Magazyn', simulationDifficulty: 'MEDIUM' as const },
  ];

  it('„Ustaw trudność symulacji”: okno z WSZYSTKIMI działami z API (także spoza tabeli), Escape zamyka i oddaje fokus', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => departments });
    vi.stubGlobal('fetch', fetchMock);
    render(<DepartmentsRiskTable risk={risk([row({ simulationDifficulty: 'HARD' })])} />);
    const button = screen.getByRole('button', { name: 'Ustaw trudność symulacji' });
    button.focus();
    fireEvent.click(button);

    const dialog = await screen.findByRole('dialog', { name: 'Trudność symulacji' });
    expect(fetchMock).toHaveBeenCalledWith('/api/users/departments', expect.anything());
    expect(await within(dialog).findByLabelText('Magazyn')).toHaveValue('MEDIUM');
    expect(within(dialog).getByLabelText('Finanse')).toHaveValue('HARD');
    expect(dialog).toHaveTextContent('Nie zmienia istniejących kampanii');

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button).toHaveFocus();
  });

  it('zapis wysyła tylko zmienione działy przez BFF i odświeża stronę; błąd API zostaje w oknie', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit): Promise<unknown> => {
      if (init?.method === 'PUT') return { ok: true, status: 200, json: async () => [] };
      return { ok: true, json: async () => departments };
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<DepartmentsRiskTable risk={risk([])} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ustaw trudność symulacji' }));
    fireEvent.change(await screen.findByLabelText('Magazyn'), { target: { value: 'VERY_HARD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[0]).toBe('/api/users/departments/simulation-difficulty');
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ items: [{ departmentId: 'd2', difficulty: 'VERY_HARD' }] });
    expect(screen.queryByRole('dialog')).toBeNull();

    fetchMock.mockImplementation(async (_url: string, init?: RequestInit): Promise<unknown> =>
      init?.method === 'PUT' ? { ok: false, status: 404, json: async () => ({ message: 'Nie znaleziono działu.' }) } : { ok: true, json: async () => departments },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ustaw trudność symulacji' }));
    fireEvent.change(await screen.findByLabelText('Finanse'), { target: { value: 'EASY' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/usunięty/);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('429 - „Za dużo zmian naraz”; okno opisane tekstem pomocy, wczytywanie jako status', async () => {
    let resolveList: (value: unknown) => void = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit): Promise<unknown> =>
        init?.method === 'PUT'
          ? { ok: false, status: 429, json: async () => ({ message: 'ThrottlerException: Too Many Requests' }) }
          : new Promise((resolve) => {
              resolveList = resolve;
            }),
      ),
    );
    render(<DepartmentsRiskTable risk={risk([])} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ustaw trudność symulacji' }));
    const dialog = screen.getByRole('dialog', { name: 'Trudność symulacji' });
    expect(dialog).toHaveAccessibleDescription(/etykieta, która podpowiada wybór szablonu/);
    expect(within(dialog).getByRole('status')).toHaveTextContent('Wczytywanie działów…');
    resolveList({ ok: true, json: async () => departments });

    fireEvent.change(await screen.findByLabelText('Finanse'), { target: { value: 'EASY' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Za dużo zmian naraz - spróbuj za minutę.');
    expect(alert).not.toHaveTextContent(/Throttler|Część zmian/);
  });

  it('zapis porcjami: błąd dalszej porcji mówi, że część zmian mogła zostać zapisana', async () => {
    // Funkcja zapisu wprost (render 201 list wyboru i 201 zmian w jsdom trwałby minuty).
    const changed = Array.from({ length: 201 }, (_, i) => ({ departmentId: `d${i}`, difficulty: 'HARD' as const }));
    // Ile kolejnych żądań się uda, zanim API odpowie błędem 500.
    let okLeft = 1;
    const fetchMock = vi.fn(async (): Promise<unknown> => {
      okLeft -= 1;
      return okLeft >= 0 ? { ok: true, status: 200, json: async () => [] } : { ok: false, status: 500, json: async () => ({ message: 'boom' }) };
    });
    vi.stubGlobal('fetch', fetchMock);

    const failure = await saveDifficultyChanges(changed);
    expect(failure).toBe('Nie udało się zapisać trudności. Spróbuj ponownie. Część zmian mogła zostać zapisana - odśwież stronę.');
    const sizes = fetchMock.mock.calls.map((call) => JSON.parse(String((call as unknown as [string, RequestInit])[1].body)).items.length);
    expect(sizes).toEqual([200, 1]);

    // Błąd pierwszej porcji - bez dopisku; wszystko zapisane - null.
    okLeft = 0;
    expect(await saveDifficultyChanges(changed.slice(0, 3))).toBe('Nie udało się zapisać trudności. Spróbuj ponownie.');
    okLeft = 2;
    expect(await saveDifficultyChanges(changed)).toBeNull();
  });
});

describe('wykresy w czasie (oś od pierwszego miesiąca z danymi, D-281)', () => {
  it('postęp szkoleń: oś od pierwszego miesiąca z danymi, dziura w środku zostaje; tabela dla czytnika; brak danych - opis', () => {
    const { rerender } = render(
      <TrainingProgressChart
        points={[
          { month: '2026-08', completionRate: null },
          { month: '2026-09', completionRate: 60 },
          { month: '2026-10', completionRate: null },
          { month: '2026-11', completionRate: 78 },
        ]}
      />,
    );
    expect(screen.getByText('78%')).toBeInTheDocument();
    // Sierpień (przed pierwszym miesiącem z danymi) znika z tabeli, październik (dziura w środku) zostaje.
    const table = document.querySelector('table.sr-only') as HTMLElement;
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByText('brak danych')).toBeInTheDocument();
    expect(screen.getByText(/cel 90%/)).toBeInTheDocument();
    rerender(<TrainingProgressChart points={[{ month: '2026-11', completionRate: null }]} />);
    expect(screen.getByText('Wykres pojawi się po pierwszym przypisaniu szkolenia obowiązkowego.')).toBeInTheDocument();
  });

  it('postęp szkoleń: jeden miesiąc z danymi - liczba i zdanie zamiast wykresu', () => {
    render(<TrainingProgressChart points={[{ month: '2026-10', completionRate: null }, { month: '2026-11', completionRate: 78 }]} />);
    const single = document.querySelector('[data-single-point]') as HTMLElement;
    expect(single).toHaveTextContent('78%');
    expect(single).toHaveTextContent('Wykres pojawi się, gdy dane będą z co najmniej dwóch miesięcy.');
    expect(document.querySelector('table.sr-only')).toBeNull();
  });

  it('phishing: legenda dwóch serii, obie wartości w tabeli; poniżej progu w każdym miesiącu - opis', () => {
    const { rerender } = render(
      <PhishingTrendChart
        points={[
          { month: '2026-10', clickRate: 20, reportRate: 25 },
          { month: '2026-11', clickRate: 12.4, reportRate: 38 },
        ]}
      />,
    );
    expect(screen.getByRole('list', { name: 'Legenda' })).toHaveTextContent(/Kliknięcia\s*Zgłoszenia/);
    expect(screen.getByText('12,4%')).toBeInTheDocument();
    expect(screen.getByText('38%')).toBeInTheDocument();
    rerender(<PhishingTrendChart points={[{ month: '2026-11', clickRate: null, reportRate: null }]} />);
    expect(screen.getByText(/Wykres pojawi się po kampanii, która dotrze do co najmniej 3 osób/)).toBeInTheDocument();
  });

  it('phishing: jeden miesiąc z danymi - klika i zgłasza jako liczby, bez legendy; próg prywatności pod „i”', () => {
    render(<PhishingTrendChart points={[{ month: '2026-11', clickRate: 12.4, reportRate: 38 }]} />);
    const single = document.querySelector('[data-single-point]') as HTMLElement;
    expect(single).toHaveTextContent(/Klika, listopad 2026\s*12,4%/);
    expect(single).toHaveTextContent(/Zgłasza, listopad 2026\s*38%/);
    expect(screen.queryByRole('list', { name: 'Legenda' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Jak liczymy: Phishing w czasie' }));
    expect(screen.getByText(/od 3 dostarczonych symulacji/)).toBeVisible();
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
