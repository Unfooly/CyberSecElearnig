import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { RiskOverview, RiskRow } from '@/lib/dashboard-types';
import DepartmentsRiskTable from './DepartmentsRiskTable';
import { saveDifficultyChanges } from './DepartmentDifficultyDialog';
import Recommendations, { recommendationCopy, SEVERITY_BY_KIND } from './Recommendations';
import ModulesCard from './ModulesCard';
import { BAR_LABEL_MIN_WIDTH, barLabel, fromFirstData, LABEL_ALL_MAX_POINTS, PhishingTrendChart, phishingAxis, pointLabel, TrainingProgressChart } from './TrendCharts';
import KpiTile from './KpiTile';
import KpiGrid, { changeSentence, formatMinutes, pointsChange } from './KpiGrid';
import { monthlyRisk } from './risk-trend';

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
    // Kliknięcia, zgłoszenia i ryzyko: kreska dla oka, „za mało danych” dla czytnika - nigdy liczba.
    const tooFew = within(zarzad).getAllByText('za mało danych');
    expect(tooFew).toHaveLength(3);
    tooFew.forEach((element) => expect(element).toHaveClass('sr-only'));
    // Jedyny procent w wierszu to ukończenie szkoleń (nie podlega progowi phishingu); ryzyko bez liczby.
    expect(zarzad.textContent?.match(/%/g)).toHaveLength(1);
    expect(within(zarzad).queryByText(/ryzyko (niskie|średnie|wysokie)/)).toBeNull();
    const finanse = screen.getByRole('row', { name: /Finanse/ });
    expect(within(finanse).getByText('22,2%')).toBeInTheDocument();
    expect(within(finanse).getByText('72%')).toBeInTheDocument();
    expect(within(finanse).getByText(', ryzyko wysokie')).toHaveClass('sr-only');
    expect(finanse).toHaveTextContent('71, ryzyko wysokie');
  });

  it('brak przypisań w dziale - kreska z „brak przypisań” dla czytnika', () => {
    render(<DepartmentsRiskTable risk={risk([row({ completionRate: null })])} />);
    expect(within(screen.getByRole('row', { name: /Finanse/ })).getByText('brak przypisań')).toHaveClass('sr-only');
  });

  it('objaśnienie progów w dymku „i” (próg działu i okno phishingu)', () => {
    render(<DepartmentsRiskTable risk={risk([row({})])} />);
    expect(screen.queryByText(/co najmniej 5 osobami/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Działy: jak czytać' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent(/co najmniej 5 osobami.*ostatnich 90 dni.*od 3 odbiorców/);
  });

  it('brak działów od progu - opis, kiedy porównanie się pojawi; tabela przewija się we własnej karcie', () => {
    const { rerender } = render(<DepartmentsRiskTable risk={risk([])} />);
    expect(screen.getByText(/Porównanie działów pojawi się, gdy co najmniej jeden dział będzie miał 5 osób/)).toBeInTheDocument();
    rerender(<DepartmentsRiskTable risk={risk([row({})])} />);
    expect(screen.getByRole('group', { name: /przewiń w bok/ })).toHaveClass('overflow-x-auto');
  });
});

