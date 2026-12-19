import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { describeSettingsChange, type SettingsHistoryEntry } from '@/lib/settings-history';
import SettingsHistory from './SettingsHistory';

const entry = (id: string, kind: string, extra: Partial<SettingsHistoryEntry> = {}): SettingsHistoryEntry => ({
  id,
  createdAt: '2026-12-02T10:00:00.000Z',
  actorEmail: 'admin@firma.pl',
  kind,
  objectId: null,
  objectLabel: null,
  oldValue: null,
  newValue: null,
  ...extra,
});

describe('describeSettingsChange (B-199, D-246)', () => {
  it.each([
    [entry('1', 'SELF_JOIN', { newValue: { enabled: false } }), 'Samodzielne dołączanie pracowników', 'wyłączono'],
    [entry('2', 'LEADERBOARD', { newValue: { enabled: true } }), 'Ranking pracowników', 'włączono'],
    [entry('2a', 'MAIL_ANALYSIS_AI', { newValue: { enabled: true } }), 'Ocena maila przez AI w dodatku Outlooka', 'włączono'],
    [entry('3', 'TRAINING_REMINDERS', { newValue: { enabled: false } }), 'Przypomnienia o terminach szkoleń', 'wyłączono'],
    [entry('4', 'TIMEZONE', { oldValue: { timezone: 'Europe/Warsaw' }, newValue: { timezone: 'Europe/London' } }), 'Strefa czasowa', 'Europe/Warsaw → Europe/London'],
    [entry('5', 'MANAGEMENT_FLAG', { objectLabel: 'Ala Kot', newValue: { isManagement: true } }), 'Kierownictwo: Ala Kot', 'oznaczono jako kierownictwo'],
    [entry('6', 'MANAGEMENT_FLAG', { newValue: { isManagement: false } }), 'Kierownictwo: usunięte konto', 'zdjęto oznaczenie kierownictwa'],
    [entry('7', 'BOARD_PATH', { objectLabel: 'NIS2', oldValue: { isBoardPath: true, name: 'NIS2' } }), 'Ścieżka NIS2 dla zarządu: „NIS2”', 'ścieżkę usunięto'],
    [entry('8', 'BOARD_PATH', { objectLabel: 'NIS2', newValue: { isBoardPath: true, name: 'NIS2' } }), 'Ścieżka NIS2 dla zarządu: „NIS2”', 'oznaczono jako ścieżkę zarządu'],
    [
      entry('9', 'DEPARTMENT_DIFFICULTY', { objectLabel: 'Finanse', oldValue: { difficulty: 'MEDIUM' }, newValue: { difficulty: 'VERY_HARD' } }),
      'Trudność symulacji działu „Finanse”',
      'Średnia → Bardzo trudna',
    ],
    [entry('10', 'RISK_GROUP_REACTION', { objectId: 'FIRST_CLICK', oldValue: null, newValue: { enabled: true } }), 'Reakcja automatyczna: Pierwsze kliknięcie', 'włączono'],
    [
      entry('11', 'RISK_GROUP_REACTION', { objectId: 'NEW_EMPLOYEES', oldValue: { enabled: true, pathId: 'a' }, newValue: { enabled: true, pathId: 'b' } }),
      'Reakcja automatyczna: Nowi pracownicy',
      'zmieniono kurs lub ścieżkę',
    ],
    [entry('12', 'NOWY_RODZAJ', { newValue: { x: 1 } }), 'Ustawienia organizacji', 'zmieniono'],
  ])('%#: opis wpisu', (value, subject, change) => {
    expect(describeSettingsChange(value)).toEqual({ subject, change });
  });
});

