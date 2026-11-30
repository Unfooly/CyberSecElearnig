import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { headers } from 'next/headers';
import CertificateVerificationPage, { metadata } from './page';
import { API_URL } from '@/lib/config';

vi.mock('next/headers', () => ({ headers: vi.fn(), cookies: vi.fn() }));
vi.mocked(headers).mockReturnValue({ get: () => null } as unknown as ReturnType<typeof headers>);

const CODE = 'AbCdEfGhIjKlMnOpQrStUv';

describe('/certyfikat/[code] (D-234)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('prawdziwy certyfikat: imię i nazwisko, kurs, data w strefie, organizacja, numer; bez indeksowania', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          number: 'UNF-2026-ABCDEFGH',
          holderName: 'Anna Kowalska',
          courseTitle: 'Łańcuszek',
          courseDurationMinutes: 12,
          organizationName: 'Firma Testowa',
          completedAt: '2026-11-30T23:30:00.000Z',
          timeZone: 'Europe/Warsaw',
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(await CertificateVerificationPage({ params: { code: CODE } }));

    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/certificates/verify/${CODE}`, expect.anything());
    expect(screen.getByText('Certyfikat jest autentyczny')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Anna Kowalska' })).toBeInTheDocument();
    expect(screen.getByText('1 grudnia 2026')).toBeInTheDocument();
    expect(screen.getByText('UNF-2026-ABCDEFGH')).toBeInTheDocument();
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it('niepoprawny kod - bez wołania API; nieznany - „Nie znaleziono”; błąd serwera - osobny komunikat', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(await CertificateVerificationPage({ params: { code: '../admin' } }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('Nie znaleziono certyfikatu')).toBeInTheDocument();
    cleanup();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })));
    render(await CertificateVerificationPage({ params: { code: CODE } }));
    expect(screen.getByText('Nie znaleziono certyfikatu')).toBeInTheDocument();
    cleanup();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 500 })));
    render(await CertificateVerificationPage({ params: { code: CODE } }));
    expect(screen.getByText('Nie udało się sprawdzić certyfikatu')).toBeInTheDocument();
  });
});
