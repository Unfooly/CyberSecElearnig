import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import CertificateDownload from './CertificateDownload';

describe('CertificateDownload (D-234)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('pobiera PDF przez BFF i zapisuje plik pod nazwą z nagłówka', async () => {
    const blob = new Blob(['%PDF-'], { type: 'application/pdf' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => blob,
      headers: new Headers({ 'Content-Disposition': 'attachment; filename="certyfikat-UNF-2026-ABCDEFGH.pdf"' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    // jsdom nie ma createObjectURL - definiujemy na czas testu i sprzątamy przez restoreAllMocks/usuwanie właściwości.
    if (!URL.createObjectURL) Object.defineProperty(URL, 'createObjectURL', { value: () => '', configurable: true, writable: true });
    if (!URL.revokeObjectURL) Object.defineProperty(URL, 'revokeObjectURL', { value: () => {}, configurable: true, writable: true });
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:certyfikat');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<CertificateDownload enrollmentId="a1" accessibleName="Pobierz certyfikat: Łańcuszek" />);
    fireEvent.click(screen.getByRole('button', { name: 'Pobierz certyfikat: Łańcuszek' }));

    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('/api/certificates/a1/pdf');
    expect(createUrl).toHaveBeenCalledWith(blob);
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('certyfikat-UNF-2026-ABCDEFGH.pdf');
  });

  it('błąd z API (np. brak nazwiska) jako komunikat przy przycisku', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'Na certyfikacie musi być imię i nazwisko.', code: 'CERTIFICATE_NAME_MISSING' }) }),
    );
    render(<CertificateDownload enrollmentId="a1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Pobierz certyfikat' }));
    expect(await screen.findByText('Na certyfikacie musi być imię i nazwisko.')).toHaveAttribute('role', 'alert');
  });
});
