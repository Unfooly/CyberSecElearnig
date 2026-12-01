import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { headers } from 'next/headers';
import CertificateVerificationPage, { metadata } from './page';
import { API_URL } from '@/lib/config';

vi.mock('next/headers', () => ({ headers: vi.fn(), cookies: vi.fn() }));
vi.mocked(headers).mockReturnValue({ get: () => null } as unknown as ReturnType<typeof headers>);

const CODE = 'AbCdEfGhIjKlMnOpQrStUv';

describe('/certyfikat/[code] (D-234, D-236)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const certificate = {
    number: 'UNF-2026-ABCDEFGH',
    holderName: 'Anna Kowalska',
    pathName: 'Onboarding 2026',
    courses: [
      { title: 'Łańcuszek', durationMinutes: 12 },
      { title: 'Na skróty', durationMinutes: 8 },
    ],
    totalDurationMinutes: 20,
    organizationName: 'Firma Testowa',
    completedAt: '2026-11-30T23:30:00.000Z',
    timeZone: 'Europe/Warsaw',
    invalidatedAt: null,
  };

  it('prawdziwy certyfikat: imię i nazwisko, ścieżka z listą kursów, data w strefie, organizacja, numer; bez indeksowania', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(certificate), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    render(await CertificateVerificationPage({ params: { code: CODE } }));

    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/certificates/verify/${CODE}`, expect.anything());
    expect(screen.getByText('Certyfikat jest autentyczny i aktualny')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Anna Kowalska' })).toBeInTheDocument();
    expect(screen.getByText('Onboarding 2026')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Łańcuszek (12 min)', 'Na skróty (8 min)']);
    expect(screen.getByText('20 min')).toBeInTheDocument();
    expect(screen.getByText('1 grudnia 2026')).toBeInTheDocument();
    expect(screen.getByText('UNF-2026-ABCDEFGH')).toBeInTheDocument();
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it('certyfikat, który stracił ważność - ostrzeżenie z datą zamiast potwierdzenia', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...certificate, invalidatedAt: '2026-12-05T10:00:00.000Z' }), { status: 200 })));
    render(await CertificateVerificationPage({ params: { code: CODE } }));
    expect(screen.getByText(/Certyfikat nieaktualny od 5 grudnia 2026/)).toBeInTheDocument();
    expect(screen.queryByText('Certyfikat jest autentyczny i aktualny')).not.toBeInTheDocument();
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