describe('SettingsHistory (B-199, D-246)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const openHistory = () => {
    const trigger = screen.getByRole('button', { name: 'Wyświetl historię zmian' });
    // Jak w przeglądarce: kliknięcie ustawia fokus na przycisku (fireEvent.click tego nie robi).
    trigger.focus();
    fireEvent.click(trigger);
    return screen.getByRole('dialog', { name: 'Historia zmian' });
  };

  it('pusta historia: komunikat, bez przycisku okna', () => {
    render(<SettingsHistory initial={{ items: [], nextCursor: null }} />);
    expect(screen.getByText('Nikt jeszcze nie zmieniał tych ustawień.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Wyświetl historię zmian' })).toBeNull();
  });

  it('na stronie tylko ostatnia zmiana; lista dopiero w oknie po „Wyświetl historię zmian” (D-328)', () => {
    render(
      <SettingsHistory
        initial={{ items: [entry('a', 'SELF_JOIN', { newValue: { enabled: false } }), entry('b', 'LEADERBOARD', { newValue: { enabled: true } })], nextCursor: null }}
        timezone="Europe/Warsaw"
      />,
    );
    const card = screen.getByRole('region', { name: 'Historia zmian' });
    expect(card).toHaveTextContent('Ostatnia zmiana: Samodzielne dołączanie pracowników: wyłączono');
    // Makieta D-356: sama zmiana pogrubiona, data i osoba w osobnej linii pod spodem.
    const change = within(card).getByText('Samodzielne dołączanie pracowników: wyłączono');
    expect(change.tagName).toBe('STRONG');
    expect(change.closest('p')?.nextElementSibling?.querySelector('time')).not.toBeNull();
    expect(card).not.toHaveTextContent('Ranking pracowników');
    expect(screen.queryByRole('dialog')).toBeNull();

    const dialog = openHistory();
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(2);
    expect(within(dialog).getByText('Ranking pracowników: włączono')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Zamknij historię zmian' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    // Fokus wraca na przycisk, który otworzył okno (Modal).
    expect(screen.getByRole('button', { name: 'Wyświetl historię zmian' })).toHaveFocus();
  });

  it('przycisk zapowiada okno; po otwarciu fokus na „Zamknij”; Escape zamyka i oddaje fokus na przycisk', () => {
    render(<SettingsHistory initial={{ items: [entry('a', 'LEADERBOARD', { newValue: { enabled: true } })], nextCursor: null }} />);
    expect(screen.getByRole('button', { name: 'Wyświetl historię zmian' })).toHaveAttribute('aria-haspopup', 'dialog');
    const dialog = openHistory();
    expect(within(dialog).getByRole('button', { name: 'Zamknij historię zmian' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Wyświetl historię zmian' })).toHaveFocus();
  });

  it('klik w tło zamyka okno (bez danych do utracenia)', () => {
    render(<SettingsHistory initial={{ items: [entry('a', 'LEADERBOARD', { newValue: { enabled: true } })], nextCursor: null }} />);
    const dialog = openHistory();
    fireEvent.mouseDown(dialog.parentElement as HTMLElement);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('dociągnięte starsze wpisy zostają po zamknięciu i ponownym otwarciu okna (D-328)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items: [entry('b', 'LEADERBOARD', { newValue: { enabled: true } })], nextCursor: null }) }),
    );
    render(<SettingsHistory initial={{ items: [entry('a', 'SELF_JOIN', { newValue: { enabled: false } })], nextCursor: 'a' }} />);
    let dialog = openHistory();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Pokaż starsze zmiany' }));
    await within(dialog).findByText('Ranking pracowników: włączono');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Zamknij historię zmian' }));
    dialog = openHistory();
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(2);
  });

  it('lista z autorem i czasem (strefa organizacji); „Pokaż starsze” w oknie dociąga kolejną stronę po kursorze', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [entry('b', 'LEADERBOARD', { newValue: { enabled: true } })], nextCursor: null }),
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<SettingsHistory initial={{ items: [entry('a', 'SELF_JOIN', { newValue: { enabled: false } })], nextCursor: 'a' }} timezone="Europe/Warsaw" />);
    const dialog = openHistory();

    // Wiersz wg makiety (D-304): „zdarzenie: zmiana” po lewej, „data, osoba” po prawej.
    const row = within(dialog).getByText('Samodzielne dołączanie pracowników: wyłączono').closest('li') as HTMLElement;
    expect(row).toHaveTextContent(/11:00 · admin@firma\.pl/);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Pokaż starsze zmiany' }));
    expect(await within(dialog).findByText('Ranking pracowników: włączono')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/organization/settings/history?cursor=a', { cache: 'no-store' });
    expect(within(dialog).queryByRole('button', { name: 'Pokaż starsze zmiany' })).toBeNull();
  });

  it('osobna karta: region z nagłówkiem h2 „Historia zmian” (D-304)', () => {
    render(<SettingsHistory initial={{ items: [], nextCursor: null }} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Historia zmian' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Historia zmian' })).toBeInTheDocument();
  });

  it('błąd dociągania: komunikat w regionie aria-live, lista bez zmian, przycisk zostaje', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'x' }) }));
    render(<SettingsHistory initial={{ items: [entry('a', 'LEADERBOARD', { newValue: { enabled: true } })], nextCursor: 'a' }} />);
    const dialog = openHistory();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Pokaż starsze zmiany' }));
    expect(await within(dialog).findByText('Nie udało się wczytać starszych zmian. Spróbuj ponownie za chwilę.')).toHaveAttribute('aria-live', 'polite');
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
    expect(within(dialog).getByRole('button', { name: 'Pokaż starsze zmiany' })).toBeInTheDocument();
  });
});
