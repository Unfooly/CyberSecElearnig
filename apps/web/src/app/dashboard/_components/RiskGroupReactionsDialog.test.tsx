import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactionHistoryEntry, RiskGroupReactions } from '@/lib/risk-group-reactions';
import RiskGroupReactionsButton from './RiskGroupReactionsButton';
import RiskGroupReactionsDialog, { changedItems, describeChange, missingTarget } from './RiskGroupReactionsDialog';

const refreshMock = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock, push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refreshMock.mockReset();
});

const data = (overrides: Partial<RiskGroupReactions> = {}): RiskGroupReactions => ({
  groups: [
    { group: 'FIRST_CLICK', enabled: false, courseId: null, pathId: null, needsTarget: false, updatedAt: null },
    { group: 'REPEAT_CLICK', enabled: false, courseId: null, pathId: null, needsTarget: false, updatedAt: null },
    { group: 'OVERDUE_TRAINING', enabled: false, courseId: null, pathId: null, needsTarget: false, updatedAt: null },
    { group: 'NEW_EMPLOYEES', enabled: false, courseId: null, pathId: null, needsTarget: false, updatedAt: null },
  ],
  courses: [
    { id: 'c1', title: 'Niebezpieczne linki', durationMinutes: 6 },
    { id: 'c2', title: 'Bezpieczna poczta', durationMinutes: 9 },
  ],
  paths: [
    { id: 'p1', name: 'Start w firmie', courses: 3 },
    { id: 'p0', name: 'Szkic', courses: 0 },
  ],
  courseDueDays: 14,
  personalResultsEnabled: true,
  remindersEnabled: true,
  ...overrides,
});

const history: ReactionHistoryEntry[] = [
  {
    id: 'h1',
    actorEmail: 'anna@firma.pl',
    group: 'FIRST_CLICK',
    oldValue: null,
    newValue: { enabled: true, courseId: 'c1', pathId: null },
    createdAt: '2026-11-30T09:12:00.000Z',
  },
];

