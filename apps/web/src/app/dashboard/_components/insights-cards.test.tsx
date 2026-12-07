import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { CalendarDay, RiskGroups, SimulationCalendar, TeamReports } from '@/lib/dashboard-insights-types';
import RiskGroupsCard from './RiskGroupsCard';
import SimulationCalendarCard, { dayDescription, Mark, MARK_SHAPE } from './SimulationCalendarCard';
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
  it('liczba od progu, 1-2 osoby jako „mniej niż 3 osoby”, 0 jako 0; kierownictwo bez ścieżki zarządu - wskazówka, bez liczby; notka o opóźnieniu', () => {
    render(<RiskGroupsCard riskGroups={groups()} delayMinutes={60} />);
    const card = screen.getByRole('region', { name: 'Grupy ryzyka' });
    expect(card).toHaveTextContent('Pasek to odsetek wszystkich osób w organizacji (20)');
    const items = within(card).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent(/Pierwsze kliknięcie.*5 osób, 25% wszystkich osób/);
    expect(within(items[1]).getByText('mniej niż 3 osoby')).toBeInTheDocument();
    expect(items[1]).toHaveTextContent('2+ razy w ciągu 6 miesięcy');
    expect(items[1]).not.toHaveTextContent(/\d+%/);
    expect(items[2]).toHaveTextContent(/Zaległe szkolenia.*0 osób/);
    expect(within(items[4]).getByRole('link', { name: 'Wskaż ścieżkę NIS2 dla zarządu w Przypisaniach' })).toHaveAttribute('href', '/dashboard/assignments');
    expect(items[4]).toHaveTextContent('(niedostępne)');
    // Bez przyciemnienia całego wiersza (kontrast tekstu).
    expect(items[4].className).not.toMatch(/opacity/);
    expect(items[4].textContent?.replaceAll('NIS2', '')).not.toMatch(/\d/);
    // Reakcje automatyczne (D-244): przycisk otwiera okno; na karcie bez przełączników, bez znaczników „auto” (nic nie włączono).
    expect(within(card).queryByRole('switch')).toBeNull();
    expect(within(card).getByRole('button', { name: 'Reakcje automatyczne' })).toBeInTheDocument();
    expect(within(card).queryByText('reakcja automatyczna włączona')).toBeNull();
    expect(card).toHaveTextContent('Dane z opóźnieniem do 1 h.');
    expect(card).toHaveTextContent('Liczbę pokazujemy od 3 osób,');
    expect(card).toHaveTextContent('Reakcje automatyczne (kurs, ścieżka, przypomnienie) są domyślnie wyłączone');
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
    expect(within(row).getByRole('link', { name: 'Oznacz kierownictwo w zakładce Zespół' })).toHaveAttribute('href', '/dashboard/users');
    cleanup();

    const available = groups();
    available.groups[4] = { kind: 'MANAGEMENT_NIS2', available: true, unavailableReason: null, count: 3 };
    render(<RiskGroupsCard riskGroups={available} delayMinutes={0} />);
    row = within(screen.getByRole('region', { name: 'Grupy ryzyka' })).getAllByRole('listitem')[4];
    expect(row).toHaveTextContent(/Kierownictwo bez ścieżki NIS2.*bez ukończonej ścieżki NIS2 dla zarządu.*3 osoby, 15% wszystkich osób/);
    expect(row).not.toHaveAttribute('data-unavailable');
    expect(within(row).queryByRole('link')).toBeNull();
  });

  it('błąd API - komunikat zamiast grup', () => {
    render(<RiskGroupsCard riskGroups={null} delayMinutes={0} />);
    expect(screen.getByText(/Nie udało się wczytać grup ryzyka/)).toBeInTheDocument();
  });

  it('„Pokaż osoby” dopiero po kliknięciu; wyłączone wyniki osobowe - stan zablokowany z linkiem do ustawień', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ code: 'PERSONAL_RESULTS_DISABLED' }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<RiskGroupsCard riskGroups={groups()} delayMinutes={0} />);
    expect(screen.getByText('Lista osób wymaga włączonych wyników osobowych. Każde otwarcie zapisuje się w dzienniku.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Pokaż osoby' }));
    expect(await screen.findByRole('link', { name: 'Włącz je w ustawieniach' })).toHaveAttribute('href', '/dashboard/settings');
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
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż osoby' }));
    expect(await screen.findByText('Ola Nowa')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Kierownictwo bez ścieżki NIS2 (1)' })).toBeInTheDocument();
    expect(screen.getByText('Zofia Prezes')).toBeInTheDocument();
    expect(screen.getByText('jan@firma.pl')).toBeInTheDocument();
    expect(screen.getByText('Bez działu')).toBeInTheDocument();
    expect(screen.getByText('Pokazujemy 1 z 60 osób.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pokaż osoby' })).toBeNull();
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
  it('tytuł z miesiącem, siatka pon.-niedz. (1 grudnia 2026 to wtorek), opis każdego dnia dla czytnika', () => {
    const { container } = render(
      <SimulationCalendarCard
        calendar={calendar({ days: december({ '2026-12-01': { sent: 'NO_CLICKS' }, '2026-12-02': { sent: 'CLICKS' }, '2026-12-03': { sent: 'NEUTRAL' }, '2026-12-15': { scheduled: true } }) })}
        timezone="Europe/Warsaw"
        delayMinutes={60}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Kalendarz symulacji: grudzień' })).toBeInTheDocument();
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
    // Legenda - te same znaczniki i tekst (kolor nie jest jedynym sygnałem).
    const legend = screen.getByRole('list', { name: 'Legenda kalendarza' });
    expect(legend).toHaveTextContent(/wysłana, bez kliknięć.*były kliknięcia.*wysłana do mniej niż 3 osób.*zaplanowana/);
    expect([...legend.querySelectorAll('[data-shape]')].map((mark) => mark.getAttribute('data-shape'))).toEqual(['check-icon', 'alert-icon', 'dashed-bar', 'outline-bar']);
    expect(container).toHaveTextContent('Dane z opóźnieniem do 1 h.');
    expect(screen.getByRole('link', { name: 'Wszystkie kampanie →' })).toHaveAttribute('href', '/dashboard/phishing/campaigns');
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

  it('najbliższa kampania: nazwa, data w strefie, do 3 działów i „i N innych”, liczba osób', () => {
    render(
      <SimulationCalendarCard
        calendar={calendar({
          nextCampaign: { campaignId: 'c', name: 'Faktura od kuriera', sendAt: '2026-12-14T08:00:00.000Z', departments: ['Finanse', 'HR', 'IT'], moreDepartments: 2, withoutDepartment: false, people: 19 },
        })}
        timezone="Europe/Warsaw"
        delayMinutes={0}
      />,
    );
    expect(screen.getByText('Faktura od kuriera')).toBeInTheDocument();
    expect(screen.getByText('pon., 14 gru, 09:00, Finanse, HR, IT i 2 inne, 19 osób')).toBeInTheDocument();
    expect(screen.queryByText(/opóźnieniem/)).toBeNull();
  });

  it('pusty miesiąc (D-281): jedna linia z przyciskiem „Zaplanuj kampanię” zamiast pustej siatki; błąd API - komunikat', () => {
    const { rerender } = render(<SimulationCalendarCard calendar={calendar()} timezone="Europe/Warsaw" delayMinutes={60} />);
    expect(screen.getByText('W tym miesiącu nie ma wysłanych ani zaplanowanych symulacji.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Zaplanuj kampanię' })).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Zaplanuj kampanię' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/new');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Legenda kalendarza' })).toBeNull();
    // Pusty miesiąc, ale kampania w kolejnym - pod linią najbliższa kampania.
    rerender(
      <SimulationCalendarCard
        calendar={calendar({
          nextCampaign: { campaignId: 'c', name: 'Styczniowa', sendAt: '2027-01-12T08:00:00.000Z', departments: [], moreDepartments: 0, withoutDepartment: false, people: 4 },
        })}
        timezone="Europe/Warsaw"
        delayMinutes={0}
      />,
    );
    expect(screen.getByText('Styczniowa')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    rerender(<SimulationCalendarCard calendar={null} timezone="Europe/Warsaw" delayMinutes={0} />);
    expect(screen.getByText(/Nie udało się wczytać kalendarza/)).toBeInTheDocument();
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
    expect(within(card).getByText('ostatnie 90 dni')).toBeInTheDocument();
    expect(within(card).getByText('Wszystkie')).toBeInTheDocument();
    expect(within(card).getByText('64')).toBeInTheDocument();
    const items = within(screen.getByRole('list', { name: 'Najnowsze zgłoszenia' })).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent(/„Zmiana numeru konta”.*wt\., 1 gru, 10:42.*Do oceny/);
    expect(items[1]).toHaveTextContent(/Treść usunięta po 90 dniach.*Prawdziwe zagrożenie/);
    expect(items[2]).toHaveTextContent('Niegroźne');
    expect(items[3]).toHaveTextContent('Bez tematu');
    expect(card).not.toHaveTextContent(/pkt|Symulacja rozpoznana|dział/i);
    // Metodyka pod „i” przy tytule (D-281) - w karcie nie ma już akapitu drobnego druku.
    fireEvent.click(within(card).getByRole('button', { name: 'Jak liczymy zgłoszenia' }));
    expect(within(card).getByText(/rozpoznane symulacje liczą się w „Wszystkie”. Dane z opóźnieniem do 1 h./)).toBeVisible();
    expect(within(card).getByRole('link', { name: 'Skrzynka zgłoszeń →' })).toHaveAttribute('href', '/reports');
  });

  it('brak zgłoszeń - wyjaśnienie; błąd API - komunikat', () => {
    const { rerender } = render(<TeamReportsCard reports={{ total: 0, realThreats: 0, awaitingReview: 0, recent: [] }} days={30} timezone="Europe/Warsaw" delayMinutes={0} />);
    expect(screen.getByText(/Brak zgłoszeń prawdziwych wiadomości w tym okresie/)).toBeInTheDocument();
    rerender(<TeamReportsCard reports={null} days={30} timezone="Europe/Warsaw" delayMinutes={0} />);
    expect(screen.getByText(/Nie udało się wczytać zgłoszeń/)).toBeInTheDocument();
  });
});