describe('DepartmentsRiskTable - trudność symulacji (D-242)', () => {
  it('kolumna między „Zgłoszenia” i „Ryzyko”: etykieta trudności z tekstem dla czytnika; wiersze zbiorcze - kreska i „nie dotyczy”', () => {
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
    expect(headers).toEqual(['Dział', 'Osoby', 'Ukończenie', 'Kliknięcia', 'Zgłoszenia', 'Trudność', 'Ryzyko']);
    expect(headers.indexOf('Trudność')).toBe(headers.indexOf('Zgłoszenia') + 1);
    expect(headers.indexOf('Ryzyko')).toBe(headers.indexOf('Trudność') + 1);

    const finanse = screen.getByRole('row', { name: /Finanse/ });
    expect(within(finanse).getByText('Trudność symulacji:', { exact: false })).toHaveClass('sr-only');
    expect(finanse).toHaveTextContent('Trudność symulacji: Trudna');
    expect(screen.getByRole('row', { name: /IT/ })).toHaveTextContent('Trudność symulacji: Łagodna');

    const other = screen.getByRole('row', { name: /Pozostałe/ });
    expect(other).not.toHaveTextContent('Trudność symulacji');
    expect(within(other).getByText('nie dotyczy')).toHaveClass('sr-only');
    expect(other).toHaveTextContent('–');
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

describe('wykresy 12-miesięczne', () => {
  it('fromFirstData: odcina puste miesiące na początku, zostawia luki po pierwszym; same puste - pusta lista', () => {
    const has = (value: number | null) => value !== null;
    expect(fromFirstData([null, null, 5, null, 7], has)).toEqual([5, null, 7]);
    expect(fromFirstData([1, null], has)).toEqual([1, null]);
    expect(fromFirstData([null, null], has)).toEqual([]);
    expect(fromFirstData([], has)).toEqual([]);
  });

  it('postęp szkoleń: tabela dla czytnika z miesiącami od pierwszego z danymi; brak danych - opis zamiast pustej siatki', () => {
    const { rerender } = render(
      <TrainingProgressChart
        points={[
          { month: '2026-09', completionRate: null },
          { month: '2026-10', completionRate: 78 },
          { month: '2026-11', completionRate: null },
        ]}
      />,
    );
    const table = screen.getByRole('table');
    // sr-only na otoczce (tabela z width 1px i tak rozpychała się na telefonie).
    expect(table.parentElement).toHaveClass('sr-only');
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(table).not.toHaveTextContent(/wrz/);
    expect(within(table).getByText('78%')).toBeInTheDocument();
    // Luka po pierwszym miesiącu z danymi zostaje opisana, nie znika.
    expect(within(table).getByText('brak danych')).toBeInTheDocument();
    expect(screen.getByText(/cel 90%/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Postęp szkoleń obowiązkowych' })).toBeInTheDocument();
    rerender(<TrainingProgressChart points={[{ month: '2026-11', completionRate: null }]} />);
    expect(screen.getByText('Wykres pojawi się po pierwszym przypisaniu szkolenia obowiązkowego.')).toBeInTheDocument();
  });

  it('phishing: legenda dwóch serii, obie wartości w tabeli; poniżej progu w każdym miesiącu - opis', () => {
    const { rerender } = render(<PhishingTrendChart points={[{ month: '2026-11', clickRate: 12.4, reportRate: 38 }]} />);
    expect(screen.getByRole('list', { name: 'Legenda' })).toHaveTextContent(/Kliknięcia w symulacji\s*Zgłoszenia symulacji/);
    expect(screen.getByText('12,4%')).toBeInTheDocument();
    expect(screen.getByText('38%')).toBeInTheDocument();
    rerender(<PhishingTrendChart points={[{ month: '2026-11', clickRate: null, reportRate: null }]} />);
    expect(screen.getByText(/Wykres pojawi się po kampanii, która dotrze do co najmniej 3 osób/)).toBeInTheDocument();
  });

  it('phishing: tabela od pierwszego miesiąca z którąkolwiek serią', () => {
    render(
      <PhishingTrendChart
        points={[
          { month: '2026-09', clickRate: null, reportRate: null },
          { month: '2026-10', clickRate: null, reportRate: 20 },
          { month: '2026-11', clickRate: 10, reportRate: 30 },
        ]}
      />,
    );
    const table = screen.getByRole('table');
    // Nagłówek + 2 miesiące (wrzesień bez danych odcięty).
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(table).not.toHaveTextContent(/wrz/);
    expect(within(table).getByText('brak danych')).toBeInTheDocument();
  });

  it(`pointLabel: do ${LABEL_ALL_MAX_POINTS} punktów podpisany każdy z wartością, przy dłuższej serii tylko ostatni niepusty`, () => {
    const labels = (values: (number | null)[]) => {
      const Label = pointLabel(values);
      const { container, unmount } = render(
        <svg>
          {values.map((value, index) => (
            <Label key={index} x={index * 10} y={50} value={value} index={index} />
          ))}
        </svg>,
      );
      const texts = [...container.querySelectorAll('text')].map((text) => text.textContent);
      unmount();
      return texts;
    };
    expect(labels([10, null, 12.5, 30, 40, 50])).toEqual(['10%', '12,5%', '30%', '40%', '50%']);
    expect(labels([10, 20, 30, 40, 50, 60, 70.5])).toEqual(['70,5%']);
    // Ostatni miesiąc bez danych - podpis przy ostatnim punkcie z wartością.
    expect(labels([10, 20, 30, 40, 50, 60, null])).toEqual(['60%']);
    expect(labels([null, null, null, null, null, null, null])).toEqual([]);
  });

  it('barLabel (słupki phishingu, D-349): wartość nad słupkiem, na jego środku; zbyt wąski słupek i brak wartości - bez podpisu', () => {
    const Label = barLabel('red');
    const { container } = render(
      <svg>
        <Label x={100} y={50} width={60} value={32.6} />
        <Label x={200} y={50} width={BAR_LABEL_MIN_WIDTH - 1} value={10} />
        <Label x={300} y={50} width={60} value={undefined} />
      </svg>,
    );
    const texts = container.querySelectorAll('text');
    expect(texts).toHaveLength(1);
    expect(texts[0]).toHaveTextContent('32,6%');
    expect(texts[0]).toHaveAttribute('x', '130');
    expect(Number(texts[0].getAttribute('y'))).toBeLessThan(50);
  });

  it('oś Y phishingu: minimum 40%, kreski kończą się dokładnie na szczycie', () => {
    expect(phishingAxis(0)).toEqual({ top: 40, ticks: [0, 10, 20, 30, 40] });
    expect(phishingAxis(12)).toEqual({ top: 40, ticks: [0, 10, 20, 30, 40] });
    expect(phishingAxis(41)).toEqual({ top: 50, ticks: [0, 10, 20, 30, 40, 50] });
    expect(phishingAxis(64)).toEqual({ top: 80, ticks: [0, 20, 40, 60, 80] });
    expect(phishingAxis(51)).toEqual({ top: 60, ticks: [0, 20, 40, 60] });
    expect(phishingAxis(100)).toEqual({ top: 100, ticks: [0, 20, 40, 60, 80, 100] });
  });
});

describe('KpiTile', () => {
  it('brak wartości - kreska zamiast zera, zdanie w dymku „i”; wartość z opisem, bez ikony (D-314)', () => {
    const { rerender, container } = render(<KpiTile label="Zgłaszalność" value={null} emptyText="Pojawi się później." />);
    const group = screen.getByRole('group', { name: 'Zgłaszalność' });
    expect(group).toHaveTextContent('–');
    expect(group).not.toHaveTextContent('0');
    expect(screen.queryByText('Pojawi się później.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Zgłaszalność: kiedy pojawi się liczba' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Pojawi się później.');

    rerender(<KpiTile label="Zgłaszalność" value="38%" detail="Cel: 50%" emptyText="-" />);
    expect(screen.getByText('38%')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Zgłaszalność' })).toHaveTextContent(/38%\s*Cel: 50%/);
    expect(screen.queryByRole('button', { name: /kiedy pojawi się liczba/ })).toBeNull();
    // Makieta „new desig” 1:1 (D-314): bez kółka z ikoną i bez paska postępu.
    expect(container.querySelector('svg')).toBeNull();
    expect(container.querySelector('[data-kpi-progress]')).toBeNull();
  });

  it('opis, plakietka i trójkąt ostrzeżenia tylko przy wartości (brak danych - bez „celu” obok kreski)', () => {
    const extras = { chip: { tone: 'good' as const, content: '+4 pp' }, detail: 'Cel: 50%', status: { tone: 'warn' as const, label: 'poniżej celu' }, emptyText: 'Później.' };
    const { container, rerender } = render(<KpiTile label="Zgłaszalność" value={null} {...extras} />);
    expect(screen.getByRole('group', { name: 'Zgłaszalność' })).not.toHaveTextContent(/Cel|pp/);
    expect(container.querySelector('[data-kpi-status], [data-kpi-chip]')).toBeNull();

    rerender(<KpiTile label="Zgłaszalność" value="38%" {...extras} />);
    expect(container.querySelector('[data-kpi-chip="good"]')).toHaveClass('text-success-ink');
    // Trójkąt ma opis dla czytnika - kolor i ikona nie są jedynym sygnałem.
    expect(screen.getByText('poniżej celu')).toHaveClass('sr-only');
    expect(container.querySelector('[data-kpi-status="warn"] svg')).not.toBeNull();
  });
});

describe('KpiGrid', () => {
  const kpi = (value: number | null) => ({ value, previous: null, series: [] });
  // Zaległe: wartość = wszystkie przypisania (API), kafelek pokazuje obowiązkowe osoby - tu 1 osoba na 2 przypisania, gdy są zaległe.
  const kpis = (overdueValue: number, oldestDays: number | null) => ({
    mandatoryCompletion: kpi(80),
    activeUsers: { ...kpi(3), total: 5 },
    overdue: { ...kpi(overdueValue), oldestDays, mandatory: { count: overdueValue, people: Math.min(overdueValue, 1), oldestDays } },
    clickRate: { ...kpi(null), submitRate: null },
    reportRate: { ...kpi(null), target: 50 },
    medianReportMinutes: kpi(null),
  });

  const reports = { total: 64, realThreats: 3, awaitingReview: 2 };

  it('sekcja z ukrytym nagłówkiem h2, cztery kafelki to grupy nazwane etykietą (D-349); wartości z jednostką', () => {
    render(<KpiGrid days={90} kpis={kpis(0, null)} reports={reports} />);
    expect(screen.getByRole('region', { name: 'Najważniejsze liczby' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Najważniejsze liczby' })).toHaveClass('sr-only');
    expect(screen.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual([
      'Ukończenie szkoleń',
      'Zaległe szkolenia',
      'Kliknięcia w symulacji',
      'Zgłoszenia zespołu',
    ]);
    // Aktywni użytkownicy w opisie ukończenia, obok celu.
    expect(screen.getByRole('group', { name: 'Ukończenie szkoleń' })).toHaveTextContent(/80%\s*3\/5 aktywnych · Cel: 90%/);
    // D-305: przy liczbie dymek „i” z różnicą względem zgodności.
    fireEvent.click(screen.getByRole('button', { name: 'Ukończenie szkoleń: co oznacza liczba' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent(/każde szkolenie liczy się osobno.*Zgodność i audyt/);
    // Zero zaległych to „0 osób”, bez przypisań, „najstarsze” i trójkąta ostrzeżenia.
    const overdue = screen.getByRole('group', { name: 'Zaległe szkolenia' });
    expect(overdue).toHaveTextContent('0 osób');
    expect(overdue).not.toHaveTextContent(/przypisa|najstarsze/i);
    expect(overdue.querySelector('[data-kpi-status]')).toBeNull();
    const team = screen.getByRole('group', { name: 'Zgłoszenia zespołu' });
    expect(team).toHaveTextContent(/64\s*2 oczekujące · 3 zagrożenia/);
    expect(team.querySelector('[data-kpi-status="warn"]')).not.toBeNull();
  });

  it('zgłoszenia nie przyszły (null) - kreska; brak czekających - bez trójkąta; nic do uwagi - bez plakietki', () => {
    const { rerender } = render(<KpiGrid days={90} kpis={kpis(0, null)} reports={null} />);
    const team = () => screen.getByRole('group', { name: 'Zgłoszenia zespołu' });
    expect(team()).toHaveTextContent('–');
    rerender(<KpiGrid days={90} kpis={kpis(0, null)} reports={{ total: 5, realThreats: 1, awaitingReview: 0 }} />);
    expect(team().querySelector('[data-kpi-chip]')).toHaveTextContent(/^1 zagrożenie$/);
    expect(team().querySelector('[data-kpi-status]')).toBeNull();
    rerender(<KpiGrid days={90} kpis={kpis(0, null)} reports={{ total: 5, realThreats: 0, awaitingReview: 0 }} />);
    expect(team().querySelector('[data-kpi-chip]')).toBeNull();
  });

  it('cztery kolumny od xl na stronie, od lg w podglądzie strony głównej', () => {
    const { rerender } = render(<KpiGrid days={90} kpis={kpis(0, null)} reports={reports} />);
    expect(screen.getByRole('region', { name: 'Najważniejsze liczby' })).toHaveClass('grid-cols-1', 'sm:grid-cols-2', 'xl:grid-cols-4');
    rerender(<KpiGrid days={90} kpis={kpis(0, null)} reports={reports} layout="preview" />);
    expect(screen.getByRole('region', { name: 'Najważniejsze liczby' })).toHaveClass('lg:grid-cols-4');
  });

  it('zaległe: osoby (jak w rekomendacji) z jednostką, przypisania obowiązkowe w opisie (D-305: 45 obok 24 osób)', () => {
    const base = kpis(45, 57);
    render(<KpiGrid days={90} kpis={{ ...base, overdue: { ...base.overdue, mandatory: { count: 38, people: 24, oldestDays: 57 } } }} reports={reports} />);
    const overdue = screen.getByRole('group', { name: 'Zaległe szkolenia' });
    expect(overdue).toHaveTextContent(/24 osoby\s*Najstarsze: 57 dni\s*38 zaległych przypisań/);
    expect(overdue).not.toHaveTextContent('45');
    expect(overdue.querySelector('[data-kpi-status="warn"]')).not.toBeNull();
  });

  it('phishing poniżej progu (null z API) - kreska i próg w dymku, nigdy liczba; zgłaszalność „za mało danych”, bez mediany', () => {
    render(<KpiGrid days={90} kpis={kpis(0, null)} reports={reports} />);
    const clicks = screen.getByRole('group', { name: 'Kliknięcia w symulacji' });
    expect(clicks).toHaveTextContent('–');
    expect(clicks).not.toHaveTextContent(/\d/);
    const team = screen.getByRole('group', { name: 'Zgłoszenia zespołu' });
    expect(team).toHaveTextContent('Zgłaszalność: za mało danych');
    expect(team).not.toHaveTextContent('Mediana');
    fireEvent.click(screen.getByRole('button', { name: 'Kliknięcia w symulacji: kiedy pojawi się liczba' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Pojawi się po kampanii, która dotrze do co najmniej 3 osób.');
  });

  it('zaległe: najstarsza zaległość obok liczby tylko, gdy jest znana (stary status OVERDUE bez terminu - sama liczba)', () => {
    const { rerender } = render(<KpiGrid days={90} kpis={kpis(2, null)} reports={reports} />);
    const overdue = () => screen.getByRole('group', { name: 'Zaległe szkolenia' });
    expect(overdue()).toHaveTextContent(/Zaległe szkolenia.*1 osoba\s*2 zaległe przypisania$/);
    expect(overdue()).not.toHaveTextContent(/najstarsze/i);
    rerender(<KpiGrid days={90} kpis={kpis(2, 57)} reports={reports} />);
    expect(overdue()).toHaveTextContent('Najstarsze: 57 dni');
    rerender(<KpiGrid days={90} kpis={kpis(2, 1)} reports={reports} />);
    expect(overdue()).toHaveTextContent('Najstarsze: 1 dzień');
  });

  it('kliknięcia z odsetkiem wpisanych danych, zgłaszalność z medianą w opisie zgłoszeń, cel w dymku; bez porównania (previous: null) - bez plakietki', () => {
    render(
      <KpiGrid
        days={90}
        kpis={{
          ...kpis(0, null),
          clickRate: { ...kpi(12.5), submitRate: 10.8 },
          reportRate: { ...kpi(38), target: 50 },
          medianReportMinutes: kpi(203),
        }}
        reports={reports}
      />,
    );
    const clicks = screen.getByRole('group', { name: 'Kliknięcia w symulacji' });
    expect(clicks).toHaveTextContent(/12,5%\s*10,8% wpisało poufne dane$/);
    expect(clicks.querySelector('[data-kpi-chip]')).toBeNull();
    const team = screen.getByRole('group', { name: 'Zgłoszenia zespołu' });
    expect(team).toHaveTextContent(/Zgłaszalność: 38% · Mediana: 3 h 23 min$/);
    fireEvent.click(within(team).getByRole('button', { name: 'Zgłoszenia zespołu: co oznacza liczba' }));
    expect(within(team).getByRole('tooltip')).toHaveTextContent(/cel: 50%\)/);
  });

  it('plakietka zmiany w pp: spadek kliknięć i wzrost ukończenia zielone, odwrotnie czerwone; pełne zdanie dla czytnika', () => {
    const { rerender } = render(
      <KpiGrid
        days={90}
        kpis={{
          ...kpis(0, null),
          mandatoryCompletion: { value: 69, previous: 65, series: [] },
          clickRate: { value: 25.3, previous: 23.9, series: [], submitRate: 10.8 },
          reportRate: { value: 24.1, previous: 19.9, series: [], target: 50 },
        }}
        reports={reports}
      />,
    );
    const chip = (name: string) => screen.getByRole('group', { name }).querySelector('[data-kpi-chip]');
    const clicks = screen.getByRole('group', { name: 'Kliknięcia w symulacji' });
    expect(chip('Kliknięcia w symulacji')).toHaveTextContent('↑ +1,4 pp vs poprz. 90 dni');
    expect(chip('Kliknięcia w symulacji')).toHaveAttribute('data-kpi-chip', 'bad');
    expect(within(clicks).getByText('wzrost o 1,4 punktu procentowego względem poprzedniego okresu')).toHaveClass('sr-only');
    // Ukończenie porównujemy ze stanem sprzed N dni, nie z poprzednim okresem.
    expect(chip('Ukończenie szkoleń')).toHaveTextContent('↑ +4 pp vs 90 dni temu');
    expect(chip('Ukończenie szkoleń')).toHaveAttribute('data-kpi-chip', 'good');
    expect(screen.getByText('wzrost o 4 punkty procentowe względem stanu sprzed 90 dni')).toHaveClass('sr-only');
    // Zmiana zgłaszalności - zdaniem w dymku.
    const team = screen.getByRole('group', { name: 'Zgłoszenia zespołu' });
    fireEvent.click(within(team).getByRole('button', { name: 'Zgłoszenia zespołu: co oznacza liczba' }));
    expect(within(team).getByRole('tooltip')).toHaveTextContent('wzrost o 4,2 punktu procentowego względem poprzedniego okresu');

    rerender(
      <KpiGrid
        days={365}
        kpis={{ ...kpis(0, null), mandatoryCompletion: { value: 60, previous: 65, series: [] }, clickRate: { value: 12, previous: 14.1, series: [], submitRate: null } }}
        reports={reports}
      />,
    );
    expect(chip('Kliknięcia w symulacji')).toHaveAttribute('data-kpi-chip', 'good');
    expect(chip('Kliknięcia w symulacji')).toHaveTextContent('↓ −2,1 pp');
    expect(chip('Ukończenie szkoleń')).toHaveAttribute('data-kpi-chip', 'bad');
    expect(screen.getByText('spadek o 5 punktów procentowych względem stanu sprzed 12 miesięcy')).toHaveClass('sr-only');
  });

  it('formatMinutes: minuty, pełne godziny, godziny z minutami', () => {
    expect([0, 45, 59.6, 120, 203].map(formatMinutes)).toEqual(['0 min', '45 min', '1 h', '2 h', '3 h 23 min']);
  });

  it('pointsChange: zaokrąglenie do 0,1 pp; brak porównania albo zero - null', () => {
    expect(pointsChange(25.3, 23.9)).toBe(1.4);
    expect(pointsChange(20, 30)).toBe(-10);
    expect(pointsChange(20, null)).toBeNull();
    expect(pointsChange(null, 20)).toBeNull();
    expect(pointsChange(20.01, 20)).toBeNull();
  });

  it('zdanie zmiany dla czytnika: odmiana „punkt procentowy” dla liczb całkowitych, dopełniacz dla ułamków', () => {
    expect(changeSentence(1.4)).toBe('wzrost o 1,4 punktu procentowego względem poprzedniego okresu');
    expect(changeSentence(1)).toBe('wzrost o 1 punkt procentowy względem poprzedniego okresu');
    expect(changeSentence(-2)).toBe('spadek o 2 punkty procentowe względem poprzedniego okresu');
    expect(changeSentence(-10)).toBe('spadek o 10 punktów procentowych względem poprzedniego okresu');
  });
});

describe('Recommendations', () => {
  it('teksty z odmianą i przyciski do istniejących ekranów; brak rekomendacji - zielona pozycja bez przycisku', () => {
    expect(recommendationCopy({ kind: 'REPEAT_CLICKERS', priority: 1, value: 2, detailValue: null }).title).toBe('2 osoby kliknęły w symulację co najmniej dwa razy');
    expect(recommendationCopy({ kind: 'OVERDUE', priority: 2, value: 5, detailValue: 1 })).toEqual({
      title: '5 osób ma zaległe szkolenie obowiązkowe',
      action: { label: 'Zobacz zaległe', href: '#status-pracownikow' },
    });
    expect(recommendationCopy({ kind: 'NO_RECENT_SIMULATION', priority: 2, value: null, detailValue: null }).action?.href).toBe('/dashboard/phishing/campaigns/new');
    // Liczby przez Intl (D-305): przecinek dziesiętny.
    expect(recommendationCopy({ kind: 'LOW_REPORTING', priority: 2, value: 24.1, detailValue: null }).title).toBe('Tylko 24,1% symulacji zostało zgłoszonych');
    expect(recommendationCopy({ kind: 'LOW_COMPLETION', priority: 2, value: 7.5, detailValue: null }).title).toBe('Szkolenia obowiązkowe ukończone w 7,5%');

    const { rerender } = render(<Recommendations items={[{ kind: 'REPEAT_CLICKERS', priority: 1, value: 2, detailValue: null }]} />);
    expect(screen.getByRole('link', { name: 'Przypisz kurs' })).toHaveAttribute('href', '/dashboard/assignments');
    rerender(<Recommendations items={[{ kind: 'ALL_GOOD', priority: 3, value: null, detailValue: null }]} />);
    expect(screen.getByText('Nic pilnego na dziś')).toBeInTheDocument();
    expect(screen.queryByText(/Priorytet/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('etykieta wagi zamiast numeru (D-349: Krytyczny/Wysoki/Średni/Info), tagi bez fioletu, linki fioletowe (D-342); „Zobacz zaległe” do zakładki zgodności', () => {
    render(
      <Recommendations
        items={[
          { kind: 'REPEAT_CLICKERS', priority: 1, value: 4, detailValue: null },
          { kind: 'OVERDUE', priority: 1, value: 5, detailValue: 3 },
          { kind: 'NO_RECENT_SIMULATION', priority: 2, value: 70, detailValue: null },
          { kind: 'LOW_COMPLETION', priority: 2, value: 40, detailValue: null },
        ]}
        overdueHref="/dashboard?tab=zgodnosc&days=90#status-pracownikow"
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('[data-severity]')?.textContent)).toEqual(['Krytyczny', 'Wysoki', 'Średni', 'Info']);
    expect(screen.queryByText(/Priorytet/)).toBeNull();
    for (const item of items) {
      expect(item.querySelector('[data-severity]')?.className).not.toMatch(/(?:bg|text)-accent/);
      // Link akcji fioletowy tekstem (D-342), nigdy pełnym tłem - pełny fiolet ma tylko jedno CTA ekranu.
      expect(within(item).getByRole('link')).toHaveClass('text-accent-ink');
      expect(within(item).getByRole('link').className).not.toMatch(/bg-accent/);
    }
    expect(within(items[1]).getByRole('link', { name: 'Zobacz zaległe' })).toHaveAttribute(
      'href',
      '/dashboard?tab=zgodnosc&days=90#status-pracownikow',
    );
    expect(SEVERITY_BY_KIND).toEqual({
      REPEAT_CLICKERS: 'CRITICAL',
      OVERDUE: 'HIGH',
      NO_MANDATORY_TRAINING: 'HIGH',
      LOW_REPORTING: 'MEDIUM',
      NO_RECENT_SIMULATION: 'MEDIUM',
      LOW_COMPLETION: 'INFO',
    });
  });

  it('podgląd (strona główna) - etykiety akcji bez linków', () => {
    render(<Recommendations preview items={[{ kind: 'REPEAT_CLICKERS', priority: 1, value: 2, detailValue: null }]} />);
    expect(screen.getByText('Przypisz kurs')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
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
    expect(JSON.stringify(recommendationCopy({ kind: 'OVERDUE', priority: 2, value: 1, detailValue: 3 }))).not.toMatch(/automatycznie/);
  });
});

describe('ModulesCard', () => {
  it('moduły z ukończeniem (bez czasu - ukryty do poprawy wyliczenia), bez wyników quizów; najtrudniejsze pytanie w dymku albo opis, kiedy się pojawi', () => {
    const modules = [{ courseId: 'm', title: 'Na skróty', category: 'X', assigned: 38, completed: 14, completionRate: 37, medianMinutes: 9 }];
    const { rerender } = render(<ModulesCard modules={modules} hardest={{ courseTitle: 'Na skróty', prompt: 'Co teraz?', correctRate: 40 }} />);
    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('14 z 38 ukończyło');
    expect(item).toHaveTextContent('37% ukończenia');
    expect(screen.getByRole('link', { name: 'Zobacz wszystkie szkolenia' })).toHaveAttribute('href', '/dashboard/assignments');
    expect(screen.queryByText(/9 min/)).not.toBeInTheDocument();
    expect(screen.queryByText('wynik')).not.toBeInTheDocument();
    expect(screen.queryByText(/Wyników quizów nie pokazujemy/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Moduły: jak czytać' }));
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent(/Wyników quizów nie pokazujemy/);
    expect(tip).toHaveTextContent(/około 40% poprawnych odpowiedzi/);
    rerender(<ModulesCard modules={modules} hardest={null} />);
    expect(screen.getByRole('tooltip')).toHaveTextContent(/gdy któreś pytanie dostanie co najmniej 5 odpowiedzi/);
  });

  it('brak przypisań - opis; ukończenie nieznane - kreska', () => {
    const { rerender } = render(<ModulesCard modules={[]} hardest={null} />);
    expect(screen.getByText(/pojawią się po przypisaniu pierwszego kursu/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Moduły: jak czytać' })).toBeNull();
    rerender(
      <ModulesCard modules={[{ courseId: 'm', title: 'Na skróty', category: 'X', assigned: 0, completed: 0, completionRate: null, medianMinutes: null }]} hardest={null} />,
    );
    expect(screen.getByRole('listitem')).toHaveTextContent('–');
  });
});

describe('trend ryzyka', () => {
  const history = [
    { day: '2026-09-02', score: 60, trainingScore: null, phishingScore: null },
    { day: '2026-09-20', score: 50, trainingScore: null, phishingScore: null },
    { day: '2026-11-30', score: 46, trainingScore: null, phishingScore: null },
  ];

  it('12 miesięcy kończących się bieżącym; punkt miesiąca = ostatni wynik w miesiącu; miesiąc bez zapisów = null', () => {
    const months = monthlyRisk(history, '2026-12-01');
    expect(months).toHaveLength(12);
    expect(months[11]).toEqual({ month: '2026-12', score: null });
    expect(months.find((point) => point.month === '2026-09')?.score).toBe(50);
    expect(months.find((point) => point.month === '2026-10')?.score).toBeNull();
    expect(months.find((point) => point.month === '2026-11')?.score).toBe(46);
  });

  it('bieżący miesiąc = wynik z nagłówka (dzisiejszy punkt), nie średnia z wcześniejszych dni (D-305: 43/100 obok „gru 70”)', () => {
    const december = [
      { day: '2026-12-01', score: 90, trainingScore: null, phishingScore: null },
      { day: '2026-12-05', score: 85, trainingScore: null, phishingScore: null },
      { day: '2026-12-11', score: 43, trainingScore: null, phishingScore: null },
    ];
    // Kolejność wejścia bez znaczenia - liczy się najpóźniejszy dzień.
    expect(monthlyRisk([...december].reverse(), '2026-12-11').at(-1)).toEqual({ month: '2026-12', score: 43 });
  });
});
