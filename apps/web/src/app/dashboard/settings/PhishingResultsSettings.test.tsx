import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import PhishingResultsSettings from './PhishingResultsSettings';
import type { PersonalResultsSettings, VisibilityAuditEntry } from '@/lib/phishing-types';

const off: PersonalResultsSettings = { personalResultsEnabled: false, justification: null, changedByEmail: null, updatedAt: null };
const on: PersonalResultsSettings = { personalResultsEnabled: true, justification: 'Weryfikacja skuteczności szkoleń w dziale sprzedaży.', changedByEmail: 'admin@firma.pl', updatedAt: '2027-01-01T10:00:00Z' };
const JUSTIFICATION = 'Weryfikacja skuteczności szkoleń po incydencie w dziale.';

const audit: VisibilityAuditEntry[] = [
  { id: 'a2', action: 'VIEWED', justification: null, campaignId: 'c1', filter: 'PROBLEMS', rowCount: 2, actorEmail: 'admin@firma.pl', createdAt: '2027-01-02T10:00:00Z' },
  { id: 'a1', action: 'ENABLED', justification: 'Weryfikacja skuteczności szkoleń w dziale sprzedaży.', campaignId: null, filter: null, rowCount: null, actorEmail: 'admin@firma.pl', createdAt: '2027-01-01T10:00:00Z' },
];

const field = () => screen.getByLabelText(/Uzasadnienie włączenia/);
const enable = () => fireEvent.click(screen.getByRole('button', { name: 'Włącz wyniki osobowe' }));

afterEach(() => vi.unstubAllGlobals());

describe('PhishingResultsSettings (ustawienia v3)', () => {
  it('za krótkie uzasadnienie: błąd przy polu i fokus na polu, bez żądania; licznik znaków', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<PhishingResultsSettings initial={off} initialAudit={[]} />);

    expect(screen.getByText('Wyłączone')).toBeInTheDocument();
    fireEvent.change(field(), { target: { value: `${' '.repeat(30)}krótko` } });
    expect(screen.getByText(/6 \/ 500 znaków - jeszcze 14 do minimum/)).toBeInTheDocument();
    enable();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('Napisz uzasadnienie - co najmniej 20 znaków (teraz: 6).')).toBeInTheDocument();
    expect(field()).toHaveFocus();
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Dwie listy (D-279): zmiany ustawienia i wglądy - obie puste.
    expect(screen.getAllByText('Brak wpisów.')).toHaveLength(2);
  });

  it('włączenie: okno potwierdzenia, potem POST z uzasadnieniem; stan i dziennik odświeżone z API', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => on })
      .mockResolvedValueOnce({ ok: true, json: async () => audit });
    vi.stubGlobal('fetch', fetchMock);
    render(<PhishingResultsSettings initial={off} initialAudit={[]} />);

    fireEvent.change(field(), { target: { value: `  ${JUSTIFICATION}  ` } });
    enable();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Włączyć wyniki osobowe?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tak, włącz' }));

    expect(await screen.findByText('Włączone')).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/phishing/results/settings/personal-results');
    expect(JSON.parse(init.body)).toEqual({ enabled: true, justification: JUSTIFICATION });
    expect(await screen.findByText('Wgląd w wyniki osobowe')).toBeInTheDocument();
    expect(screen.getByText('Wyniki osobowe włączone.')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('button', { name: 'Wyłącz wyniki osobowe' })).toBeInTheDocument();
  });

  it('anulowanie w oknie nic nie wysyła', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<PhishingResultsSettings initial={off} initialAudit={[]} />);
    fireEvent.change(field(), { target: { value: JUSTIFICATION } });
    enable();
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('Wyłączone')).toBeInTheDocument();
  });

  it('wyłączenie: od razu POST bez uzasadnienia', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => off })
      .mockResolvedValueOnce({ ok: true, json: async () => audit });
    vi.stubGlobal('fetch', fetchMock);
    render(<PhishingResultsSettings initial={on} initialAudit={audit} />);

    fireEvent.click(screen.getByRole('button', { name: 'Wyłącz wyniki osobowe' }));

    await waitFor(() => expect(screen.getByText('Wyłączone')).toBeInTheDocument());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ enabled: false });
  });

  it('błąd API przy włączaniu: komunikat przy polu uzasadnienia, stan bez zmian', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: ['Uzasadnienie jest za krótkie.'] }) }));
    render(<PhishingResultsSettings initial={off} initialAudit={[]} />);

    fireEvent.change(field(), { target: { value: JUSTIFICATION } });
    enable();
    fireEvent.click(screen.getByRole('button', { name: 'Tak, włącz' }));

    expect(await screen.findByText('Uzasadnienie jest za krótkie.')).toHaveAttribute('id', 'ustawienia-uzasadnienie-blad');
    expect(screen.getByText('Wyłączone')).toBeInTheDocument();
  });

  it('wpisane uzasadnienie zgłaszane jako niezapisana zmiana', () => {
    const onDirtyChange = vi.fn();
    render(<PhishingResultsSettings initial={off} initialAudit={[]} onDirtyChange={onDirtyChange} />);
    fireEvent.change(field(), { target: { value: 'coś' } });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    fireEvent.change(field(), { target: { value: '  ' } });
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('dziennik dostępu: akcje, aktor, uzasadnienie, zakres', () => {
    render(<PhishingResultsSettings initial={on} initialAudit={audit} />);

    expect(screen.getByText('Włączono wyniki osobowe')).toBeInTheDocument();
    expect(screen.getByText('Wgląd w wyniki osobowe')).toBeInTheDocument();
    expect(screen.getAllByText(/admin@firma.pl/).length).toBeGreaterThan(0);
    expect(screen.getByRole('cell', { name: 'Nieudane i niepewne, osób: 2' })).toBeInTheDocument();
  });

  it('D-279: zmiany ustawienia osobną listą - 30 wglądów nie wypycha włączenia z uzasadnieniem', () => {
    const views: VisibilityAuditEntry[] = Array.from({ length: 30 }, (_, index) => ({
      id: `v${index}`,
      action: 'VIEWED',
      justification: null,
      campaignId: null,
      filter: 'USERS_STATUS',
      rowCount: 10,
      actorEmail: 'admin@firma.pl',
      createdAt: '2027-01-03T10:00:00Z',
    }));
    render(<PhishingResultsSettings initial={on} initialAudit={[...views, audit[1]]} />);

    // D-314: dwie tabele z nagłówkami kolumn (region przewijany ma nazwę tytułu karty).
    const changes = screen.getByRole('region', { name: 'Zmiany ustawień' });
    expect(within(changes).getByRole('columnheader', { name: 'Uzasadnienie' })).toBeInTheDocument();
    expect(changes).toHaveTextContent('Włączono wyniki osobowe');
    expect(changes).toHaveTextContent('Weryfikacja skuteczności szkoleń w dziale sprzedaży.');
    const views20 = screen.getByRole('region', { name: 'Wglądy i eksporty' });
    expect(within(views20).getAllByRole('row')).toHaveLength(21); // nagłówek + 20
    expect(views20).toHaveTextContent('Status pracowników i CSV (dashboard), osób: 10');
  });
});
