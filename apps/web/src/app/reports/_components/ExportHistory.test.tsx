import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import ExportHistory, { exportFilters } from './ExportHistory';
import { isReportExportList, type ReportExportEntry } from '@/lib/threat-report-types';

const entry = (overrides: Partial<ReportExportEntry> = {}): ReportExportEntry => ({
  id: 'e1',
  createdAt: '2026-12-19T09:30:00.000Z',
  actorEmail: 'admin@firma.example',
  status: null,
  source: null,
  period: '90',
  searchUsed: false,
  rowCount: 12,
  truncated: false,
  ...overrides,
});

const respond = (body: unknown, okStatus = true) => vi.fn().mockResolvedValue({ ok: okStatus, status: okStatus ? 200 : 403, json: async () => body });
const open = () => fireEvent.click(screen.getByRole('button', { name: 'Historia eksportów' }));

describe('ExportHistory: dziennik eksportów listy zgłoszeń (B-241, D-359)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('dane wczytuje dopiero po otwarciu okna; wpis pokazuje liczbę zgłoszeń, filtry, datę w strefie i autora', async () => {
    const fetchMock = respond({ items: [entry({ status: 'THREAT', source: 'OUTLOOK_ADDIN', searchUsed: true }), entry({ id: 'e2', rowCount: 5000, truncated: true, period: 'all' })], total: 73 });
    vi.stubGlobal('fetch', fetchMock);
    render(<ExportHistory timezone="Europe/Warsaw" />);
    expect(fetchMock).not.toHaveBeenCalled();

    open();
    const dialog = screen.getByRole('dialog', { name: 'Historia eksportów' });
    expect(within(dialog).getByText('Wczytywanie…')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/threat-reports/inbox/exports', expect.objectContaining({ cache: 'no-store' }));

    const rows = await within(dialog).findAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('12 zgłoszeń');
    expect(rows[0]).toHaveTextContent(/okres: ostatnie 90 dni, status: .+, źródło: .+, z wyszukiwaniem/);
    expect(rows[0]).toHaveTextContent('admin@firma.example');
    // 09:30 UTC = 10:30 w Warszawie (zima).
    expect(rows[0]).toHaveTextContent('10:30');
    expect(rows[1]).toHaveTextContent('5000 zgłoszeń (limit pliku - lista była dłuższa)');
    expect(rows[1]).toHaveTextContent('okres: cały okres');
    // Wpisów jest więcej niż na liście - widać to (seria pustych eksportów nie ukryje starszych).
    expect(within(dialog).getByText('Łącznie 73 eksporty - poniżej 2 ostatnich.')).toBeInTheDocument();
  });

  it('pusty dziennik i błąd (odmowa API albo nieoczekiwane ciało) mają własne komunikaty; „Zamknij” zamyka, ponowne otwarcie pyta od nowa', async () => {
    const fetchMock = respond({ items: [], total: 0 });
    vi.stubGlobal('fetch', fetchMock);
    render(<ExportHistory />);
    open();
    expect(await screen.findByText('Nikt jeszcze nie pobrał raportu zgłoszeń.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zamknij' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    fetchMock.mockResolvedValue({ ok: false, status: 403, json: async () => ({ message: 'Forbidden' }) });
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się wczytać historii eksportów.');
    expect(screen.queryByText('Forbidden')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Zamknij' }));

    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ items: [{ id: 5 }], total: 1 }) });
    open();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('błąd sieci => komunikat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<ExportHistory />);
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się wczytać historii eksportów.');
  });

  it('exportFilters: nieznane wartości (nowsze API) nie są pokazywane wprost; strażnik odrzuca zły kształt', () => {
    expect(exportFilters(entry({ period: '7<script>', status: 'X<b>', source: 'Y' }))).toBe('okres: inny, status: inny, źródło: inne');
    expect(exportFilters(entry({ period: '30' }))).toBe('okres: ostatnie 30 dni');
    expect(isReportExportList({ items: [entry()], total: 1 })).toBe(true);
    expect(isReportExportList({ items: [entry()] })).toBe(false);
    expect(isReportExportList({ items: [{ ...entry(), rowCount: '12' }], total: 1 })).toBe(false);
    expect(isReportExportList(null)).toBe(false);
  });
});
