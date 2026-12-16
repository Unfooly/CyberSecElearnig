import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { CalendarDay, RiskGroups, SimulationCalendar, TeamReports } from '@/lib/dashboard-insights-types';
import RiskGroupsCard from './RiskGroupsCard';
import SimulationCalendarCard, { dayDescription, Mark, MARK_SHAPE, nextCampaignText } from './SimulationCalendarCard';
import TeamReportsCard from './TeamReportsCard';

// Przycisk „Reakcje automatyczne” (D-244) odświeża stronę po zapisie (router.refresh).
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const groups = (): RiskGroups => ({
  people: 20,
  minCount: 3,
  groups: [
    { kind: 'FIRST_CLICK', available: true, unavailableReason: null, count: 5 },
    { kind: 'REPEAT_CLICK', available: true, unavailableReason: null, count: null },
    { kind: 'OVERDUE_TRAINING', available: true, unavailableReason: null, count: 0 },
    { kind: 'NEW_EMPLOYEES', available: true, unavailableReason: null, count: 4 },
    { kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_BOARD_PATH', count: null },
  ],
});

describe('Grupy ryzyka (D-239)', () => {
  it('liczba od progu, 1-2 osoby jako „< 3” (dla czytnika „mniej niż 3 osoby”), 0 jako 0; kierownictwo bez ścieżki zarządu - kreska i wskazówka w dymku; objaśnienie w dymku', () => {
    render(<RiskGroupsCard riskGroups={groups()} delayMinutes={60} />);
    const card = screen.getByRole('region', { name: 'Grupy ryzyka' });
    const items = within(card).getAllByRole('listitem');
    // Opis grupy (wcześniej widoczny pod nazwą) - dla czytnika po dwukropku, dla myszy w `title`.
    expect(items[0]).toHaveTextContent(/Pierwsze kliknięcie: .+5 osób, 25% wszystkich osób/);
    expect(within(items[1]).getByText(': 2+ razy w ciągu 6 miesięcy')).toHaveClass('sr-only');
    expect(within(items[0]).getByText(', 25% wszystkich osób')).toHaveClass('sr-only');
    // Makieta 1:1 (D-314): liczba z jednostką po prawej, bez paska.
    expect(items[0].querySelector('[style]')).toBeNull();
    // 1-2 osoby: wizualnie „< 3 osoby”, czytnik „mniej niż 3 osoby”; bez procentu i bez liczby osób.
    expect(within(items[1]).getByText('< 3 osoby')).toHaveAttribute('aria-hidden', 'true');
    expect(within(items[1]).getByText('mniej niż 3 osoby')).toHaveClass('sr-only');
    expect(items[1]).not.toHaveTextContent(/\d+%/);
    expect(items[1].textContent?.replace('< 3', '').replace('mniej niż 3 osoby', '').replace('2+ razy w ciągu 6 miesięcy', '')).not.toMatch(/\d/);
    expect(items[1].querySelector('[title]')).toHaveAttribute('title', '2+ razy w ciągu 6 miesięcy');
    expect(items[2]).toHaveTextContent(/Zaległe szkolenia: .+0 osób/);
    // Kierownictwo bez ścieżki zarządu: krótka etykieta, kreska + „niedostępne” dla czytnika, bez liczby; wskazówka w dymku.
    expect(items[4]).toHaveTextContent('Kierownictwo bez NIS2');
    expect(within(items[4]).getByText('niedostępne')).toHaveClass('sr-only');
    // Bez przyciemnienia całego wiersza (kontrast tekstu).
    expect(items[4].className).not.toMatch(/opacity/);
    expect(items[4].textContent?.replaceAll('NIS2', '')).not.toMatch(/\d/);
    expect(within(items[4]).queryByRole('link')).toBeNull();
    fireEvent.click(within(items[4]).getByRole('button', { name: 'Kierownictwo bez ścieżki NIS2: brak danych' }));
    expect(within(items[4]).getByRole('link', { name: 'Wskaż ścieżkę NIS2 dla zarządu w Szkoleniach' })).toHaveAttribute('href', '/dashboard/assignments');
    // Reakcje automatyczne (D-244): przycisk otwiera okno; na karcie bez przełączników, bez znaczników „auto” (nic nie włączono).
    expect(within(card).queryByRole('switch')).toBeNull();
    expect(within(card).getByRole('button', { name: 'Reakcje automatyczne' })).toBeInTheDocument();
    expect(within(card).queryByText('reakcja automatyczna włączona')).toBeNull();
    // Objaśnienie (próg, opóźnienie, reakcje) tylko w dymku „i”.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(within(card).queryByRole('tooltip')).toBeNull();
    expect(card).not.toHaveTextContent('Dane z opóźnieniem');
    fireEvent.click(within(card).getByRole('button', { name: 'Grupy ryzyka: jak czytać' }));
    const tip = within(card).getByRole('tooltip');
    expect(tip).toHaveTextContent('(wszystkich osób: 20)');
    expect(tip).toHaveTextContent('Dane z opóźnieniem do 1 h.');
    expect(tip).toHaveTextContent('Liczbę pokazujemy od 3 osób,');
    expect(tip).toHaveTextContent('Reakcje automatyczne (kurs, ścieżka, przypomnienie) są domyślnie wyłączone');
  });

  it('reakcje automatyczne (D-244): znacznik „auto” tylko przy grupach z włączoną reakcją', () => {
    render(<RiskGroupsCard riskGroups={groups()} delayMinutes={0} autoReactions={['REPEAT_CLICK', 'NEW_EMPLOYEES']} />);
    const items = within(screen.getByRole('region', { name: 'Grupy ryzyka' })).getAllByRole('listitem');
    expect(within(items[0]).queryByText('auto')).toBeNull();
    expect(within(items[1]).getByText('auto')).toBeInTheDocument();
    expect(items[1]).toHaveTextContent('reakcja automatyczna włączona');
    expect(within(items[3]).getByText('auto')).toBeInTheDocument();
    expect(within(items[2]).queryByText('auto')).toBeNull();
  });

  it('błąd API grup - bez przycisku reakcji', () => {
    render(<RiskGroupsCard riskGroups={null} delayMinutes={0} />);
    expect(screen.queryByRole('button', { name: 'Reakcje automatyczne' })).toBeNull();
  });

  it('kierownictwo (D-241): bez oznaczonego kierownictwa - odnośnik do Zespołu; dostępna grupa - liczba jak w innych grupach', () => {
    const noManagement = groups();
    noManagement.groups[4] = { kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_MANAGEMENT', count: null };
    render(<RiskGroupsCard riskGroups={noManagement} delayMinutes={0} />);
    let row = within(screen.getByRole('region', { name: 'Grupy ryzyka' })).getAllByRole('listitem')[4];
    expect(row).toHaveAttribute('data-unavailable', 'true');
    fireEvent.click(within(row).getByRole('button', { name: 'Kierownictwo bez ścieżki NIS2: brak danych' }));
    expect(within(row).getByRole('link', { name: 'Oznacz kierownictwo w zakładce Zespół' })).toHaveAttribute('href', '/dashboard/users');
    cleanup();

    const available = groups();
    available.groups[4] = { kind: 'MANAGEMENT_NIS2', available: true, unavailableReason: null, count: 3 };
    render(<RiskGroupsCard riskGroups={available} delayMinutes={0} />);
    row = within(screen.getByRole('region', { name: 'Grupy ryzyka' })).getAllByRole('listitem')[4];
    expect(row).toHaveTextContent(/Kierownictwo bez NIS2: bez ukończonej ścieżki NIS2 dla zarządu\s*3 osoby, 15% wszystkich osób/);
    expect(row.querySelector('[title]')).toHaveAttribute('title', 'bez ukończonej ścieżki NIS2 dla zarządu');
    expect(row).not.toHaveAttribute('data-unavailable');
    expect(within(row).queryByRole('link')).toBeNull();
    expect(within(row).queryByRole('button')).toBeNull();
  });

  it('błąd API - komunikat zamiast grup', () => {
    render(<RiskGroupsCard riskGroups={null} delayMinutes={0} />);
    expect(screen.getByText(/Nie udało się wczytać grup ryzyka/)).toBeInTheDocument();
  });

  it('„Pokaż listę osób” dopiero po kliknięciu; wyłączone wyniki osobowe - stan zablokowany z linkiem do ustawień', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ code: 'PERSONAL_RESULTS_DISABLED' }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<RiskGroupsCard riskGroups={groups()} delayMinutes={0} />);
    const people = screen.getByRole('region', { name: 'Osoby w grupach ryzyka' });
    expect(people).toHaveTextContent('Pokaż listę osób');
    // „Reakcje automatyczne →” w tym samym wierszu, przy dolnej krawędzi karty (makieta 1:1).
    expect(within(people).getByRole('button', { name: 'Reakcje automatyczne' })).toBeInTheDocument();
    fireEvent.click(within(people).getByRole('button', { name: 'Lista osób: zasady' }));
    expect(within(people).getByRole('tooltip')).toHaveTextContent('Lista osób wymaga włączonych wyników osobowych. Każde otwarcie zapisuje się w dzienniku.');
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Pokaż listę osób' }));
    expect(await screen.findByRole('link', { name: 'Włącz je w ustawieniach' })).toHaveAttribute('href', '/dashboard/settings?sekcja=prywatnosc');
    expect(fetchMock).toHaveBeenCalledWith('/api/dashboard/risk-groups/people');
  });

  it('po włączeniu: osoby w grupach (e-mail tylko bez imienia), informacja o obcięciu listy', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          limit: 50,
          groups: [
            { kind: 'FIRST_CLICK', total: 60, people: [{ userId: 'u1', name: 'Ola Nowa', email: null, departmentName: 'IT' }] },
            { kind: 'REPEAT_CLICK', total: 0, people: [] },
            { kind: 'OVERDUE_TRAINING', total: 1, people: [{ userId: 'u2', name: null, email: 'jan@firma.pl', departmentName: null }] },
            { kind: 'NEW_EMPLOYEES', total: 0, people: [] },
            // Kierownictwo (D-241) - tylko gdy grupę da się policzyć.
            { kind: 'MANAGEMENT_NIS2', total: 1, people: [{ userId: 'u3', name: 'Zofia Prezes', email: null, departmentName: 'Zarząd' }] },
          ],
        }),
      }),
    );
    render(<RiskGroupsCard riskGroups={groups()} delayMinutes={0} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż listę osób' }));
    expect(await screen.findByText('Ola Nowa')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Kierownictwo bez ścieżki NIS2 · 1' })).toBeInTheDocument();
    expect(screen.getByText('Zofia Prezes')).toBeInTheDocument();
    expect(screen.getByText('jan@firma.pl')).toBeInTheDocument();
    expect(screen.getByText('Bez działu')).toBeInTheDocument();
    expect(screen.getByText('Pokazujemy 1 z 60 osób.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pokaż listę osób' })).toBeNull();
  });
});

