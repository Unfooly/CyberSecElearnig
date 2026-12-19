import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DashboardCompliance, DashboardEvidence, DepartmentLeague } from '@/lib/dashboard-standing-types';
import ComplianceCard, { trainingBadge } from './ComplianceCard';
import DepartmentLeagueCard from './DepartmentLeagueCard';
import EvidenceView from './EvidenceView';
import {
  COMPLETION_VS_COMPLIANCE,
  COMPLIANCE_VS_COMPLETION,
  EVIDENCE_DISCLAIMER,
  FORBIDDEN_PHRASES,
  IN_UNFOOLY,
  MANAGEMENT_EVIDENCE_NOTE,
  managementSummary,
  NIS2_BAR_NOTE,
  NORMS,
  SAME_SCOPE_NOTE,
} from './compliance-copy';
import { MANAGEMENT_SETUP } from './risk-groups-copy';
import { TABS } from './DashboardView';

afterEach(cleanup);

const league = (overrides: Partial<DepartmentLeague> = {}): DepartmentLeague => ({
  quarter: { label: 'Q4', year: 2026, from: '2026-09-30T22:00:00.000Z', to: '2026-12-31T23:00:00.000Z' },
  enabled: true,
  minDepartmentSize: 5,
  minDepartments: 2,
  departments: [
    { departmentId: 'it', name: 'IT', people: 5, pointsPerPerson: 120 },
    { departmentId: 'sales', name: 'Sprzedaż', people: 12, pointsPerPerson: 60 },
  ],
  ...overrides,
});

const compliance: DashboardCompliance = {
  scopePeople: 15,
  covered: 7,
  rate: 46,
  norms: (['NIS2', 'RODO', 'ISO27001', 'DORA', 'INTERNAL'] as const).map((code) => ({ code, rate: 46 })),
  management: { boardPath: { id: 'p9', name: 'NIS2 dla zarządu' }, people: 5, completed: 3 },
};

