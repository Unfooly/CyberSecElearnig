import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DashboardCompliance, DashboardEvidence, DepartmentLeague } from '@/lib/dashboard-standing-types';
import ComplianceCard, { coverageBarClass, isUniform } from './ComplianceCard';
import AchievementsCard from './AchievementsCard';
import EvidenceView from './EvidenceView';
import {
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
  totals: { achievements: 7, easterEggs: 2, streaks: null },
  ...overrides,
});

const compliance: DashboardCompliance = {
  scopePeople: 15,
  covered: 7,
  rate: 46,
  norms: (['NIS2', 'RODO', 'ISO27001', 'DORA', 'INTERNAL'] as const).map((code) => ({ code, rate: 46 })),
  management: { boardPath: { id: 'p9', name: 'NIS2 dla zarządu' }, people: 5, completed: 3 },
};

describe('Osiągnięcia zespołu (D-240, D-281 - zamiast osobnej karty ligi)', () => {
  it('kafelki organizacji: osiągnięcia, easter eggi; serie bez liczby - „wkrótce”; kwartał; metodyka pod „i”', () => {
    render(<AchievementsCard league={league()} />);
    const card = screen.getByRole('region', { name: /Osiągnięcia zespołu/ });
    expect(card).toHaveTextContent(/Osiągnięcia7/);
    expect(card).toHaveTextContent(/Easter eggi2/);
    expect(card).toHaveTextContent(/Serie 7\+ dniwkrótce/);
    expect(within(card).getByText('Q4')).toBeInTheDocument();
    // Ranking działów nie jest już osobną listą - punkty są w tabeli działów.
    expect(screen.queryByRole('list', { name: /Ranking działów/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Jak liczymy osiągnięcia' }));
    expect(card).toHaveTextContent('bez osiągnięć za wynik lub jakość rozwiązania');
  });

  it('ranking wyłączony w Ustawieniach: zdanie z linkiem; błąd API - komunikat', () => {
    render(<AchievementsCard league={league({ enabled: false, departments: [] })} />);
    expect(screen.getByText(/Ranking działów jest wyłączony/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Przejdź do Ustawień' })).toHaveAttribute('href', '/dashboard/settings');
    cleanup();
    render(<AchievementsCard league={null} />);
    expect(screen.getByText(/Nie udało się wczytać osiągnięć/)).toBeInTheDocument();
  });
});

describe('Zgodność i audyt (D-240)', () => {
  it('ten sam wynik każdej normy (D-281): jeden pasek nad listą norm, kafelki bez pasków; zapowiedź wyboru norm; link do pakietu dowodów', () => {
    render(<ComplianceCard compliance={compliance} />);
    expect(isUniform(compliance)).toBe(true);
    const single = document.querySelector('[data-single-bar]') as HTMLElement;
    expect(single).toHaveTextContent('Wszystkie normy: 7 z 15 osób ma ukończone obowiązkowe szkolenia');
    expect(single).toHaveTextContent('46%');
    expect(single.querySelector('[data-bar]')).toHaveClass('bg-warning');
    const tabs = within(screen.getByRole('tablist', { name: 'Normy i regulacje' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'UENIS2 / KSCart. 21 ust. 2 lit. g',
      'UERODOart. 32, art. 39 ust. 1 lit. b',
      'ISOISO 27001załącznik A.6.3',
      'UEDORAart. 13 ust. 6',
      'FIRMAPolityka wewnętrznaroczne odświeżenie',
    ]);
    expect(document.querySelectorAll('[role="tab"] [data-bar]')).toHaveLength(0);
    expect(screen.getByText('Wybór norm firmy - wkrótce w Ustawieniach.')).toHaveClass('sr-only');
    expect(screen.getByText('Wybierz normy firmy').closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Pobierz pakiet dowodów' })).toHaveAttribute('href', '/dashboard/evidence');
  });

  it('różne wyniki norm: pasek w każdym kafelku, bez wspólnego paska; zdanie o pasku w panelu', () => {
    const mixed = { ...compliance, norms: compliance.norms.map((norm, index) => ({ ...norm, rate: index === 0 ? 46 : 92 })) };
    expect(isUniform(mixed)).toBe(false);
    render(<ComplianceCard compliance={mixed} />);
    expect(document.querySelector('[data-single-bar]')).toBeNull();
    const tabs = screen.getAllByRole('tab');
    expect(tabs[0]).toHaveTextContent('46%');
    expect(tabs[1]).toHaveTextContent('92%');
    expect(tabs[1].querySelector('[data-bar]')).toHaveClass('bg-success');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Pasek: 46% osób (7 z 15) ma ukończone wszystkie obowiązkowe szkolenia.');
  });

  it('kolor paska wg progu (poniżej 50 - ostrzeżenie, 50-89 - akcent, od 90 - sukces); brak danych - myślnik dla oka i „brak danych” dla czytnika', () => {
    expect([coverageBarClass(49), coverageBarClass(50), coverageBarClass(89), coverageBarClass(90), coverageBarClass(100)]).toEqual([
      'bg-warning',
      'bg-accent',
      'bg-accent',
      'bg-success',
      'bg-success',
    ]);
    render(<ComplianceCard compliance={{ ...compliance, scopePeople: 0, covered: 0, rate: null, norms: compliance.norms.map((norm) => ({ ...norm, rate: null })) }} />);
    const single = document.querySelector('[data-single-bar]') as HTMLElement;
    expect(single).not.toHaveTextContent('%');
    expect(within(single).getByText('brak danych')).toHaveClass('sr-only');
    expect(within(single).getByText('-')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText(/Pasek pojawi się, gdy w organizacji będą aktywne osoby/)).toBeInTheDocument();
    cleanup();
    render(<ComplianceCard compliance={null} />);
    expect(screen.getByText(/Nie udało się wczytać danych o szkoleniach wymaganych/)).toBeInTheDocument();
  });

  it('panel: domyślnie NIS2 (art. 20 ust. 2 i art. 21 ust. 2 lit. g dyrektywy NIS2, linia kierownictwa); wzorzec zakładek bez aria-live', () => {
    render(<ComplianceCard compliance={compliance} />);
    const nis2 = screen.getByRole('tab', { name: /NIS2 \/ KSC/ });
    expect(nis2).toHaveAttribute('aria-selected', 'true');
    expect(nis2).toHaveAttribute('tabindex', '0');
    expect(nis2).toHaveAttribute('aria-controls', 'compliance-detail');
    expect(nis2).not.toHaveAttribute('aria-expanded');
    expect(screen.getByRole('tab', { name: /RODO/ })).toHaveAttribute('tabindex', '-1');
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('id', 'compliance-detail');
    expect(panel).toHaveAttribute('aria-labelledby', nis2.id);
    expect(panel).not.toHaveAttribute('aria-live');
    expect(panel).toHaveTextContent('NIS2 i ustawa o KSC');
    expect(panel).toHaveTextContent('Szkolenia kierownictwa oraz cyberhigiena i szkolenia pracowników (art. 20 ust. 2 i art. 21 ust. 2 lit. g dyrektywy NIS2).');
    expect(panel).not.toHaveTextContent('nie pokazujemy');
    // D-241: linia kierownictwa (X z Y, nazwa ścieżki) i wyjaśnienie, czego dotyczy pasek.
    expect(panel).toHaveTextContent('Kierownictwo: 3 z 5 osób ma ukończoną ścieżkę NIS2 dla zarządu („NIS2 dla zarządu”).');
    // Metodyka paska (zakres, NIS2) pod „i” przy tytule (D-281), nie w panelu; na wydruku ten sam tekst wprost (dymek się nie drukuje).
    fireEvent.click(screen.getByRole('button', { name: 'Jak liczymy pasek zgodności' }));
    const [tip, printed] = screen.getAllByText(/Pasek to odsetek aktywnych osób \(15\)/);
    expect(tip).toBeVisible();
    expect(tip).toHaveTextContent(NIS2_BAR_NOTE);
    expect(tip).toHaveTextContent(SAME_SCOPE_NOTE);
    expect(printed).toHaveAttribute('data-print-method');
    expect(printed).toHaveClass('hidden', 'print:block');
    expect(printed).toHaveTextContent(NIS2_BAR_NOTE);
  });

  it('panel NIS2 (D-241): bez ścieżki zarządu - odnośnik do Przypisań; bez kierownictwa - do Zespołu; 1 osoba - „z 1 osoby”; inne normy bez linii', () => {
    render(<ComplianceCard compliance={{ ...compliance, management: { boardPath: null, people: 4, completed: 0 } }} />);
    let panel = screen.getByRole('tabpanel');
    expect(within(panel).getByRole('link', { name: 'Wskaż ścieżkę NIS2 dla zarządu w Przypisaniach' })).toHaveAttribute('href', '/dashboard/assignments');
    expect(panel).not.toHaveTextContent(/Kierownictwo: \d/);
    cleanup();

    render(<ComplianceCard compliance={{ ...compliance, management: { boardPath: { id: 'p', name: 'Zarząd' }, people: 0, completed: 0 } }} />);
    panel = screen.getByRole('tabpanel');
    expect(within(panel).getByRole('link', { name: 'Oznacz kierownictwo w zakładce Zespół' })).toHaveAttribute('href', '/dashboard/users');
    cleanup();

    render(<ComplianceCard compliance={{ ...compliance, management: { boardPath: { id: 'p', name: 'Zarząd' }, people: 1, completed: 0 } }} />);
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Kierownictwo: 0 z 1 osoby ma ukończoną ścieżkę NIS2 dla zarządu („Zarząd”).');
    fireEvent.click(screen.getByRole('tab', { name: /RODO/ }));
    expect(screen.getByRole('tabpanel')).not.toHaveTextContent('Kierownictwo');
    expect(screen.getByRole('tabpanel')).not.toHaveTextContent(NIS2_BAR_NOTE);
  });

  it('klawiatura bez kliknięcia: strzałki, Home i End przenoszą fokus i wybór (zawijanie)', () => {
    render(<ComplianceCard compliance={compliance} />);
    const tablist = screen.getByRole('tablist');
    const tab = (name: RegExp) => screen.getByRole('tab', { name });
    tab(/NIS2/).focus();

    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(tab(/RODO/)).toHaveFocus();
    expect(tab(/RODO/)).toHaveAttribute('aria-selected', 'true');
    expect(tab(/NIS2/)).toHaveAttribute('aria-selected', 'false');
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('aria-labelledby', tab(/RODO/).id);
    expect(panel).toHaveTextContent('art. 32');
    expect(panel).toHaveTextContent('art. 39 ust. 1 lit. b');
    expect(panel).not.toHaveTextContent('Kierownictwo:');

    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(tab(/ISO 27001/)).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Załącznik A, zabezpieczenie 6.3: świadomość, edukacja i szkolenia');
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(tab(/Polityka wewnętrzna/)).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Coroczne odświeżenie szkoleń według polityki firmy.');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(tab(/NIS2/)).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    expect(tab(/Polityka wewnętrzna/)).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(tab(/DORA/)).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('(art. 13 ust. 6)');
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(tab(/NIS2/)).toHaveFocus();
    // Inne klawisze nic nie zmieniają.
    fireEvent.keyDown(tablist, { key: 'a' });
    expect(tab(/NIS2/)).toHaveAttribute('aria-selected', 'true');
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
    expect(section).toHaveTextContent('ukończenie ścieżki „NIS2 dla zarządu”. Ukończyło 2 z 3.');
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
    expect(within(section).getByRole('link', { name: 'Wskaż ją w Przypisaniach' })).toHaveAttribute('href', '/dashboard/assignments');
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
    IN_UNFOOLY,
    SAME_SCOPE_NOTE,
    EVIDENCE_DISCLAIMER,
    NIS2_BAR_NOTE,
    MANAGEMENT_EVIDENCE_NOTE,
    managementSummary(3, 5, 'NIS2 dla zarządu'),
    ...Object.values(MANAGEMENT_SETUP).map((setup) => setup.text),
    ...NORMS.flatMap((norm) => [norm.name, norm.title, norm.tagLong, norm.requires, norm.reference, norm.note ?? '']),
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

  it('cały wyrenderowany tekst karty (każda norma) i strony pakietu', () => {
    const { container } = render(<ComplianceCard compliance={compliance} />);
    for (const norm of NORMS) {
      fireEvent.click(screen.getByRole('tab', { name: new RegExp(norm.name.replace('/', '\\/')) }));
      expect(forbidden(container.textContent ?? '')).toEqual([]);
    }
    cleanup();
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