const day = (date: string, sent: CalendarDay['sent'] = null, scheduled = false): CalendarDay => ({ date, sent, scheduled });
const december = (marks: Record<string, Partial<CalendarDay>> = {}): CalendarDay[] =>
  Array.from({ length: 31 }, (_, index) => {
    const date = `2026-12-${String(index + 1).padStart(2, '0')}`;
    return { ...day(date), ...marks[date] };
  });
const calendar = (overrides: Partial<SimulationCalendar> = {}): SimulationCalendar => ({
  month: '2026-12',
  today: '2026-12-10',
  minCount: 3,
  days: december(),
  nextCampaign: null,
  ...overrides,
});

describe('Kalendarz symulacji (D-239)', () => {
  it('znaczniki na fioletowej komórce „dziś” są białe (w stylu saas tokeny sukces/ostrzeżenie to fiolet), na innych dniach kolorowe', () => {
    const { container } = render(
      <SimulationCalendarCard
        calendar={calendar({ days: december({ '2026-12-10': { sent: 'CLICKS', scheduled: true }, '2026-12-02': { sent: 'CLICKS' } }) })}
        timezone="Europe/Warsaw"
        delayMinutes={0}
      />,
    );
    const marksIn = (day: string) => Array.from(container.querySelectorAll('td')).find((cell) => cell.querySelector('span[aria-hidden="true"]')?.textContent === day)!.querySelectorAll('[data-mark]');
    const today = Array.from(marksIn('10'));
    expect(today).toHaveLength(2);
    expect(today[0].getAttribute('class')).toMatch(/text-white/);
    expect(today[1].getAttribute('class')).toMatch(/border-white/);
    expect(marksIn('2')[0].getAttribute('class')).toMatch(/text-warning/);
  });

  it('tytuł z miesiącem, siatka pon.-niedz. (1 grudnia 2026 to wtorek), opis każdego dnia dla czytnika', () => {
    const { container } = render(
      <SimulationCalendarCard
        calendar={calendar({ days: december({ '2026-12-01': { sent: 'NO_CLICKS' }, '2026-12-02': { sent: 'CLICKS' }, '2026-12-03': { sent: 'NEUTRAL' }, '2026-12-15': { scheduled: true } }) })}
        timezone="Europe/Warsaw"
        delayMinutes={60}
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Symulacje (Grudzień)' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Symulacje (Grudzień)' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: /grudzień/ });
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd']);
    const firstWeek = within(table).getAllByRole('row')[1];
    const cells = within(firstWeek).getAllByRole('cell', { hidden: true });
    expect(cells[0]).toHaveAttribute('aria-hidden', 'true');
    expect(cells[1]).toHaveTextContent('1 grudnia: wysłana, bez kliknięć');
    expect(cells[2]).toHaveTextContent('2 grudnia: były kliknięcia');
    expect(cells[3]).toHaveTextContent('3 grudnia: wysłana do mniej niż 3 osób');
    expect(screen.getByText('15 grudnia: zaplanowana')).toBeInTheDocument();
    expect(screen.getByText('10 grudnia (dziś): bez symulacji')).toBeInTheDocument();
    // Znaczniki w dniach mają kształt zależny od stanu.
    expect(cells[1].querySelector('[data-shape]')).toHaveAttribute('data-shape', 'check-icon');
    expect(cells[2].querySelector('[data-shape]')).toHaveAttribute('data-shape', 'alert-icon');
    expect(cells[3].querySelector('[data-shape]')).toHaveAttribute('data-shape', 'dashed-bar');
    expect(screen.getByRole('link', { name: 'Zaplanuj kampanię' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/new');
    // Najbliższa kampania (albo jej brak) widoczna na dole karty (D-349); legenda i opóźnienie - dopiero w dymku „i”.
    expect(screen.getByText('Brak zaplanowanych symulacji w tym miesiącu')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Legenda kalendarza' })).toBeNull();
    expect(container).not.toHaveTextContent('Dane z opóźnieniem');
    fireEvent.click(screen.getByRole('button', { name: 'Kalendarz: jak czytać' }));
    const tip = screen.getByRole('tooltip');
    // Legenda - te same znaczniki i tekst (kolor nie jest jedynym sygnałem).
    const legend = within(tip).getByRole('list', { name: 'Legenda kalendarza' });
    expect(legend).toHaveTextContent(/wysłana, bez kliknięć.*były kliknięcia.*wysłana do mniej niż 3 osób.*zaplanowana/);
    expect([...legend.querySelectorAll('[data-shape]')].map((mark) => mark.getAttribute('data-shape'))).toEqual(['check-icon', 'alert-icon', 'dashed-bar', 'outline-bar']);
    expect(tip).toHaveTextContent('Dane z opóźnieniem do 1 h.');
  });

  it('każdy stan ma inny kształt znacznika - niezależnie od koloru (WCAG 1.4.1)', () => {
    expect(new Set(Object.values(MARK_SHAPE)).size).toBe(4);
    for (const kind of ['CLICKS', 'NO_CLICKS', 'NEUTRAL', 'SCHEDULED'] as const) {
      const { container, unmount } = render(<Mark kind={kind} />);
      const mark = container.querySelector('[data-mark]');
      expect(mark).toHaveAttribute('data-shape', MARK_SHAPE[kind]);
      expect(mark).toHaveAttribute('aria-hidden', 'true');
      // Ikona (svg) albo pasek o innym stylu linii: przerywany vs obrys.
      if (kind === 'CLICKS' || kind === 'NO_CLICKS') expect(mark?.tagName.toLowerCase()).toBe('svg');
      if (kind === 'NEUTRAL') expect(mark?.className).toMatch(/border-dashed/);
      if (kind === 'SCHEDULED') expect(mark?.className).toMatch(/\bborder\b(?!-dashed)/);
      unmount();
    }
  });

  it('dzień neutralny nie ma informacji o kliknięciach; próg z API', () => {
    expect(dayDescription(day('2026-12-03', 'NEUTRAL'), '2026-12-10', 3)).toBe('3 grudnia: wysłana do mniej niż 3 osób');
    expect(dayDescription(day('2026-12-03', 'NEUTRAL'), '2026-12-10', 5)).not.toMatch(/kliknię/);
    expect(dayDescription(day('2026-12-03', 'NEUTRAL'), '2026-12-10', 5)).toBe('3 grudnia: wysłana do mniej niż 5 osób');
    expect(dayDescription(day('2026-12-04', 'CLICKS', true), '2026-12-10', 3)).toBe('4 grudnia: były kliknięcia, zaplanowana');
  });

  it('najbliższa kampania pod siatką (D-349): nazwa,data w strefie, do 3 działów i „i N innych”, liczba osób; bez opóźnienia - bez notki', () => {
    const next = { campaignId: 'c', name: 'Faktura od kuriera', sendAt: '2026-12-14T08:00:00.000Z', departments: ['Finanse', 'HR', 'IT'], moreDepartments: 2, withoutDepartment: false, people: 19 };
    render(<SimulationCalendarCard calendar={calendar({ nextCampaign: next })} timezone="Europe/Warsaw" delayMinutes={0} />);
    expect(screen.getByText('Najbliższa kampania: Faktura od kuriera, pon., 14 gru, 09:00, Finanse, HR, IT i 2 inne, 19 osób.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Kalendarz: jak czytać' }));
    expect(screen.getByRole('tooltip')).not.toHaveTextContent(/opóźnieniem/);
  });

  it('nextCampaignText: tylko osoby bez działu, bez działów, 1 osoba', () => {
    const base = { campaignId: 'c', name: 'Test', sendAt: '2026-12-14T08:00:00.000Z', departments: [], moreDepartments: 0, withoutDepartment: false, people: 1 };
    expect(nextCampaignText({ ...base, withoutDepartment: true, people: 4 }, 'Europe/Warsaw')).toBe('Najbliższa kampania: Test, pon., 14 gru, 09:00, osoby bez działu, 4 osoby.');
    expect(nextCampaignText(base, 'Europe/Warsaw')).toBe('Najbliższa kampania: Test, pon., 14 gru, 09:00, 1 osoba.');
    expect(nextCampaignText({ ...base, departments: ['IT'], moreDepartments: 1 }, 'Europe/Warsaw')).toContain('IT i 1 inny,');
  });

  it('pusty miesiąc - sama siatka z opisami dni i link do zaplanowania; błąd API - komunikat, bez dymku, link zostaje', () => {
    const { rerender } = render(<SimulationCalendarCard calendar={calendar()} timezone="Europe/Warsaw" delayMinutes={0} />);
    expect(screen.getByText('1 grudnia: bez symulacji')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zaplanuj kampanię' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/new');
    rerender(<SimulationCalendarCard calendar={null} timezone="Europe/Warsaw" delayMinutes={0} />);
    expect(screen.getByText(/Nie udało się wczytać kalendarza/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Symulacje' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kalendarz: jak czytać' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Poprzedni miesiąc' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Zaplanuj kampanię' })).toBeInTheDocument();
  });

  describe('strzałki miesięcy (D-350)', () => {
    const november = calendar({ month: '2026-11', days: [day('2026-11-01'), day('2026-11-02', 'CLICKS')] });
    const answer = (body: SimulationCalendar) => ({ ok: true, status: 200, json: async () => body });
    const arrow = (name: 'Poprzedni miesiąc' | 'Następny miesiąc') => screen.getByRole('button', { name });

    it('poprzedni miesiąc dociągany z API; powrót na bieżący bez żądania; w trakcie wczytywania drugie kliknięcie nic nie robi', async () => {
      let resolve: (value: unknown) => void = () => undefined;
      const fetchMock = vi.fn().mockReturnValue(new Promise((done) => (resolve = done)));
      vi.stubGlobal('fetch', fetchMock);
      render(<SimulationCalendarCard calendar={calendar()} timezone="Europe/Warsaw" delayMinutes={0} />);
      expect(screen.getByText('Grudzień 2026')).toBeInTheDocument();

      fireEvent.click(arrow('Poprzedni miesiąc'));
      fireEvent.click(arrow('Poprzedni miesiąc'));
      expect(fetchMock.mock.calls).toEqual([['/api/dashboard/calendar?month=2026-11']]);
      expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
      resolve(answer(november));
      expect(await screen.findByRole('heading', { level: 2, name: 'Symulacje (Listopad)' })).toBeInTheDocument();
      expect(screen.getByText('Listopad 2026')).toBeInTheDocument();
      expect(screen.getByText('2 listopada: były kliknięcia')).toBeInTheDocument();
      expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'false');

      fireEvent.click(arrow('Następny miesiąc'));
      expect(screen.getByRole('heading', { level: 2, name: 'Symulacje (Grudzień)' })).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('błąd - komunikat, miesiąc bez zmian, można ponowić', async () => {
      const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 502 }).mockResolvedValueOnce(answer(november));
      vi.stubGlobal('fetch', fetchMock);
      render(<SimulationCalendarCard calendar={calendar()} timezone="Europe/Warsaw" delayMinutes={0} />);
      fireEvent.click(arrow('Poprzedni miesiąc'));
      expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się wczytać tego miesiąca. Spróbuj ponownie.');
      expect(screen.getByRole('heading', { level: 2, name: 'Symulacje (Grudzień)' })).toBeInTheDocument();
      fireEvent.click(arrow('Poprzedni miesiąc'));
      expect(await screen.findByText('Listopad 2026')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('koniec zakresu (12 miesięcy): strzałka nieaktywna, ale zachowuje fokus', async () => {
      const fetchMock = vi.fn().mockImplementation(async (url: string) => answer(calendar({ month: url.slice(-7), days: [day(`${url.slice(-7)}-01`)] })));
      vi.stubGlobal('fetch', fetchMock);
      render(<SimulationCalendarCard calendar={calendar()} timezone="Europe/Warsaw" delayMinutes={0} />);
      for (const name of ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień']) {
        fireEvent.click(arrow('Następny miesiąc'));
        expect(await screen.findByText(`${name} 2027`)).toBeInTheDocument();
      }
      expect(arrow('Następny miesiąc')).toHaveAttribute('aria-disabled', 'true');
      expect(arrow('Następny miesiąc')).not.toBeDisabled();
      fireEvent.click(arrow('Następny miesiąc'));
      expect(fetchMock).toHaveBeenCalledTimes(12);
    });
  });
});

describe('Zgłoszenia od zespołu (D-239)', () => {
  const reports: TeamReports = {
    total: 64,
    realThreats: 3,
    awaitingReview: 2,
    recent: [
      { id: 'r1', subject: 'Zmiana numeru konta', contentPurged: false, createdAt: '2026-12-01T09:42:00.000Z', status: 'TO_REVIEW' },
      { id: 'r2', subject: null, contentPurged: true, createdAt: '2026-11-30T08:15:00.000Z', status: 'THREAT' },
      { id: 'r3', subject: 'Newsletter', contentPurged: false, createdAt: '2026-11-29T08:15:00.000Z', status: 'SAFE' },
      { id: 'r4', subject: null, contentPurged: false, createdAt: '2026-11-28T08:15:00.000Z', status: 'TO_REVIEW' },
    ],
  };

  it('liczby z okresu („Wszystkie”), tylko prawdziwe zgłoszenia: temat, czas, status - bez działu i punktów; notka o opóźnieniu', () => {
    render(<TeamReportsCard reports={reports} days={90} timezone="Europe/Warsaw" delayMinutes={60} />);
    const card = screen.getByRole('region', { name: 'Zgłoszenia od zespołu' });
    const filters = within(within(card).getByRole('group', { name: 'Filtr zgłoszeń' })).getAllByRole('button');
    expect(filters.map((button) => button.textContent)).toEqual(['Wszystkie64', 'Do oceny2', 'Prawdziwe zagrożenia3']);
    expect(filters.map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    const items = within(screen.getByRole('list', { name: 'Najnowsze zgłoszenia' })).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent(/Zmiana numeru konta.*wt\., 1 gru, 10:42.*Do oceny/);
    expect(items[0]).not.toHaveTextContent('„');
    expect(within(items[0]).getByText('Zmiana numeru konta')).toHaveAttribute('title', 'Zmiana numeru konta');
    expect(items[1]).toHaveTextContent(/Treść usunięta po 90 dniach.*Prawdziwe zagrożenie/);
    expect(items[2]).toHaveTextContent('Bezpieczne');
    expect(items[3]).toHaveTextContent('Bez tematu');
    expect(card).not.toHaveTextContent(/pkt|Symulacja rozpoznana|dział/i);
    expect(within(card).getByRole('link', { name: 'Skrzynka zgłoszeń' })).toHaveAttribute('href', '/reports');
    // Okres, zasada listy i opóźnienie - w dymku „i”.
    expect(card).not.toHaveTextContent('Dane z opóźnieniem');
    fireEvent.click(within(card).getByRole('button', { name: 'Zgłoszenia od zespołu: jak czytać' }));
    const tip = within(card).getByRole('tooltip');
    expect(tip).toHaveTextContent('ostatnie 90 dni.');
    expect(tip).toHaveTextContent('rozpoznane symulacje liczą się w „Wszystkie”. Dane z opóźnieniem do 1 h.');
    expect(tip).not.toHaveTextContent(/pkt|dział/i);
  });

  it('filtry (D-350): osobne listy z API, także zgłoszenia spoza czterech najnowszych; pusty filtr - wyjaśnienie; starsze API - filtr na najnowszych', () => {
    const old = { id: 'r9', subject: 'Dopłata do paczki', contentPurged: false, createdAt: '2026-10-02T08:15:00.000Z', status: 'THREAT' as const };
    const card = (extra: Partial<TeamReports>) => <TeamReportsCard reports={{ ...reports, ...extra }} days={90} timezone="Europe/Warsaw" delayMinutes={0} />;
    const { rerender } = render(card({ recentToReview: [], recentThreats: [reports.recent[1], old] }));
    const subjects = () => within(screen.getByRole('list', { name: 'Najnowsze zgłoszenia' })).getAllByRole('listitem').map((item) => item.querySelector('[title]')?.textContent);

    fireEvent.click(screen.getByRole('button', { name: /Prawdziwe zagrożenia/ }));
    expect(screen.getByRole('button', { name: /Prawdziwe zagrożenia/ })).toHaveAttribute('aria-pressed', 'true');
    expect(subjects()).toEqual(['Treść usunięta po 90 dniach', 'Dopłata do paczki']);
    fireEvent.click(screen.getByRole('button', { name: /Do oceny/ }));
    expect(screen.queryByRole('list', { name: 'Najnowsze zgłoszenia' })).toBeNull();
    expect(screen.getByText('Żadne zgłoszenie z tego okresu nie czeka na ocenę.')).toBeInTheDocument();

    rerender(card({}));
    expect(subjects()).toEqual(['Zmiana numeru konta', 'Bez tematu']);
  });

  it('brak zgłoszeń - wyjaśnienie; błąd API - komunikat', () => {
    const { rerender } = render(<TeamReportsCard reports={{ total: 0, realThreats: 0, awaitingReview: 0, recent: [] }} days={30} timezone="Europe/Warsaw" delayMinutes={0} />);
    expect(screen.getByText(/Brak zgłoszeń prawdziwych wiadomości w tym okresie/)).toBeInTheDocument();
    rerender(<TeamReportsCard reports={null} days={30} timezone="Europe/Warsaw" delayMinutes={0} />);
    expect(screen.getByText(/Nie udało się wczytać zgłoszeń/)).toBeInTheDocument();
  });
});