describe('Liga działów (D-240)', () => {
  it('ranking po punktach na osobę z liczbą osób działu; kwartał z rokiem w nagłówku; zasady punktów (bez wyników) w dymku', () => {
    render(<DepartmentLeagueCard league={league()} />);
    const card = screen.getByRole('region', { name: 'Liga działów' });
    expect(within(card).getByText('Najwyżej punktowane zespoły (Q4 2026)')).toBeInTheDocument();
    const rows = within(screen.getByRole('list', { name: 'Ranking działów, Q4 2026' })).getAllByRole('listitem');
    // Makieta 1:1 (D-314): „1. IT ... 5 os. • 120 pkt/os” wizualnie, pełne zdanie dla czytnika.
    expect(rows[0]).toHaveTextContent(/^1\.IT5 os\. • 120 pkt\/os5 osób, 120 punktów na osobę$/);
    expect(rows[1]).toHaveTextContent(/^2\.Sprzedaż12 os\. • 60 pkt\/os12 osób, 60 punktów na osobę$/);
    expect(within(rows[0]).getByText('5 os. • 120 pkt/os')).toHaveAttribute('aria-hidden', 'true');
    expect(within(rows[0]).getByText(/punktów na osobę/)).toHaveClass('sr-only');
    // Bez paska w wierszu (makieta) - liczba punktów jest jedynym sygnałem.
    expect(rows[0].querySelector('[style]')).toBeNull();
    // D-343: lider na neutralnym tle i półgruby (numer „1.” zostaje), drugie miejsce bez kreski nad sobą.
    expect(rows[0]).toHaveAttribute('data-leader', 'true');
    expect(rows[0]).toHaveClass('bg-hover', 'font-semibold');
    expect(rows[0]).not.toHaveClass('bg-accent-soft');
    expect(rows[1]).not.toHaveAttribute('data-leader');
    expect(rows[1]).not.toHaveClass('border-t');
    // Zasady punktów tylko w dymku „i”.
    expect(card).not.toHaveTextContent('100 punktów za każde ukończone szkolenie');
    fireEvent.click(within(card).getByRole('button', { name: 'Liga działów: zasady punktów' }));
    const tip = within(card).getByRole('tooltip');
    expect(tip).toHaveTextContent('100 punktów za każde ukończone szkolenie w tym kwartale, na osobę');
    expect(tip).toHaveTextContent('Działy od 5 aktywnych osób.');
    expect(card).not.toHaveTextContent(/\+50|wynik 100% \(/);
  });

  it('bez kafelków organizacji pod listą (D-313: osiągnięcia, easter eggi, serie nie dotyczą ligi)', () => {
    render(<DepartmentLeagueCard league={league()} />);
    const card = screen.getByRole('region', { name: 'Liga działów' });
    expect(card).not.toHaveTextContent(/Easter eggi|Serie 7\+ dni|Osiągnięcia/);
    fireEvent.click(within(card).getByRole('button', { name: 'Liga działów: zasady punktów' }));
    expect(within(card).getByRole('tooltip').textContent?.trim()).toMatch(/Działy od 5\s+aktywnych osób\.$/);
  });

  it('ranking wyłączony w Ustawieniach: notka z linkiem, bez rankingu', () => {
    render(<DepartmentLeagueCard league={league({ enabled: false, departments: [] })} />);
    expect(screen.getByText(/Ranking wyłączony w Ustawieniach/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Przejdź do Ustawień' })).toHaveAttribute('href', '/dashboard/settings?sekcja=pracownicy');
    expect(screen.queryByRole('list', { name: /Ranking działów/ })).not.toBeInTheDocument();
  });

  it('mniej niż 2 działy od 5 osób: pusty stan mówi, kiedy liga się pojawi; błąd API - komunikat', () => {
    render(<DepartmentLeagueCard league={league({ departments: [] })} />);
    expect(screen.getByText(/Liga pojawi się, gdy co najmniej 2 działy będą miały po 5 lub więcej aktywnych osób/)).toBeInTheDocument();
    cleanup();
    render(<DepartmentLeagueCard league={null} />);
    expect(screen.getByText(/Nie udało się wczytać ligi działów/)).toBeInTheDocument();
  });
});

describe('Zgodność i audyt (D-240)', () => {
  const normButton = (name: RegExp) => within(screen.getByRole('list', { name: 'Normy i regulacje' })).getByRole('button', { name });

  it('plakietka normy mówi o szkoleniach, nigdy o zgodności (decyzja właściciela, D-349): 100% / od 81% / niżej', () => {
    expect([0, 46, 80, 81, 99, 99.9, 100].map(trainingBadge)).toEqual([
      'Braki w szkoleniach',
      'Braki w szkoleniach',
      'Braki w szkoleniach',
      'Prawie komplet',
      'Prawie komplet',
      'Prawie komplet',
      'Komplet szkoleń',
    ]);
    render(<ComplianceCard compliance={compliance} />);
    expect(document.body).not.toHaveTextContent(/niezgodn/i);
  });

  it('pięć norm (nazwa, odwołanie do przepisu, plakietka, procent w pierścieniu, liczba osób i przycisk „Szczegóły” - makieta 1:1, D-349), nic nie wybrane na starcie', () => {
    render(<ComplianceCard compliance={compliance} />);
    const list = within(screen.getByRole('list', { name: 'Normy i regulacje' }));
    const people = '7/15 osób z kompletem szkoleń';
    expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      `NIS2 / KSCart. 20 ust. 2, art. 21 ust. 2 lit. g (szkolenia i świadomość)Braki w szkoleniach46%${people}Kierownictwo: 3/5 ukończyły ścieżkę NIS2Szczegóły`,
      `RODOart. 32, art. 39 ust. 1 lit. b (szkolenia i świadomość)Braki w szkoleniach46%${people}Szczegóły`,
      `ISO 27001załącznik A.6.3 (świadomość i edukacja)Braki w szkoleniach46%${people}Szczegóły`,
      `DORAart. 13 ust. 6 (szkolenia ICT dla personelu)Braki w szkoleniach46%${people}Szczegóły`,
      `Polityka wewnętrznacoroczne odświeżenie szkoleńBraki w szkoleniach46%${people}Szczegóły`,
    ]);
    for (const item of list.getAllByRole('listitem')) expect(item.querySelector('svg[data-ring]')).not.toBeNull();
    const buttons = list.getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Szczegóły: NIS2 / KSC',
      'Szczegóły: RODO',
      'Szczegóły: ISO 27001',
      'Szczegóły: DORA',
      'Szczegóły: Polityka wewnętrzna',
    ]);
    for (const button of buttons) {
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(button).not.toHaveAttribute('aria-controls');
    }
    expect(document.getElementById('compliance-detail')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByText(/Wybierz normy firmy/)).toBeNull();
    // D-314: pakiet dowodów to główne CTA nagłówka zakładki „Zgodność i audyt” (i pozycja panelu materiałów), nie link w karcie.
    expect(screen.queryByRole('link', { name: 'Pobierz pakiet dowodów' })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Status wymogów regulacyjnych' })).toBeInTheDocument();
    // D-305: dymek „i” - jedno zdanie, czym pasek różni się od „Ukończenia szkoleń”.
    fireEvent.click(screen.getByRole('button', { name: 'Status wymogów regulacyjnych: co oznacza wskaźnik' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent(COMPLIANCE_VS_COMPLETION);
  });

  it('brak danych - kreska dla oka i „brak danych” dla czytnika, bez procentu; opis paska po rozwinięciu; błąd API - komunikat', () => {
    render(<ComplianceCard compliance={{ ...compliance, scopePeople: 0, covered: 0, rate: null, norms: compliance.norms.map((norm) => ({ ...norm, rate: null })) }} />);
    const rodo = normButton(/RODO/);
    const tile = rodo.closest('li')!;
    expect(tile).not.toHaveTextContent('%');
    expect(tile.querySelector('[data-training-badge]')).toBeNull();
    expect(within(tile).getByText('brak danych')).toHaveClass('sr-only');
    expect(within(tile).getByText('–')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(rodo);
    expect(screen.getByRole('region', { name: 'RODO' })).toHaveTextContent(/Pasek pojawi się, gdy w organizacji będą aktywne osoby/);
    cleanup();
    render(<ComplianceCard compliance={null} />);
    expect(screen.getByText(/Nie udało się wczytać danych o szkoleniach wymaganych/)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Normy i regulacje' })).toBeNull();
  });

  it('klik normy rozwija szczegóły (region nazwany tytułem normy, bez aria-live), drugi klik zwija, klik innej normy przełącza', () => {
    render(<ComplianceCard compliance={compliance} />);
    const nis2 = normButton(/NIS2 \/ KSC/);
    fireEvent.click(nis2);
    expect(nis2).toHaveAttribute('aria-expanded', 'true');
    expect(nis2).toHaveAttribute('aria-controls', 'compliance-detail');
    const panel = screen.getByRole('region', { name: 'NIS2 i ustawa o KSC' });
    expect(panel).toHaveAttribute('id', 'compliance-detail');
    expect(panel).toHaveAttribute('aria-labelledby', 'compliance-detail-title');
    expect(panel).not.toHaveAttribute('aria-live');
    expect(panel).toHaveTextContent('UE · dyrektywa');
    expect(panel).toHaveTextContent('Szkolenia kierownictwa oraz cyberhigiena i szkolenia pracowników (art. 20 ust. 2 i art. 21 ust. 2 lit. g dyrektywy NIS2).');
    expect(panel).toHaveTextContent(IN_UNFOOLY);
    expect(panel).not.toHaveTextContent('nie pokazujemy');
    // D-241: wyjaśnienie, czego dotyczy pasek (NIS2 - osobno kierownictwo).
    expect(panel).toHaveTextContent('Pasek: 46% osób (7 z 15) ma ukończone wszystkie obowiązkowe szkolenia.');
    expect(panel).toHaveTextContent(NIS2_BAR_NOTE);
    expect(panel).toHaveTextContent(SAME_SCOPE_NOTE);

    // Inna norma: przełącza szczegóły, poprzednia zwinięta; bez notki NIS2.
    const rodo = normButton(/RODO/);
    fireEvent.click(rodo);
    expect(nis2).toHaveAttribute('aria-expanded', 'false');
    expect(rodo).toHaveAttribute('aria-expanded', 'true');
    const rodoPanel = screen.getByRole('region', { name: 'RODO' });
    expect(rodoPanel).toHaveTextContent('art. 39 ust. 1 lit. b');
    expect(rodoPanel).not.toHaveTextContent(NIS2_BAR_NOTE);
    expect(rodoPanel).not.toHaveTextContent('Kierownictwo:');
    fireEvent.click(normButton(/Polityka wewnętrzna/));
    expect(screen.getByRole('region', { name: 'Polityka wewnętrzna' })).toHaveTextContent(
      'Daty ukończeń w pakiecie pokazują, kto przeszedł szkolenie w ostatnich 12 miesiącach.',
    );

    // Drugi klik tej samej normy zwija szczegóły.
    const internal = normButton(/Polityka wewnętrzna/);
    fireEvent.click(internal);
    expect(internal).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('compliance-detail')).toBeNull();
  });

  it('wiersz kierownictwa (D-241) zawsze pod normami: X z Y; bez ścieżki zarządu - „Wskaż ścieżkę” do Przypisań; bez kierownictwa - do Zespołu; 1 osoba - „z 1 osoby”', () => {
    render(<ComplianceCard compliance={compliance} />);
    const line = () => document.querySelector('[data-management-line]');
    expect(line()).toHaveTextContent('Kierownictwo: 3/5 ukończyły ścieżkę NIS2');
    expect(line()).toHaveAttribute('data-management-line', 'open');
    fireEvent.click(normButton(/DORA/));
    // Wiersz nie należy do szczegółów normy; pełne zdanie z nazwą ścieżki tylko w szczegółach NIS2 (D-349).
    expect(screen.getByRole('region', { name: 'DORA' })).not.toHaveTextContent('Kierownictwo:');
    expect(line()).toBeInTheDocument();
    fireEvent.click(normButton(/NIS2/));
    expect(screen.getByRole('region', { name: 'NIS2 i ustawa o KSC' })).toHaveTextContent('Kierownictwo: 3 z 5 osób ukończyły ścieżkę „NIS2 dla zarządu”.');
    cleanup();

    // Wszyscy ukończyli - wiersz zielony zamiast ostrzeżenia.
    render(<ComplianceCard compliance={{ ...compliance, management: { boardPath: { id: 'p', name: 'Zarząd' }, people: 5, completed: 5 } }} />);
    expect(line()).toHaveAttribute('data-management-line', 'done');
    expect(line()).toHaveClass('text-success-ink');
    cleanup();

    render(<ComplianceCard compliance={{ ...compliance, management: { boardPath: null, people: 4, completed: 0 } }} />);
    expect(screen.getByText('Kierownictwo: brak ścieżki NIS2')).toBeInTheDocument();
    const setPath = screen.getByRole('link', { name: 'Wskaż ścieżkę NIS2 dla zarządu w Szkoleniach' });
    expect(setPath).toHaveAttribute('href', '/dashboard/assignments');
    expect(setPath).toHaveTextContent('Wskaż ścieżkę');
    expect(screen.queryByText(/Kierownictwo: \d/)).toBeNull();
    cleanup();

    render(<ComplianceCard compliance={{ ...compliance, management: { boardPath: { id: 'p', name: 'Zarząd' }, people: 0, completed: 0 } }} />);
    const mark = screen.getByRole('link', { name: 'Oznacz kierownictwo w zakładce Zespół' });
    expect(mark).toHaveAttribute('href', '/dashboard/users');
    expect(mark).toHaveTextContent('Oznacz kierownictwo');
    expect(screen.queryByText(/Kierownictwo: \d/)).toBeNull();
    cleanup();

    render(<ComplianceCard compliance={{ ...compliance, management: { boardPath: { id: 'p', name: 'Zarząd' }, people: 1, completed: 0 } }} />);
    expect(line()).toHaveTextContent('Kierownictwo: 0/1 ukończyło ścieżkę NIS2');
    fireEvent.click(normButton(/NIS2/));
    expect(screen.getByRole('region', { name: 'NIS2 i ustawa o KSC' })).toHaveTextContent('Kierownictwo: 0 z 1 osoby ukończyło ścieżkę „Zarząd”.');
  });

  it('wiersz kierownictwa: czasownik zgadza się z liczbą ukończonych (1, 2-4, 5+, 12-14, 22)', () => {
    expect(managementSummary(1, 5, 'Z')).toBe('Kierownictwo: 1 z 5 osób ukończyła ścieżkę „Z”.');
    expect(managementSummary(3, 5, 'Z')).toBe('Kierownictwo: 3 z 5 osób ukończyły ścieżkę „Z”.');
    expect(managementSummary(5, 7, 'Z')).toBe('Kierownictwo: 5 z 7 osób ukończyło ścieżkę „Z”.');
    expect(managementSummary(12, 20, 'Z')).toBe('Kierownictwo: 12 z 20 osób ukończyło ścieżkę „Z”.');
    expect(managementSummary(22, 30, 'Z')).toBe('Kierownictwo: 22 z 30 osób ukończyły ścieżkę „Z”.');
  });

  it('klawiatura: normy to zwykłe przyciski w kolejności Tab, Enter/Spacja działają jak klik (natywny button)', () => {
    render(<ComplianceCard compliance={compliance} />);
    for (const button of within(screen.getByRole('list', { name: 'Normy i regulacje' })).getAllByRole('button')) {
      expect(button.tagName).toBe('BUTTON');
      expect(button).toHaveAttribute('type', 'button');
      expect(button).not.toHaveAttribute('tabindex');
    }
  });
});

const evidence = (overrides: Partial<DashboardEvidence> = {}): DashboardEvidence => ({
  organizationName: 'Firma Testowa',
  timezone: 'Europe/Warsaw',
  generatedAt: '2026-12-01T09:30:00.000Z',
  periodDays: 365,
  from: '2025-12-01T09:30:00.000Z',
  visibilityDelayMinutes: 60,
  coverage: { scopePeople: 15, covered: 7, rate: 46 },
  completions: {
    rows: [{ name: 'Ola Mała', departmentName: 'IT', courseTitle: 'Wyłudzone hasło', completedAt: '2026-11-30T23:30:00.000Z' }],
    total: 1,
    truncated: false,
    limit: 5000,
  },
  campaigns: {
    minDelivered: 3,
    rows: [
      { campaignId: 'c1', name: 'Kurier', windowStart: '2026-11-02T08:00:00.000Z', windowEnd: '2026-11-04T08:00:00.000Z', delivered: 12, clickRate: 16.7, submitRate: 8.3, reportRate: 41.7 },
      { campaignId: 'c2', name: 'Mała kampania', windowStart: '2026-10-02T08:00:00.000Z', windowEnd: '2026-10-02T12:00:00.000Z', delivered: null, clickRate: null, submitRate: null, reportRate: null },
    ],
  },
  paths: [{ pathId: 'p1', name: 'Start w firmie', enrolled: 4, certificatesValid: 2 }],
  management: {
    boardPath: { id: 'p2', name: 'NIS2 dla zarządu' },
    rows: [
      { name: 'Anna Prezes', departmentName: 'Zarząd', certificateNumber: 'UNF-2026-ABCD2345', completedAt: '2026-11-30T23:30:00.000Z' },
      { name: 'Bogdan Członek', departmentName: null, certificateNumber: null, completedAt: '2026-11-20T10:00:00.000Z' },
      { name: 'prezes@firma.pl', departmentName: 'Zarząd', certificateNumber: null, completedAt: null },
    ],
  },
  ...overrides,
});

describe('Pakiet dowodów (D-240)', () => {
  it('logo organizacji (D-358): obraz z naszego originu obok nazwy, dekoracyjny (nazwa stoi obok); bez logo - sama nazwa', () => {
    const { container, unmount } = render(<EvidenceView evidence={evidence()} logoHash="0123456789abcdef" />);
    const image = container.querySelector('section[aria-labelledby="evidence-org"] img, [aria-labelledby="evidence-org"] img');
    expect(image).toHaveAttribute('src', '/api/organization/logo?v=0123456789abcdef');
    expect(image).toHaveAttribute('alt', '');
    // Obraz, który się nie wczytał, znika (na wydruku nie zostaje ikona zepsutego obrazka).
    fireEvent.error(image as Element);
    expect(container.querySelector('img')).toBeNull();
    unmount();

    const plain = render(<EvidenceView evidence={evidence()} />);
    expect(plain.container.querySelector('img')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Firma Testowa' })).toBeInTheDocument();
  });

  it('nagłówek: organizacja, data, okres, zakres, zastrzeżenie; przycisk druku i przełącznik okresu pakietu', () => {
    render(<EvidenceView evidence={evidence()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Pakiet dowodów szkoleń' })).toBeInTheDocument();
    const header = screen.getByRole('region', { name: 'Firma Testowa' });
    expect(header).toHaveTextContent('Data sporządzenia1 grudnia 2026');
    expect(header).toHaveTextContent('Okres1 grudnia 2025 - 1 grudnia 2026');
    expect(header).toHaveTextContent('15 aktywnych osób');
    expect(header).toHaveTextContent('Wszystkie obowiązkowe szkolenia ukończyło 7 osób (46%)');
    expect(header).toHaveTextContent('Pakiet pomaga udokumentować szkolenia; nie jest oceną zgodności i nie zastępuje audytu.');
    expect(screen.getByRole('button', { name: 'Drukuj / zapisz PDF' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '12 mies.' })).toHaveAttribute('href', '/dashboard/evidence?days=365');
    expect(screen.getByRole('link', { name: '12 mies.' })).toHaveAttribute('aria-current', 'page');
  });

  it('sekcje: ukończenia (data w strefie organizacji), kampanie (agregaty, poniżej progu bez wyników), ścieżki; tabele przewijane z klawiatury', () => {
    render(<EvidenceView evidence={evidence()} />);
    const completions = screen.getByRole('table', { name: 'Ukończenia szkoleń' });
    // 30.11 23:30 UTC = 1 grudnia w Warszawie.
    expect(within(completions).getAllByRole('row')[1]).toHaveTextContent('Ola MałaITWyłudzone hasło01.12.2026');
    const scroller = screen.getByRole('group', { name: 'Ukończenia szkoleń - tabela przewijana' });
    expect(scroller).toHaveAttribute('tabindex', '0');
    expect(scroller).toContainElement(completions);
    const campaigns = screen.getByRole('table', { name: 'Symulacje phishingu' });
    const [, full, hidden] = within(campaigns).getAllByRole('row');
    expect(full).toHaveTextContent('Kurier02.11.2026 - 04.11.2026');
    expect(full).toHaveTextContent('1216,7%8,3%41,7%');
    expect(hidden).toHaveTextContent('poniżej 3 dostarczonych wiadomości - bez wyników');
    expect(screen.getByRole('region', { name: 'Symulacje phishingu' })).toHaveTextContent('Dane z opóźnieniem do 1 h');
    expect(within(screen.getByRole('table', { name: 'Ścieżki szkoleń i certyfikaty' })).getAllByRole('row')[1]).toHaveTextContent('Start w firmie42');
    expect(document.body.textContent).not.toMatch(/wynik quizu|punkt/i);
  });

  it('puste stany i lista skrócona', () => {
    render(
      <EvidenceView
        evidence={evidence({ completions: { rows: [], total: 0, truncated: false, limit: 5000 }, campaigns: { minDelivered: 3, rows: [] }, paths: [] })}
      />,
    );
    expect(screen.getByText(/Brak ukończonych szkoleń w tym okresie/)).toBeInTheDocument();
    expect(screen.getByText(/Brak kampanii phishingowych w tym okresie/)).toBeInTheDocument();
    expect(screen.getByText(/Brak ścieżek szkoleń/)).toBeInTheDocument();
    cleanup();
    render(<EvidenceView evidence={evidence({ completions: { ...evidence().completions, total: 7000, truncated: true } })} />);
    expect(screen.getByRole('note')).toHaveTextContent('Lista skrócona: pokazujemy 5000 najnowszych z 7000 ukończeń.');
  });

  it('ścieżka NIS2 dla zarządu (D-241): osoba, dział, numer ważnego certyfikatu, data w strefie organizacji albo „brak ukończenia”', () => {
    render(<EvidenceView evidence={evidence()} />);
    const section = screen.getByRole('region', { name: 'Ścieżka NIS2 dla zarządu' });
    expect(section).toHaveTextContent('ukończenie ścieżki „NIS2 dla zarządu” · ukończyło 2 z 3');
    const rows = within(within(section).getByRole('table', { name: 'Ścieżka NIS2 dla zarządu' })).getAllByRole('row');
    expect(within(rows[0]).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Osoba', 'Dział', 'Numer certyfikatu', 'Data ukończenia']);
    // 30.11 23:30 UTC = 1 grudnia w Warszawie.
    expect(rows[1]).toHaveTextContent('Anna PrezesZarządUNF-2026-ABCD234501.12.2026');
    expect(rows[2]).toHaveTextContent('Bogdan CzłonekBez działucertyfikat jeszcze niepobrany20.11.2026');
    expect(rows[3]).toHaveTextContent('prezes@firma.plZarząd-brak ukończenia');
    expect(within(section).getByRole('group', { name: 'Ścieżka NIS2 dla zarządu - tabela przewijana' })).toHaveAttribute('tabindex', '0');
  });

  it('ścieżka NIS2 dla zarządu: bez wskazanej ścieżki - odnośniki do Przypisań i Zespołu; bez kierownictwa - do Zespołu', () => {
    render(<EvidenceView evidence={evidence({ management: { boardPath: null, rows: [] } })} />);
    let section = screen.getByRole('region', { name: 'Ścieżka NIS2 dla zarządu' });
    expect(section).toHaveTextContent('Nie wskazano ścieżki NIS2 dla zarządu.');
    expect(within(section).getByRole('link', { name: 'Wskaż ją w Szkoleniach' })).toHaveAttribute('href', '/dashboard/assignments');
    expect(within(section).getByRole('link', { name: 'Zespół' })).toHaveAttribute('href', '/dashboard/users');
    cleanup();
    render(<EvidenceView evidence={evidence({ management: { boardPath: { id: 'p', name: 'Zarząd' }, rows: [] } })} />);
    section = screen.getByRole('region', { name: 'Ścieżka NIS2 dla zarządu' });
    expect(within(section).getByRole('link', { name: 'Oznacz kierownictwo w zakładce Zespół' })).toHaveAttribute('href', '/dashboard/users');
    expect(within(section).queryByRole('table')).toBeNull();
  });
});

describe('Zakazane sformułowania (decyzja właściciela, D-240)', () => {
  const allCopy = [
    // Podtytuły zakładek dashboardu (D-314 PR 7) - makieta „Stan spełnienia wymagań…” zastąpiona neutralnym opisem.
    ...TABS.map((tab) => tab.subtitle),
    COMPLETION_VS_COMPLIANCE,
    COMPLIANCE_VS_COMPLETION,
    IN_UNFOOLY,
    SAME_SCOPE_NOTE,
    EVIDENCE_DISCLAIMER,
    NIS2_BAR_NOTE,
    MANAGEMENT_EVIDENCE_NOTE,
    managementSummary(3, 5, 'NIS2 dla zarządu'),
    ...Object.values(MANAGEMENT_SETUP).map((setup) => setup.text),
    ...NORMS.flatMap((norm) => [norm.name, norm.title, norm.tagLong, norm.requires, norm.note ?? '']),
  ];
  const forbidden = (text: string) => FORBIDDEN_PHRASES.filter((pattern) => pattern.test(text));

  it('kontrola testu: wzorce łapią odmiany i zaprzeczenia', () => {
    for (const bad of [
      'Unfooly zapewnia zgodność z NIS2',
      'zapewniamy pełną zgodność',
      'pomoże zapewnić zgodność',
      'certyfikat zgodności ISO',
      'nie stanowi certyfikatu zgodności',
      'z certyfikatem  zgodności',
      'gwarantujemy zgodność',
      'gwarancja pełnej zgodności',
      'Firma spełnia wymogi RODO',
      'spełniamy wymagania',
      'spełnić wymogi',
    ]) {
      expect(forbidden(bad), bad).not.toEqual([]);
    }
    // Dozwolone sformułowania.
    for (const ok of ['pomaga udokumentować szkolenia', 'dowody szkoleń', 'nie jest oceną zgodności']) expect(forbidden(ok), ok).toEqual([]);
  });

  it('teksty karty, panelu i pakietu (z zastrzeżeniem) nie obiecują zgodności', () => {
    for (const text of allCopy) expect(forbidden(text), text).toEqual([]);
    expect(IN_UNFOOLY).toMatch(/[Pp]omaga udokumentować/);
    expect(IN_UNFOOLY).toMatch(/[Dd]owody szkoleń/);
    expect(EVIDENCE_DISCLAIMER).toBe('Pakiet pomaga udokumentować szkolenia; nie jest oceną zgodności i nie zastępuje audytu.');
  });

  it('cały wyrenderowany tekst karty (szczegóły każdej normy, każdy stan wiersza kierownictwa) i strony pakietu', () => {
    for (const management of [compliance.management, { boardPath: null, people: 4, completed: 0 }, { boardPath: { id: 'p', name: 'Zarząd' }, people: 0, completed: 0 }]) {
      const { container } = render(<ComplianceCard compliance={{ ...compliance, management }} />);
      expect(forbidden(container.textContent ?? '')).toEqual([]);
      const list = screen.getByRole('list', { name: 'Normy i regulacje' });
      for (const norm of NORMS) {
        fireEvent.click(within(list).getByRole('button', { name: new RegExp(norm.name.replace('/', '\\/')) }));
        // Szczegóły są w DOM dopiero po kliknięciu - sprawdzamy, że to właśnie ta norma.
        expect(screen.getByRole('region', { name: norm.title })).toHaveTextContent(norm.requires);
        expect(forbidden(container.textContent ?? '')).toEqual([]);
      }
      // Etykiety dostępne (aria-label linków wiersza kierownictwa) też nie obiecują zgodności.
      for (const link of screen.queryAllByRole('link')) expect(forbidden(link.getAttribute('aria-label') ?? '')).toEqual([]);
      cleanup();
    }
    const page = render(<EvidenceView evidence={evidence()} />);
    expect(page.container).toHaveTextContent(EVIDENCE_DISCLAIMER);
    expect(forbidden(page.container.textContent ?? '')).toEqual([]);
    // Sekcja zarządu (D-241) - z danymi i w obu pustych stanach.
    for (const management of [evidence().management, { boardPath: null, rows: [] }, { boardPath: { id: 'p', name: 'Zarząd' }, rows: [] }]) {
      cleanup();
      render(<EvidenceView evidence={evidence({ management })} />);
      const section = screen.getByRole('region', { name: 'Ścieżka NIS2 dla zarządu' });
      expect(section).toHaveTextContent(MANAGEMENT_EVIDENCE_NOTE);
      expect(forbidden(section.textContent ?? '')).toEqual([]);
    }
  });
});
