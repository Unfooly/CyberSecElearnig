import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import OutlookAddinSettings from './OutlookAddinSettings';

describe('OutlookAddinSettings (D-285)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('plik dodatku do pobrania i instrukcja wdrożenia w Microsoft 365', () => {
    render(<OutlookAddinSettings />);
    expect(screen.getByRole('link', { name: 'Pobierz plik dodatku' })).toHaveAttribute('href', '/outlook/manifest.xml');
    expect(screen.getByText(/Zintegrowane aplikacje/)).toBeInTheDocument();
  });

  it('odłączenie u wszystkich wymaga potwierdzenia; po nim POST i liczba odłączonych', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ revoked: 3 }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<OutlookAddinSettings />);

    fireEvent.click(screen.getByRole('button', { name: 'Odłącz u wszystkich' }));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Tak, odłącz u wszystkich' }));

    expect(await screen.findByText(/Odłączono połączenia: 3/)).toHaveAttribute('role', 'status');
    expect(fetchMock).toHaveBeenCalledWith('/api/report-tokens/revoke-organization', { method: 'POST' });
  });

  it('anulowanie nic nie wysyła; błąd API pokazuje komunikat', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'Brak uprawnień.' }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<OutlookAddinSettings />);

    fireEvent.click(screen.getByRole('button', { name: 'Odłącz u wszystkich' }));
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Odłącz u wszystkich' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tak, odłącz u wszystkich' }));
    expect(await screen.findByText('Brak uprawnień.')).toHaveAttribute('role', 'alert');
  });
});