function stubFetch(putResponse: { ok: boolean; status: number; body?: unknown } = { ok: true, status: 200, body: {} }) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit): Promise<unknown> => {
    if (init?.method === 'PUT') return { ok: putResponse.ok, status: putResponse.status, json: async () => putResponse.body };
    if (url.endsWith('/history')) return { ok: true, status: 200, json: async () => history };
    return { ok: true, status: 200, json: async () => data() };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Reakcje automatyczne (D-244) - okno', () => {
  it('otwiera się z karty: dane i historia z BFF, wszystkie przełączniki z etykietami, Escape zamyka i oddaje fokus', async () => {
    const fetchMock = stubFetch();
    render(<RiskGroupReactionsButton timezone="Europe/Warsaw" />);
    const button = screen.getByRole('button', { name: 'Reakcje automatyczne' });
    button.focus();
    fireEvent.click(button);

    const dialog = await screen.findByRole('dialog', { name: 'Reakcje automatyczne' });
    expect(fetchMock).toHaveBeenCalledWith('/api/dashboard/risk-groups/reactions', expect.anything());
    expect(fetchMock).toHaveBeenCalledWith('/api/dashboard/risk-groups/reactions/history', expect.anything());
    const switches = await within(dialog).findAllByRole('switch');
    expect(switches).toHaveLength(4);
    expect(within(dialog).getByRole('switch', { name: 'Pierwsze kliknięcie' })).not.toBeChecked();
    expect(within(dialog).getByRole('switch', { name: 'Zaległe szkolenia' })).toHaveAccessibleDescription(/co 7 dni.*jeden e-mail ze wszystkimi zaległymi.*najwyżej 4 razy/);
    expect(within(dialog).getByRole('switch', { name: 'Powtórne kliknięcie' })).toHaveAccessibleDescription(/raz dziennie \(po 17\)/);
    // D-248: ponowne przypisanie po ukończeniu i okno dni roboczych.
    expect(within(dialog).getByRole('switch', { name: 'Pierwsze kliknięcie' })).toHaveAccessibleDescription(/także ponownie, jeśli ukończyła go przed kliknięciem/);
    expect(within(dialog).getByText(/w dni robocze między 8 a 18/)).toBeInTheDocument();
    expect(within(dialog).getAllByLabelText('Kurs')).toHaveLength(2);
    // Pusta ścieżka - nie do wybrania.
    expect(within(dialog).getByRole('option', { name: 'Szkic (bez kursów)' })).toBeDisabled();
    // Historia: kto, kiedy (strefa organizacji), co.
    expect(await within(dialog).findByText('Pierwsze kliknięcie: włączono, kurs: Niebezpieczne linki')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('anna@firma.pl');
    expect(dialog).toHaveTextContent('30 lis 2026, 10:12');

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button).toHaveFocus();
  });

  it('włączona bez kursu - błąd w oknie, fokus na wyborze kursu, bez wysyłki', async () => {
    const fetchMock = stubFetch();
    render(<RiskGroupReactionsDialog onClose={vi.fn()} onSaved={vi.fn()} initialData={data()} initialHistory={[]} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Powtórne kliknięcie' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wybierz kurs dla reakcji „Powtórne kliknięcie” albo ją wyłącz.');
    expect(document.getElementById('reaction-REPEAT_CLICK-target')).toHaveFocus();
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'PUT')).toBe(false);
  });

  it('zapis wysyła tylko zmienione grupy przez BFF (z polem celu właściwym dla grupy) i odświeża stronę', async () => {
    const fetchMock = stubFetch();
    render(<RiskGroupReactionsButton defaultOpen initialData={data()} initialHistory={history} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Pierwsze kliknięcie' }));
    fireEvent.change(document.getElementById('reaction-FIRST_CLICK-target') as HTMLSelectElement, { target: { value: 'c2' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Zaległe szkolenia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
    const put = fetchMock.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');
    expect(put?.[0]).toBe('/api/dashboard/risk-groups/reactions');
    expect(JSON.parse(String((put?.[1] as RequestInit).body))).toEqual({
      items: [
        { group: 'FIRST_CLICK', enabled: true, courseId: 'c2' },
        { group: 'OVERDUE_TRAINING', enabled: true },
      ],
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('429 i 400 z API - komunikat w oknie, okno zostaje; przycisk zapisu zablokowany w trakcie zapisu', async () => {
    let resolvePut: (value: unknown) => void = () => undefined;
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise((resolve) => {
          if (init?.method === 'PUT') resolvePut = resolve;
          else resolve({ ok: true, status: 200, json: async () => [] });
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const onSaved = vi.fn();
    render(<RiskGroupReactionsDialog onClose={vi.fn()} onSaved={onSaved} initialData={data()} initialHistory={[]} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Zaległe szkolenia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));
    expect(await screen.findByRole('button', { name: 'Zapisywanie…' })).toBeDisabled();
    resolvePut({ ok: false, status: 429, json: async () => ({ message: 'ThrottlerException' }) });
    expect(await screen.findByRole('alert')).toHaveTextContent('Za dużo zmian naraz - spróbuj za minutę.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    resolvePut({ ok: false, status: 400, json: async () => ({ message: 'Nieznana ścieżka.' }) });
    expect(await screen.findByText('Nieznana ścieżka.')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('usunięty cel: „wybierz ponownie” przy grupie, znika po wyborze nowej ścieżki', () => {
    const removed = data();
    removed.groups[3] = { group: 'NEW_EMPLOYEES', enabled: true, courseId: null, pathId: null, needsTarget: true, updatedAt: '2026-11-30T09:12:00.000Z' };
    render(<RiskGroupReactionsDialog onClose={vi.fn()} onSaved={vi.fn()} initialData={removed} initialHistory={[]} />);
    expect(screen.getByText(/Wybrana ścieżka została usunięta - wybierz ponownie/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Ścieżka'), { target: { value: 'p1' } });
    expect(screen.queryByText(/wybierz ponownie/)).toBeNull();
  });

  it('bez ścieżek w organizacji - odnośnik do Przypisań zamiast listy; włączona bez ścieżki - błąd i fokus na odnośniku', async () => {
    stubFetch();
    render(<RiskGroupReactionsDialog onClose={vi.fn()} onSaved={vi.fn()} initialData={data({ paths: [] })} initialHistory={[]} />);
    const link = screen.getByRole('link', { name: 'Utwórz ścieżkę w Przypisaniach' });
    expect(link).toHaveAttribute('href', '/dashboard/assignments');
    expect(screen.queryByLabelText('Ścieżka')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Nowi pracownicy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wybierz ścieżkę dla reakcji „Nowi pracownicy” albo ją wyłącz.');
    expect(link).toHaveFocus();
  });

  it('imienne wyniki wyłączone: reakcji na kliknięcia nie da się włączyć (wyjaśnienie z odnośnikiem); włączoną wcześniej można wyłączyć', () => {
    const legacy = data({ personalResultsEnabled: false });
    legacy.groups[1] = { group: 'REPEAT_CLICK', enabled: true, courseId: 'c1', pathId: null, needsTarget: false, updatedAt: '2026-11-30T09:12:00.000Z' };
    render(<RiskGroupReactionsDialog onClose={vi.fn()} onSaved={vi.fn()} initialData={legacy} initialHistory={[]} />);
    const first = screen.getByRole('switch', { name: 'Pierwsze kliknięcie' });
    expect(first).toBeDisabled();
    expect(first).toHaveAccessibleDescription(/Działa tylko przy włączonych imiennych wynikach symulacji/);
    expect(document.getElementById('reaction-FIRST_CLICK-target')).toBeDisabled();
    expect(screen.getAllByRole('link', { name: 'Włącz je w ustawieniach' })[0]).toHaveAttribute('href', '/dashboard/settings?sekcja=prywatnosc');
    // Włączona przed wyłączeniem wyników - przełącznik dostępny (tylko do wyłączenia), kurs zablokowany.
    const repeat = screen.getByRole('switch', { name: 'Powtórne kliknięcie' });
    expect(repeat).toBeEnabled();
    expect(document.getElementById('reaction-REPEAT_CLICK-target')).toBeDisabled();
    // Pozostałe grupy - bez blokady.
    expect(screen.getByRole('switch', { name: 'Zaległe szkolenia' })).toBeEnabled();
    expect(screen.getByRole('switch', { name: 'Nowi pracownicy' })).toBeEnabled();
  });

  it('przypomnienia wyłączone w organizacji - uwaga przy zaległych szkoleniach', () => {
    render(<RiskGroupReactionsDialog onClose={vi.fn()} onSaved={vi.fn()} initialData={data({ remindersEnabled: false })} initialHistory={[]} />);
    expect(screen.getByText(/Przypomnienia są wyłączone w całej organizacji - ta reakcja nic nie wyśle/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ustawienia przypomnień' })).toHaveAttribute('href', '/dashboard/settings?sekcja=powiadomienia');
  });

  it('błąd wczytania historii - osobny komunikat, nie „nikt nie zmieniał”', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => (url.endsWith('/history') ? { ok: false, status: 500, json: async () => ({}) } : { ok: true, status: 200, json: async () => data() })),
    );
    render(<RiskGroupReactionsDialog onClose={vi.fn()} onSaved={vi.fn()} initialData={data()} />);
    expect(await screen.findByText('Nie udało się wczytać historii zmian. Zamknij okno i spróbuj ponownie za chwilę.')).toBeInTheDocument();
    expect(screen.queryByText('Nikt jeszcze nie zmieniał reakcji.')).toBeNull();
  });

  it('logika: brakujący cel, zmienione grupy, opis zmiany w historii', () => {
    const off = { enabled: false, courseId: null, pathId: null };
    const base = { FIRST_CLICK: off, REPEAT_CLICK: off, OVERDUE_TRAINING: off, NEW_EMPLOYEES: off };
    expect(missingTarget(base)).toBeNull();
    expect(missingTarget({ ...base, OVERDUE_TRAINING: { ...off, enabled: true } })).toBeNull();
    expect(missingTarget({ ...base, NEW_EMPLOYEES: { ...off, enabled: true } })).toBe('NEW_EMPLOYEES');
    expect(changedItems(base, { ...base, NEW_EMPLOYEES: { enabled: true, courseId: null, pathId: 'p1' } })).toEqual([{ group: 'NEW_EMPLOYEES', enabled: true, pathId: 'p1' }]);
    expect(changedItems(base, base)).toEqual([]);
    expect(
      describeChange(
        { id: 'x', actorEmail: 'a@b.pl', group: 'NEW_EMPLOYEES', oldValue: { enabled: true, courseId: null, pathId: 'gone' }, newValue: { enabled: false, courseId: null, pathId: 'gone' }, createdAt: '' },
        data(),
      ),
    ).toBe('Nowi pracownicy: wyłączono');
    expect(
      describeChange(
        { id: 'y', actorEmail: 'a@b.pl', group: 'REPEAT_CLICK', oldValue: null, newValue: { enabled: false, courseId: 'deleted', pathId: null }, createdAt: '' },
        data(),
      ),
    ).toBe('Powtórne kliknięcie: kurs: usunięty kurs');
  });
});
