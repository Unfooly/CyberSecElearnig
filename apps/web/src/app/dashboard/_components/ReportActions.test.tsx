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
    fireEvent.click(screen.getByRole('button', { name: 'CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/wymaga włączonych wyników osobowych/i);
    expect(screen.getByRole('link', { name: 'Włącz je w ustawieniach' })).toHaveAttribute('href', '/dashboard/settings?sekcja=prywatnosc');
  });

  it('inny błąd: ogólny komunikat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => ({}) }));
    render(<ReportActions />);
    fireEvent.click(screen.getByRole('button', { name: 'CSV' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'CSV' }));
    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    expect(createUrl).toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
