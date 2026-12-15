import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ReportActions from './ReportActions';

describe('ReportActions - CSV (D-279)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('wyłączone wyniki osobowe: komunikat z linkiem do ustawień zamiast pliku', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ code: 'PERSONAL_RESULTS_DISABLED' }) }));
    render(<ReportActions />);
    fireEvent.click(screen.getByRole('button', { name: 'Eksport CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/wymaga włączonych wyników osobowych/i);
    expect(screen.getByRole('link', { name: 'Włącz je w ustawieniach' })).toHaveAttribute('href', '/dashboard/settings?sekcja=prywatnosc');
  });

  it('inny błąd: ogólny komunikat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => ({}) }));
    render(<ReportActions />);
    fireEvent.click(screen.getByRole('button', { name: 'Eksport CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się pobrać CSV');
  });

  it('sukces: zapisuje plik pod nazwą z nagłówka, bez komunikatu', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(['Email\r\n'], { type: 'text/csv' }),
        headers: new Headers({ 'content-disposition': 'attachment; filename="raport-organizacja.csv"' }),
      }),
    );
    // jsdom nie ma createObjectURL - dokładamy i spy'ujemy (restoreAllMocks cofa spy).
    if (!URL.createObjectURL) URL.createObjectURL = () => '';
    if (!URL.revokeObjectURL) URL.revokeObjectURL = () => undefined;
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('raport-organizacja.csv');
    });
    render(<ReportActions />);
    fireEvent.click(screen.getByRole('button', { name: 'Eksport CSV' }));
    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    expect(createUrl).toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('ReportActions - jedno fioletowe CTA (D-314)', () => {
  it('domyślnie „Raport dla zarządu” (druk) obok neutralnego „Eksport CSV”', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(<ReportActions />);
    expect(screen.getByRole('button', { name: 'Eksport CSV' })).not.toHaveClass('bg-accent-solid');
    // D-342: przycisk z obrysem (wariant `outline`), nie prawie niewidoczna ramka `secondary`.
    expect(screen.getByRole('button', { name: 'Eksport CSV' })).toHaveClass('border-ink/20');
    fireEvent.click(screen.getByRole('button', { name: 'Raport dla zarządu' }));
    expect(print).toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Pobierz pakiet dowodów' })).toBeNull();
    print.mockRestore();
  });

  it('zakładka zgodności: „Pobierz pakiet dowodów” z okresem zamiast raportu dla zarządu', () => {
    render(<ReportActions primary="evidence" days={30} />);
    expect(screen.getByRole('link', { name: 'Pobierz pakiet dowodów' })).toHaveAttribute('href', '/dashboard/evidence?days=30');
    expect(screen.queryByRole('button', { name: 'Raport dla zarządu' })).toBeNull();
    // D-349: CSV jest w karcie „Materiały i raporty audytowe”.
    expect(screen.queryByRole('button', { name: 'Eksport CSV' })).toBeNull();
  });
});
