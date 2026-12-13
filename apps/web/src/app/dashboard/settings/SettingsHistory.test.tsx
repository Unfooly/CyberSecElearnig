import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

  it('pusta historia: komunikat, bez przycisku starszych', () => {
    render(<SettingsHistory initial={{ items: [], nextCursor: null }} />);
    expect(screen.getByText('Nikt jeszcze nie zmieniał tych ustawień.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pokaż starsze zmiany' })).toBeNull();
  });

  it('lista z autorem i czasem (strefa organizacji); „Pokaż starsze” dociąga kolejną stronę po kursorze', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [entry('b', 'LEADERBOARD', { newValue: { enabled: true } })], nextCursor: null }),
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<SettingsHistory initial={{ items: [entry('a', 'SELF_JOIN', { newValue: { enabled: false } })], nextCursor: 'a' }} timezone="Europe/Warsaw" />);

    // Wiersz wg makiety (D-304): „zdarzenie: zmiana” po lewej, „data, osoba” po prawej.
    expect(screen.getByText('Samodzielne dołączanie pracowników: wyłączono')).toBeInTheDocument();
    const row = screen.getByText('Samodzielne dołączanie pracowników: wyłączono').closest('li') as HTMLElement;
    expect(row).toHaveTextContent(/11:00 · admin@firma\.pl/);

    fireEvent.click(screen.getByRole('button', { name: 'Pokaż starsze zmiany' }));
    expect(await screen.findByText('Ranking pracowników: włączono')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/organization/settings/history?cursor=a', { cache: 'no-store' });
    expect(screen.queryByRole('button', { name: 'Pokaż starsze zmiany' })).toBeNull();
  });

  it('osobna karta: region z nagłówkiem h2 „Historia zmian” (D-304)', () => {
    render(<SettingsHistory initial={{ items: [], nextCursor: null }} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Historia zmian' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Historia zmian' })).toBeInTheDocument();
  });

  it('błąd dociągania: komunikat w regionie aria-live, lista bez zmian, przycisk zostaje', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'x' }) }));
    render(<SettingsHistory initial={{ items: [entry('a', 'LEADERBOARD', { newValue: { enabled: true } })], nextCursor: 'a' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż starsze zmiany' }));
    expect(await screen.findByText('Nie udało się wczytać starszych zmian. Spróbuj ponownie za chwilę.')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Pokaż starsze zmiany' })).toBeInTheDocument();
  });
});
